import { env } from '../config/env.js';
import { sessionRepo, deviceRepo } from '../repositories/authRepo.js';
import { userRepo } from '../repositories/userRepo.js';
import { settingsService } from '../services/settingsService.js';
import { cookies } from '../services/auth/cookies.js';
import { sha256, safeEqual } from '../utils/crypto.js';
import { query } from '../config/db.js';
import { unauthorized, forbidden } from '../utils/errors.js';
import { audit } from '../services/auditService.js';
import { describeRequestDevice, platformVersionFrom } from '../utils/device.js';
import { recordAction } from '../realtime/presence.js';

const TOUCH_INTERVAL_MS = 60_000;

/** Bearer token sent by the MCP connector, or null. */
export function bearerToken(req) {
  const header = req.get('authorization') || '';
  const match = header.match(/^Bearer\s+([A-Za-z0-9_-]{32,200})$/);
  return match ? match[1] : null;
}

/**
 * Owner API token (Claude MCP connector). Acts as the active Owner account without creating a browser
 * session, so the owner is never signed out of the CRM by the connector. Every write is still audited.
 */
async function authenticateOwnerToken(req, token) {
  if (!env.OWNER_API_TOKEN_SHA256 || !safeEqual(sha256(token), env.OWNER_API_TOKEN_SHA256)) {
    throw unauthorized('Invalid API token', 'INVALID_API_TOKEN');
  }
  const [owner] = await query(
    `SELECT u.id FROM users u JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id
     WHERE r.code = 'OWNER' AND u.status = 'ACTIVE' ORDER BY u.id LIMIT 1`,
  );
  if (!owner) throw unauthorized('No active Owner account', 'OWNER_NOT_FOUND');
  const [user, ctx] = await Promise.all([userRepo.findById(owner.id), userRepo.loadAuthContext(owner.id)]);
  req.auth = { user, session: { id: null, user_id: owner.id, via: 'api_token' }, ctx, viaApiToken: true };
}

export async function authenticate(req, res, next) {
  try {
    const apiToken = bearerToken(req);
    if (apiToken) {
      await authenticateOwnerToken(req, apiToken);
      return next();
    }
    const token = cookies.read(req, env.SESSION_COOKIE_NAME);
    if (!token) throw unauthorized();
    const session = await sessionRepo.findActiveByToken(sha256(token));
    if (!session) {
      cookies.clearSession(res);
      const old = await sessionRepo.findAnyByToken(sha256(token));
      if (old?.revoked_reason === 'SIGNED_IN_ELSEWHERE') {
        const err = unauthorized(`Your account was signed in on ${old.replaced_by_device || 'another device'}, so you were signed out here.`, 'SESSION_REPLACED');
        err.details = { device: old.replaced_by_device };
        throw err;
      }
      throw unauthorized('Your session has expired. Please sign in again.', 'SESSION_EXPIRED');
    }

    const idleMinutes = await settingsService.get('auth.session_idle_minutes');
    if (Date.now() - new Date(session.last_activity_at).getTime() > idleMinutes * 60_000) {
      await sessionRepo.revoke(session.id, 'IDLE_TIMEOUT');
      await audit('SESSION_REVOKED', { actorId: session.user_id, entityType: 'session', entityId: session.id, req, meta: { reason: 'IDLE_TIMEOUT' } });
      cookies.clearSession(res);
      throw unauthorized('Your session timed out. Please sign in again.', 'SESSION_EXPIRED');
    }
    if (session.user_status !== 'ACTIVE') {
      await sessionRepo.revoke(session.id, `USER_${session.user_status}`);
      cookies.clearSession(res);
      throw unauthorized(session.user_status === 'BLOCKED' ? 'Your account has been blocked. Contact the system owner.' : 'Your account is not active', `ACCOUNT_${session.user_status}`);
    }

    const [user, ctx] = await Promise.all([userRepo.findById(session.user_id), userRepo.loadAuthContext(session.user_id)]);
    req.auth = { user, session, ctx };

    // Live users page: remember the latest successful write (or export) in plain words.
    if (req.method !== 'GET' || req.originalUrl.includes('/export')) {
      res.on('finish', () => { if (res.statusCode < 400) recordAction(session.user_id, req.method, req.originalUrl); });
    }

    if (Date.now() - new Date(session.last_activity_at).getTime() > TOUCH_INTERVAL_MS) {
      // Sliding expiry: once a session is past a fifth of its life, push it forward and re-issue the cookie, so people who use
      // the CRM every day are never signed out. Idle sessions still end after auth.session_idle_minutes.
      const absoluteDays = await settingsService.get('auth.session_absolute_days');
      const maxAgeMs = absoluteDays * 86400_000;
      if (new Date(session.expires_at).getTime() - Date.now() < maxAgeMs * 0.8) {
        sessionRepo.extend(session.id, new Date(Date.now() + maxAgeMs)).catch(() => {});
        cookies.setSession(res, token, maxAgeMs);
      } else {
        sessionRepo.touch(session.id).catch(() => {});
      }
      // Refresh the OS label when the browser reports its real platform version (e.g. Windows 11 behind a frozen "Windows NT 10.0" UA).
      const os = platformVersionFrom(req) ? describeRequestDevice(req).os : null;
      if (session.device_id) deviceRepo.touch(session.device_id, os).catch(() => {});
    }
    return next();
  } catch (err) {
    return next(err);
  }
}

export const requirePermission = (...perms) => (req, _res, next) => {
  const p = req.auth?.ctx?.permissions;
  if (!p) return next(unauthorized());
  return perms.every((x) => p.has(x)) ? next() : next(forbidden());
};

export const requireAnyPermission = (...perms) => (req, _res, next) => {
  const p = req.auth?.ctx?.permissions;
  if (!p) return next(unauthorized());
  return perms.some((x) => p.has(x)) ? next() : next(forbidden());

  
};

export const requireArea = (area) => requirePermission(`area.${area}`);
