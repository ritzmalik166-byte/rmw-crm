import { generateRegistrationOptions, verifyRegistrationResponse, generateAuthenticationOptions, verifyAuthenticationResponse } from '@simplewebauthn/server';
import { corsOrigins } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { passkeyRepo } from '../../repositories/passkeyRepo.js';
import { userRepo } from '../../repositories/userRepo.js';
import { randomToken, sha256 } from '../../utils/crypto.js';
import { describeRequestDevice } from '../../utils/device.js';
import { AppError, badRequest, forbidden, notFound, unauthorized } from '../../utils/errors.js';
import { audit } from '../auditService.js';
import { cookies } from './cookies.js';
import { assertActive, createSession, ensureDeviceToken } from './authService.js';

const TTL_MS = 5 * 60_000;
const FRESH_OTP_MS = 15 * 60_000;
const list = (t) => (t ? t.split(',') : undefined);

/** The site this browser is on. Passkeys belong to a host name, so it must be one of our own addresses. */
function site(req) {
  const origin = req.get('origin');
  if (!origin || !corsOrigins.includes(origin)) throw forbidden('Request origin not allowed', 'CSRF_REJECTED');
  return { origin, rpId: new URL(origin).hostname };
}
async function assertReady(req) {
  if (req.auth?.viaApiToken) throw forbidden();
  if (!(await passkeyRepo.ready())) throw new AppError('Face or fingerprint sign-in is not available yet', { status: 503, errorCode: 'PASSKEY_UNAVAILABLE' });
}
async function remember(res, { userId, kind, challenge }) {
  const token = randomToken(32);
  await passkeyRepo.saveChallenge({ tokenHash: sha256(token), userId, kind, challenge, expiresAt: new Date(Date.now() + TTL_MS) });
  cookies.setPasskey(res, token, TTL_MS);
}
async function recall(req, res, kind, userId = null) {
  const token = cookies.read(req, cookies.PASSKEY);
  cookies.clearPasskey(res);
  const c = token && await passkeyRepo.takeChallenge(sha256(token));
  if (!c || c.kind !== kind || (c.user_id ?? null) !== userId) throw badRequest('That took too long. Please try again.', 'PASSKEY_EXPIRED');
  return c.challenge;
}
/** Checks a face / fingerprint answer and returns the stored passkey. */
async function verifyAnswer(req, res, { response, kind, userId = null }) {
  const { origin, rpId } = site(req);
  const challenge = await recall(req, res, kind, userId);
  const failed = () => unauthorized('We could not confirm that. Try again, or sign in another way.', 'PASSKEY_FAILED');
  const key = await passkeyRepo.findByHash(sha256(response.id));
  if (!key || key.rp_id !== rpId || (userId && key.user_id !== userId)) {
    throw unauthorized('This device is no longer set up for the CRM. Sign in another way, then turn it on again.', 'PASSKEY_UNKNOWN');
  }
  let v;
  try {
    v = await verifyAuthenticationResponse({
      response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpId, requireUserVerification: true,
      credential: { id: key.credential_id, publicKey: new Uint8Array(Buffer.from(key.public_key, 'base64url')), counter: Number(key.counter), transports: list(key.transports) },
    });
  } catch (err) { logger.warn({ reason: err.message }, 'Passkey check failed'); throw failed(); }
  if (!v.verified) throw failed();
  await passkeyRepo.used(key.id, v.authenticationInfo.newCounter);
  return key;
}

/**
 * Face ID, fingerprint, Touch ID and Windows Hello, through passkeys (WebAuthn). The device checks the person and signs a
 * one-time challenge; the CRM only ever holds a public key. Turned on after an OTP; later sign-ins need no password or OTP.
 */
export const passkeyService = {
  async registerOptions(req, res) {
    await assertReady(req);
    const { rpId } = site(req);
    const { user, session } = req.auth;
    if (!session.otp_verified_at || Date.now() - new Date(session.otp_verified_at).getTime() > FRESH_OTP_MS) {
      throw forbidden('Confirm it’s you with a code sent to your mobile first', 'OTP_REQUIRED');
    }
    const keys = await passkeyRepo.listForUser(user.id);
    const options = await generateRegistrationOptions({
      rpName: 'RMW CRM', rpID: rpId, userID: new TextEncoder().encode(`rmw-crm:${user.id}`), userName: user.email, userDisplayName: user.full_name,
      attestationType: 'none',
      excludeCredentials: keys.filter((k) => k.rp_id === rpId).map((k) => ({ id: k.credential_id, transports: list(k.transports) })),
      authenticatorSelection: { authenticatorAttachment: 'platform', residentKey: 'required', userVerification: 'required' },
    });
    await remember(res, { userId: user.id, kind: 'REGISTER', challenge: options.challenge });
    return options;
  },

  async register(req, res, { response }) {
    await assertReady(req);
    const { origin, rpId } = site(req);
    const { user, session } = req.auth;
    const challenge = await recall(req, res, 'REGISTER', user.id);
    let v;
    try {
      v = await verifyRegistrationResponse({ response, expectedChallenge: challenge, expectedOrigin: origin, expectedRPID: rpId, requireUserVerification: true });
    } catch (err) { logger.warn({ reason: err.message }, 'Passkey setup failed'); }
    if (!v?.verified) throw badRequest('We could not turn this on. Please try again.', 'PASSKEY_FAILED');
    const c = v.registrationInfo.credential;
    await passkeyRepo.create({
      userId: user.id, deviceId: session.device_id, rpId, credentialHash: sha256(c.id), credentialId: c.id, publicKey: Buffer.from(c.publicKey).toString('base64url'),
      counter: c.counter, transports: (c.transports || []).join(',').slice(0, 190) || null, label: describeRequestDevice(req).deviceName.slice(0, 190),
    });
    await audit('PASSKEY_ADDED', { actorId: user.id, entityType: 'user', entityId: user.id, req });
    return null;
  },

  async loginOptions(req, res) {
    await assertReady(req);
    const options = await generateAuthenticationOptions({ rpID: site(req).rpId, userVerification: 'required' });
    await remember(res, { kind: 'LOGIN', challenge: options.challenge });
    return options;
  },

  async login(req, res, { response }) {
    await assertReady(req);
    const key = await verifyAnswer(req, res, { response, kind: 'LOGIN' });
    const user = await userRepo.findAuthById(key.user_id);
    if (user.status !== 'ACTIVE') {
      await audit('LOGIN_FAILED', { actorId: user.id, req, meta: { method: 'PASSKEY', reason: `status_${user.status}` } });
      assertActive(user);
    }
    const { limit, displaced } = await createSession(req, res, { user, deviceHash: sha256(ensureDeviceToken(req, res)), authMethod: 'PASSKEY', otpVerified: false });
    return { requiresOtp: false, sessionLimit: limit, displacedSessions: displaced };
  },

  /** Passkeys set up from the device this session is on: smart sign-in approvals from it need the face / fingerprint too. */
  async onThisDevice(req) {
    if (!(await passkeyRepo.ready())) return [];
    const host = (() => { try { return new URL(req.get('origin')).hostname; } catch { return null; } })();
    return (await passkeyRepo.listForUser(req.auth.user.id)).filter((k) => k.device_id === req.auth.session.device_id && k.rp_id === host);
  },
  async approveOptions(req, res) {
    await assertReady(req);
    const keys = await this.onThisDevice(req);
    const options = await generateAuthenticationOptions({ rpID: site(req).rpId, userVerification: 'required', allowCredentials: keys.map((k) => ({ id: k.credential_id, transports: list(k.transports) })) });
    await remember(res, { userId: req.auth.user.id, kind: 'APPROVE', challenge: options.challenge });
    return options;
  },
  async assertApproval(req, res, response) {
    if (!(await this.onThisDevice(req)).length) return;
    if (!response) throw forbidden('Confirm with your face or fingerprint to approve', 'PASSKEY_REQUIRED');
    await verifyAnswer(req, res, { response, kind: 'APPROVE', userId: req.auth.user.id });
  },

  async list(req) {
    if (req.auth.viaApiToken || !(await passkeyRepo.ready())) return { available: false, keys: [] };
    const rows = await passkeyRepo.listForUser(req.auth.user.id);
    return { available: true, keys: rows.map((k) => ({ id: k.id, label: k.label, createdAt: k.created_at, lastUsedAt: k.last_used_at, thisDevice: k.device_id === req.auth.session.device_id })) };
  },
  async remove(req, id) {
    await assertReady(req);
    if (!(await passkeyRepo.remove(id, req.auth.user.id))) throw notFound('Not found');
    await audit('PASSKEY_REMOVED', { actorId: req.auth.user.id, entityType: 'user', entityId: req.auth.user.id, req });
  },
};
