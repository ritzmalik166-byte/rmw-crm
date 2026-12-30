import bcrypt from 'bcryptjs';
import { env } from '../../config/env.js';
import { transaction, query } from '../../config/db.js';
import { userRepo } from '../../repositories/userRepo.js';
import { sessionRepo, deviceRepo, challengeRepo, resetTokenRepo, otpRepo } from '../../repositories/authRepo.js';
import { passkeyRepo } from '../../repositories/passkeyRepo.js';
import { otpService } from './otpService.js';
import { cookies } from './cookies.js';
import { audit } from '../auditService.js';
import { settingsService } from '../settingsService.js';
import { notificationService } from '../../notifications/notificationService.js';
import { emailService } from '../../notifications/emailService.js';
import { randomToken, sha256, hmacSha256, randomDigits, safeEqual } from '../../utils/crypto.js';
import { describeRequestDevice } from '../../utils/device.js';
import { maskMobile } from '../../utils/normalize.js';
import { clientIp } from '../../utils/http.js';
import { isUserPro } from '../../integrations/razorpay/razorpay.service.js';
import { AppError, unauthorized, conflict, badRequest, forbidden, tooMany } from '../../utils/errors.js';

const BCRYPT_ROUNDS = 12;
const CHALLENGE_TTL_MS = 10 * 60 * 1000;
const DUMMY_HASH = bcrypt.hashSync('timing-equaliser-not-a-password', BCRYPT_ROUNDS);

const STATUS_MESSAGES = {
  PENDING_APPROVAL: 'Your account is awaiting Super Admin approval.',
  REJECTED: 'Your account request was not approved.',
  DISABLED: 'Your account has been disabled. Contact your administrator.',
  SUSPENDED: 'Your account is suspended. Contact your administrator.',
  BLOCKED: 'Your account has been blocked. Contact the system owner.',
};

export function assertActive(user) {
  if (user.status !== 'ACTIVE') {
    throw new AppError(STATUS_MESSAGES[user.status] || 'Account is not active', { status: 403, errorCode: `ACCOUNT_${user.status}` });
  }
}

/** Returns the raw device token from the cookie, creating and setting one if absent. */
export function ensureDeviceToken(req, res) {
  let token = cookies.read(req, env.DEVICE_COOKIE_NAME);
  if (!token || token.length < 32 || token.length > 128) {
    token = randomToken(32);
    cookies.setDevice(res, token);
  }
  return token;
}

async function isTrustedDevice(userId, deviceHash) {
  const d = await deviceRepo.find(userId, deviceHash);
  return Boolean(d && d.is_trusted && !d.revoked_at && d.trusted_until && new Date(d.trusted_until) > new Date());
}

/** How many devices this user may be signed in on at once: per-user override, else the plan limit. */
export async function sessionLimitFor(user) {
  if (user.session_limit) return user.session_limit;
  const limit = await settingsService.get((await isUserPro(user)) ? 'auth.max_sessions_pro' : 'auth.max_sessions_free');
  return Math.max(1, Number(limit) || 1);
}

const deviceLabel = (d) => d?.device_name || [d?.browser, d?.operating_system].filter(Boolean).join(' on ') || 'another device';

/**
 * Keeps the user within their device limit before a new session starts. The same device's old session is always replaced;
 * beyond that the least recently used sessions are signed out. Returns the devices that were signed out, for the login notice.
 */
async function enforceSessionLimit(req, user, deviceId, newDeviceLabel) {
  const limit = await sessionLimitFor(user);
  const active = await sessionRepo.listActiveForUser(user.id); // most recent first
  const sameDevice = active.filter((s) => s.device_id === deviceId);
  const others = active.filter((s) => s.device_id !== deviceId);
  const toRevoke = [...sameDevice, ...others.slice(Math.max(0, limit - 1))];
  for (const s of toRevoke) {
    const elsewhere = s.device_id !== deviceId;
    await sessionRepo.revoke(s.id, elsewhere ? 'SIGNED_IN_ELSEWHERE' : 'REPLACED', user.id);
    if (elsewhere) await query('UPDATE sessions SET replaced_by_device = ? WHERE id = ?', [newDeviceLabel.slice(0, 200), s.id]);
    notificationService.forceLogout(s.id, elsewhere ? { reason: 'SIGNED_IN_ELSEWHERE', device: newDeviceLabel } : undefined);
    if (elsewhere) await audit('SESSION_REVOKED', { actorId: user.id, entityType: 'session', entityId: s.id, req, meta: { reason: 'SIGNED_IN_ELSEWHERE', limit } });
  }
  return {
    limit,
    displaced: toRevoke.filter((s) => s.device_id !== deviceId).map((s) => ({
      device: deviceLabel(s), browser: s.browser, os: s.operating_system, ip: s.ip_address, lastActiveAt: s.last_activity_at,
    })),
  };
}

export async function createSession(req, res, { user, deviceHash, authMethod, otpVerified, trustDays = 0 }) {
  const info = describeRequestDevice(req);
  const device = await deviceRepo.upsert({ userId: user.id, deviceHash, deviceName: info.deviceName, browser: info.browser, os: info.os, ip: clientIp(req) });
  if (trustDays > 0) {
    await deviceRepo.trust(device.id, new Date(Date.now() + trustDays * 86400_000));
    await audit('DEVICE_TRUSTED', { actorId: user.id, entityType: 'device', entityId: device.id, req, meta: { days: trustDays, ...info } });
  }
  const sessionInfo = await enforceSessionLimit(req, user, device.id, deviceLabel({ device_name: info.deviceName, browser: info.browser, operating_system: info.os }));
  const absoluteDays = await settingsService.get('auth.session_absolute_days');
  const maxAgeMs = absoluteDays * 86400_000;
  const token = randomToken(32);
  const sessionId = await sessionRepo.create({
    userId: user.id, deviceId: device.id, tokenHash: sha256(token), ip: clientIp(req), userAgent: req.get('user-agent'),
    authMethod, otpVerified, expiresAt: new Date(Date.now() + maxAgeMs),
  });
  cookies.setSession(res, token, maxAgeMs);
  cookies.clearChallenge(res);
  await userRepo.touchLogin(user.id);
  await audit('SESSION_CREATED', { actorId: user.id, entityType: 'session', entityId: sessionId, req, meta: { authMethod, ...info } });
  await audit('LOGIN_SUCCESS', { actorId: user.id, entityType: 'user', entityId: user.id, req, meta: { authMethod } });
  return { sessionId, ...sessionInfo };
}

async function startChallenge(req, res, { user, purpose, deviceHash, method = null }) {
  const token = randomToken(32);
  const challengeId = await challengeRepo.create({
    userId: user.id, purpose, tokenHash: sha256(token), deviceHash, ip: clientIp(req), expiresAt: new Date(Date.now() + CHALLENGE_TTL_MS),
  });
  // Social sign-in: remember the provider so the session records it after the OTP.
  if (method) await query('UPDATE auth_challenges SET target = ? WHERE id = ?', [`SSO:${method}`, challengeId]);
  cookies.setChallenge(res, token);
  const sent = await otpService.issue({ challengeId, userId: user.id, mobile: user.mobile, purpose, ip: clientIp(req) });
  await audit('OTP_REQUESTED', { actorId: user.id, entityType: 'user', entityId: user.id, req, meta: { purpose } });
  return { challengeId, ...sent };
}

/**
 * After the first factor (password or a verified Google / Microsoft / LinkedIn account): a trusted device is signed in,
 * any other device must also enter the OTP sent to the registered mobile.
 */
export async function completeFirstFactor(req, res, { user, method }) {
  assertActive(user);
  const deviceHash = sha256(ensureDeviceToken(req, res));
  if (await isTrustedDevice(user.id, deviceHash)) {
    const { limit, displaced } = await createSession(req, res, { user, deviceHash, authMethod: method, otpVerified: false });
    return { requiresOtp: false, sessionLimit: limit, displacedSessions: displaced };
  }
  await audit('NEW_DEVICE_DETECTED', { actorId: user.id, entityType: 'user', entityId: user.id, req, meta: describeRequestDevice(req) });
  const sent = await startChallenge(req, res, { user, purpose: 'NEW_DEVICE', deviceHash, method: method === 'PASSWORD' ? null : method });
  return { requiresOtp: true, reason: 'NEW_DEVICE', maskedMobile: maskMobile(user.mobile), expiresIn: sent.expiresIn, resendIn: sent.resendIn };
}

export const authService = {
  async registerRequest(req, data) {
    const existing = await userRepo.existsEmailOrMobile(data.email, data.mobile);
    if (existing) throw conflict('An account with this email or mobile already exists', 'ACCOUNT_EXISTS');
    // Social sign-up has no password: store an unguessable one. "Forgot password" can set a real one later.
    const passwordHash = await bcrypt.hash(data.password || randomToken(48), BCRYPT_ROUNDS);
    const { userId, requestId } = await transaction(async (conn) => {
      const id = await userRepo.create({ fullName: data.fullName, email: data.email, mobile: data.mobile, avatar: data.avatar, passwordHash, departmentId: data.departmentId || null }, conn);
      const [r] = await conn.query(
        'INSERT INTO user_registration_requests (user_id, requested_department_id, requested_team_id, requested_website_ids, notes) VALUES (?, ?, ?, ?, ?)',
        [id, data.departmentId || null, data.teamId || null, JSON.stringify(data.websiteIds || []), data.notes || null],
      );
      if (data.identity) await conn.query('INSERT INTO user_identities (user_id, provider, subject, email) VALUES (?, ?, ?, ?)', [id, data.identity.provider, data.identity.subject, data.email]);
      return { userId: id, requestId: r.insertId };
    });
    await audit('ACCOUNT_REQUESTED', { actorId: userId, entityType: 'registration_request', entityId: requestId, req });
    const admins = await userRepo.usersWithPermission('user.approve');
    await notificationService.notifyMany(admins.map((a) => a.id), {
      type: 'ACCOUNT_REQUEST', title: 'New account request', body: `${data.fullName} (${data.email}) requested CRM access.`,
      link: '/super-admin/user-requests',
    });
    return { requestId };
  },

  /** Step 1 of email/password login. Either creates a session (trusted device) or starts new-device OTP. */
  async loginWithPassword(req, res, { email, password }) {
    const user = await userRepo.findAuthByEmail(email);
    const valid = await bcrypt.compare(password, user?.password_hash || DUMMY_HASH);
    if (!user || !valid) {
      await audit('LOGIN_FAILED', { actorId: user?.id || null, req, meta: { method: 'PASSWORD', reason: 'bad_credentials' } });
      throw unauthorized('Invalid email or password', 'INVALID_CREDENTIALS');
    }
    if (user.status !== 'ACTIVE') {
      await audit('LOGIN_FAILED', { actorId: user.id, req, meta: { method: 'PASSWORD', reason: `status_${user.status}` } });
      assertActive(user);
    }
    return completeFirstFactor(req, res, { user, method: 'PASSWORD' });
  },

  /** The OTP step waiting in this browser, so the sign-in page can show it after returning from Google / Microsoft / LinkedIn. */
  async pendingChallenge(req) {
    const c = await challengeRepo.findActive(sha256(cookies.read(req, env.CHALLENGE_COOKIE_NAME) || ''));
    if (!c || c.purpose !== 'NEW_DEVICE') return null;
    const user = await userRepo.findAuthById(c.user_id);
    return { requiresOtp: true, reason: c.purpose, maskedMobile: maskMobile(user.mobile), resendIn: env.OTP_RESEND_COOLDOWN_SECONDS };
  },

  /** Mobile OTP login, step 1. Always answers the same way, so registered numbers cannot be discovered. */
  async requestLoginOtp(req, res, { mobile }) {
    const user = await userRepo.findAuthByMobile(mobile);
    const generic = { maskedMobile: maskMobile(mobile), expiresIn: env.OTP_TTL_SECONDS, resendIn: env.OTP_RESEND_COOLDOWN_SECONDS };
    if (!user || user.status !== 'ACTIVE') {
      await audit('OTP_REQUESTED', { actorId: user?.id || null, req, meta: { purpose: 'LOGIN_OTP', outcome: user ? `status_${user.status}` : 'unknown_mobile' } });
      cookies.setChallenge(res, randomToken(32)); // decoy, never stored
      return generic;
    }
    const deviceHash = sha256(ensureDeviceToken(req, res));
    const sent = await startChallenge(req, res, { user, purpose: 'LOGIN_OTP', deviceHash });
    return { ...generic, expiresIn: sent.expiresIn, resendIn: sent.resendIn };
  },

  async resendOtp(req) {
    const challenge = await challengeRepo.findActive(sha256(cookies.read(req, env.CHALLENGE_COOKIE_NAME) || ''));
    if (!challenge) return { expiresIn: env.OTP_TTL_SECONDS, resendIn: env.OTP_RESEND_COOLDOWN_SECONDS }; // decoy / expired
    const user = await userRepo.findAuthById(challenge.user_id);
    assertActive(user);
    const sent = await otpService.issue({ challengeId: challenge.id, userId: user.id, mobile: user.mobile, purpose: challenge.purpose, ip: clientIp(req) });
    await audit('OTP_REQUESTED', { actorId: user.id, req, meta: { purpose: challenge.purpose, resend: true } });
    return sent;
  },

  /** Step 2 for both OTP login and new-device verification. */
  async verifyOtp(req, res, { otp, trustDevice, trustDays }) {
    const challenge = await challengeRepo.findActive(sha256(cookies.read(req, env.CHALLENGE_COOKIE_NAME) || ''));
    if (!challenge) throw new AppError('Your verification session expired. Please sign in again.', { status: 400, errorCode: 'CHALLENGE_EXPIRED' });
    let attempt;
    try {
      attempt = await otpService.verify({ challengeId: challenge.id, otp });
    } catch (err) {
      await audit('OTP_FAILED', { actorId: challenge.user_id, req, meta: { purpose: challenge.purpose, reason: err.errorCode } });
      throw err;
    }
    const consumed = await transaction(async (conn) => {
      const [r] = await conn.query('UPDATE auth_challenges SET consumed_at = NOW(3) WHERE id = ? AND consumed_at IS NULL', [challenge.id]);
      if (!r.affectedRows) return false; // already used in a parallel request
      await otpRepo.markVerified(attempt.id, conn);
      return true;
    });
    if (!consumed) throw new AppError('This code was already used', { status: 400, errorCode: 'OTP_INVALID' });
    await audit('OTP_VERIFIED', { actorId: challenge.user_id, req, meta: { purpose: challenge.purpose } });

    const user = await userRepo.findAuthById(challenge.user_id);
    assertActive(user); // status may have changed during the challenge

    let days = 0;
    if (trustDevice) {
      const options = await settingsService.get('auth.trusted_device_days_options');
      days = options.includes(trustDays) ? trustDays : await settingsService.get('auth.trusted_device_default_days');
    }
    const deviceHash = challenge.device_hash || sha256(ensureDeviceToken(req, res));
    const { limit, displaced } = await createSession(req, res, {
      user, deviceHash, authMethod: challenge.target?.startsWith('SSO:') ? challenge.target.slice(4) : challenge.purpose === 'NEW_DEVICE' ? 'PASSWORD_OTP' : 'OTP', otpVerified: true, trustDays: days,
    });
    return { trusted: days > 0, trustedDays: days, sessionLimit: limit, displacedSessions: displaced };
  },

  /** Trust the current device after the fact; allowed only within 15 minutes of an OTP-verified sign-in. */
  async trustCurrentDevice(req, { days }) {
    const s = req.auth.session;
    if (!s.otp_verified_at || Date.now() - new Date(s.otp_verified_at).getTime() > 15 * 60_000) {
      throw forbidden('Verify with OTP again to trust this device', 'OTP_REQUIRED');
    }
    const options = await settingsService.get('auth.trusted_device_days_options');
    if (!options.includes(days)) throw badRequest('Unsupported trust period');
    await deviceRepo.trust(s.device_id, new Date(Date.now() + days * 86400_000));
    await audit('DEVICE_TRUSTED', { actorId: req.auth.user.id, entityType: 'device', entityId: s.device_id, req, meta: { days } });
  },

  async logout(req, res) {
    if (req.auth?.session) {
      await sessionRepo.revoke(req.auth.session.id, 'LOGOUT');
      await audit('LOGOUT', { actorId: req.auth.user.id, entityType: 'session', entityId: req.auth.session.id, req });
    }
    cookies.clearSession(res);
  },

  async listSessions(req) {
    const rows = await sessionRepo.listActiveForUser(req.auth.user.id);
    return rows.map((r) => ({ ...r, current: r.id === req.auth.session.id }));
  },

  async revokeOwnSession(req, sessionId) {
    const s = await sessionRepo.findById(sessionId);
    if (!s || s.user_id !== req.auth.user.id) throw new AppError('Session not found', { status: 404, errorCode: 'NOT_FOUND' });
    await sessionRepo.revoke(s.id, 'USER_REVOKED', req.auth.user.id);
    if (s.device_id) await deviceRepo.untrust(s.device_id);
    await audit('SESSION_REVOKED', { actorId: req.auth.user.id, entityType: 'session', entityId: s.id, req });
    await audit('DEVICE_REVOKED', { actorId: req.auth.user.id, entityType: 'device', entityId: s.device_id, req });
    notificationService.forceLogout(s.id);
  },

  async logoutAllOthers(req) {
    const { user, session } = req.auth;
    const others = (await sessionRepo.listActiveForUser(user.id)).filter((s) => s.id !== session.id);
    await sessionRepo.revokeAllForUser(user.id, 'LOGOUT_ALL', { exceptId: session.id, by: user.id });
    await query('UPDATE user_devices SET is_trusted = 0, trusted_until = NULL WHERE user_id = ? AND id <> ?', [user.id, session.device_id]);
    others.forEach((s) => notificationService.forceLogout(s.id));
    await audit('LOGOUT_ALL_DEVICES', { actorId: user.id, entityType: 'user', entityId: user.id, req, meta: { revoked: others.length } });
    return { revoked: others.length };
  },

  /** Always responds identically; a reset email is sent only for existing active accounts. */
  async forgotPassword(req, { email }) {
    const user = await userRepo.findAuthByEmail(email);
    if (!user || user.status !== 'ACTIVE') return;
    const token = randomToken(32);
    const ttl = await settingsService.get('auth.password_reset_ttl_minutes');
    await resetTokenRepo.invalidateAllForUser(user.id);
    await resetTokenRepo.create({ userId: user.id, tokenHash: sha256(token), expiresAt: new Date(Date.now() + ttl * 60_000), ip: clientIp(req) });
    await emailService.send('passwordReset', { to: user.email, name: user.full_name, link: `${env.APP_URL}/reset-password?token=${encodeURIComponent(token)}`, minutes: ttl });
    await audit('PASSWORD_RESET', { actorId: user.id, entityType: 'user', entityId: user.id, req, meta: { stage: 'requested' } });
  },

  async resetPassword(req, { token, password }) {
    const row = await resetTokenRepo.findValid(sha256(token));
    if (!row) throw badRequest('This reset link is invalid or has expired', 'RESET_TOKEN_INVALID');
    const hash = await bcrypt.hash(password, BCRYPT_ROUNDS);
    await transaction(async (conn) => {
      const [r] = await conn.query('UPDATE password_reset_tokens SET used_at = NOW(3) WHERE id = ? AND used_at IS NULL', [row.id]);
      if (!r.affectedRows) throw badRequest('This reset link was already used', 'RESET_TOKEN_INVALID');
      await userRepo.setPassword(row.user_id, hash, conn);
      await resetTokenRepo.invalidateAllForUser(row.user_id, conn);
      await conn.query("UPDATE sessions SET revoked_at = NOW(3), revoked_reason = 'PASSWORD_RESET' WHERE user_id = ? AND revoked_at IS NULL", [row.user_id]);
      await conn.query('UPDATE user_devices SET is_trusted = 0, trusted_until = NULL WHERE user_id = ?', [row.user_id]);
    });
    await passkeyRepo.removeAllForUser(row.user_id); // a reset closes every other way in
    await audit('PASSWORD_RESET', { actorId: row.user_id, entityType: 'user', entityId: row.user_id, req, meta: { stage: 'completed' } });
  },

  async changePassword(req, { currentPassword, newPassword }) {
    const user = await userRepo.findAuthById(req.auth.user.id);
    if (!(await bcrypt.compare(currentPassword, user.password_hash))) throw badRequest('Current password is incorrect', 'INVALID_PASSWORD');
    await userRepo.setPassword(user.id, await bcrypt.hash(newPassword, BCRYPT_ROUNDS));
    await sessionRepo.revokeAllForUser(user.id, 'PASSWORD_CHANGED', { exceptId: req.auth.session.id, by: user.id });
    await audit('PASSWORD_CHANGED', { actorId: user.id, entityType: 'user', entityId: user.id, req });
  },

  /** Step 1 of a self-service mobile change: confirm the password, then send an OTP to the NEW number. */
  async requestMobileChange(req, { mobile, currentPassword }) {
    const user = await userRepo.findAuthById(req.auth.user.id);
    if (!(await bcrypt.compare(currentPassword, user.password_hash))) throw badRequest('Current password is incorrect', 'INVALID_PASSWORD');
    if (mobile === user.mobile) throw badRequest('This is already your mobile number', 'MOBILE_UNCHANGED');
    const [clash] = await query('SELECT id FROM users WHERE mobile = ? AND id <> ?', [mobile, user.id]);
    if (clash) throw conflict('This mobile number is already used by another account', 'MOBILE_IN_USE');

    await query("UPDATE auth_challenges SET consumed_at = NOW(3) WHERE user_id = ? AND purpose = 'MOBILE_CHANGE' AND consumed_at IS NULL", [user.id]);
    const challengeId = await challengeRepo.create({
      userId: user.id, purpose: 'MOBILE_CHANGE', tokenHash: sha256(randomToken(32)), deviceHash: null,
      ip: clientIp(req), expiresAt: new Date(Date.now() + 15 * 60 * 1000),
    });
    const r = await otpService.issue({ challengeId, userId: user.id, mobile, purpose: 'MOBILE_CHANGE', ip: clientIp(req) });
    return { ...r, maskedMobile: maskMobile(mobile) };
  },

  /** Step 2: verify the OTP sent to the new number and switch the account to it. */
  async verifyMobileChange(req, { otp }) {
    const userId = req.auth.user.id;
    const [challenge] = await query(
      "SELECT * FROM auth_challenges WHERE user_id = ? AND purpose = 'MOBILE_CHANGE' AND consumed_at IS NULL AND expires_at > NOW(3) ORDER BY id DESC LIMIT 1",
      [userId],
    );
    if (!challenge) throw badRequest('This request has expired. Start the mobile change again.', 'CHALLENGE_EXPIRED');
    const attempt = await otpService.verify({ challengeId: challenge.id, otp });
    const [clash] = await query('SELECT id FROM users WHERE mobile = ? AND id <> ?', [attempt.mobile, userId]);
    if (clash) throw conflict('This mobile number is already used by another account', 'MOBILE_IN_USE');
    const before = req.auth.user.mobile;
    await transaction(async (conn) => {
      await otpRepo.markVerified(attempt.id, conn);
      await challengeRepo.consume(challenge.id, conn);
      await userRepo.update(userId, { mobile: attempt.mobile }, conn);
    });
    await audit('USER_UPDATED', { actorId: userId, entityType: 'user', entityId: userId, req, meta: { fields: ['mobile'], self: true, from: maskMobile(before), to: maskMobile(attempt.mobile) } });
    return { mobile: attempt.mobile };
  },

  /** Step 1 of a self-service email change: confirm the password, then email an OTP to the NEW address. */
  async requestEmailChange(req, { email, currentPassword }) {
    const user = await userRepo.findAuthById(req.auth.user.id);
    if (!(await bcrypt.compare(currentPassword, user.password_hash))) throw badRequest('Current password is incorrect', 'INVALID_PASSWORD');
    const target = String(email).trim().toLowerCase();
    if (target === String(user.email).toLowerCase()) throw badRequest('This is already your email address', 'EMAIL_UNCHANGED');
    const [clash] = await query('SELECT id FROM users WHERE email = ? AND id <> ?', [target, user.id]);
    if (clash) throw conflict('This email is already used by another account', 'EMAIL_IN_USE');

    const [last] = await query("SELECT created_at FROM auth_challenges WHERE user_id = ? AND purpose = 'EMAIL_CHANGE' ORDER BY id DESC LIMIT 1", [user.id]);
    if (last) {
      const wait = Math.ceil(env.OTP_RESEND_COOLDOWN_SECONDS - (Date.now() - new Date(last.created_at).getTime()) / 1000);
      if (wait > 0) { const e = tooMany(`Please wait ${wait}s before requesting another code`, 'OTP_COOLDOWN'); e.details = { retryAfter: wait }; throw e; }
    }
    const [{ c }] = await query("SELECT COUNT(*) c FROM auth_challenges WHERE user_id = ? AND purpose = 'EMAIL_CHANGE' AND created_at > (NOW(3) - INTERVAL 60 MINUTE)", [user.id]);
    if (c >= env.OTP_MAX_SENDS_PER_HOUR) throw tooMany('Too many codes requested. Try again later.', 'OTP_SEND_LIMIT');

    await query("UPDATE auth_challenges SET consumed_at = NOW(3) WHERE user_id = ? AND purpose = 'EMAIL_CHANGE' AND consumed_at IS NULL", [user.id]);
    const challengeId = await challengeRepo.create({
      userId: user.id, purpose: 'EMAIL_CHANGE', tokenHash: sha256(randomToken(32)), deviceHash: null,
      ip: clientIp(req), expiresAt: new Date(Date.now() + env.OTP_TTL_SECONDS * 1000),
    });
    const otp = randomDigits(env.OTP_LENGTH);
    await query('UPDATE auth_challenges SET target = ?, otp_hash = ? WHERE id = ?', [target, hmacSha256(env.OTP_SECRET, `email:${challengeId}:${otp}`), challengeId]);
    try {
      await emailService.sendNow('emailChangeOtp', { to: target, name: user.full_name, otp, minutes: Math.round(env.OTP_TTL_SECONDS / 60) });
    } catch (err) {
      await challengeRepo.consume(challengeId);
      if (err.message === 'SMTP_NOT_CONFIGURED') throw new AppError('Email service is not configured. Contact your administrator.', { status: 503, errorCode: 'EMAIL_NOT_CONFIGURED' });
      throw new AppError('We could not send the verification email. Please try again shortly.', { status: 502, errorCode: 'EMAIL_SEND_FAILED' });
    }
    const [name, domain] = target.split('@');
    return { maskedEmail: `${name.slice(0, 2)}${'*'.repeat(Math.max(name.length - 2, 1))}@${domain}`, expiresIn: env.OTP_TTL_SECONDS, resendIn: env.OTP_RESEND_COOLDOWN_SECONDS };
  },

  /** Step 2: verify the OTP emailed to the new address and switch the account to it. */
  async verifyEmailChange(req, { otp }) {
    const userId = req.auth.user.id;
    const [challenge] = await query(
      "SELECT * FROM auth_challenges WHERE user_id = ? AND purpose = 'EMAIL_CHANGE' AND consumed_at IS NULL AND expires_at > NOW(3) ORDER BY id DESC LIMIT 1",
      [userId],
    );
    if (!challenge) throw badRequest('This code has expired. Start the email change again.', 'CHALLENGE_EXPIRED');
    if (challenge.attempts >= env.OTP_MAX_ATTEMPTS) throw tooMany('Too many incorrect attempts. Request a new code.', 'OTP_ATTEMPTS_EXCEEDED');
    const candidate = String(otp || '').replace(/\D/g, '');
    if (!candidate || !safeEqual(hmacSha256(env.OTP_SECRET, `email:${challenge.id}:${candidate}`), challenge.otp_hash)) {
      await query('UPDATE auth_challenges SET attempts = attempts + 1 WHERE id = ?', [challenge.id]);
      throw new AppError('Invalid or expired code', { status: 400, errorCode: 'OTP_INVALID' });
    }
    const [clash] = await query('SELECT id FROM users WHERE email = ? AND id <> ?', [challenge.target, userId]);
    if (clash) throw conflict('This email is already used by another account', 'EMAIL_IN_USE');
    const before = req.auth.user.email;
    await transaction(async (conn) => {
      await challengeRepo.consume(challenge.id, conn);
      await userRepo.update(userId, { email: challenge.target }, conn);
    });
    await audit('USER_UPDATED', { actorId: userId, entityType: 'user', entityId: userId, req, meta: { fields: ['email'], self: true, from: before, to: challenge.target, verified: 'email_otp' } });
    return { email: challenge.target };
  },

  hashPassword: (pw) => bcrypt.hash(pw, BCRYPT_ROUNDS),
};
