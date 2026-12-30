import { query, one } from '../../config/db.js';
import { userRepo } from '../../repositories/userRepo.js';
import { randomToken, randomDigits, safeEqual, sha256 } from '../../utils/crypto.js';
import { describeRequestDevice } from '../../utils/device.js';
import { clientIp } from '../../utils/http.js';
import { AppError, badRequest, forbidden } from '../../utils/errors.js';
import { audit } from '../auditService.js';
import { cookies } from './cookies.js';
import { passkeyService } from './passkeyService.js';
import { signInSchemaReady } from './signInSchema.js';
import { assertActive, createSession, ensureDeviceToken, sessionLimitFor } from './authService.js';

const TTL_SECONDS = 120;
const expired = () => new AppError('This sign-in code has expired. Refresh it on your computer and scan again.', { status: 410, errorCode: 'QR_EXPIRED' });

async function findPending(token) {
  const row = await one("SELECT * FROM login_handoffs WHERE qr_hash = ? AND status = 'PENDING' AND expires_at > NOW(3)", [sha256(token)]);
  if (!row) throw expired();
  return row;
}

/**
 * Smart sign-in. The computer shows a QR code and a two-digit number; a phone already signed in to the CRM scans it,
 * sees which computer is asking, and types the number to approve. The QR alone is useless: the session is only ever
 * given to the browser that created the code (it holds a separate httpOnly secret).
 */
export const qrLoginService = {
  async start(req, res) {
    if (!(await signInSchemaReady())) throw new AppError('Smart sign-in is not available yet', { status: 503, errorCode: 'QR_UNAVAILABLE' });
    const token = randomToken(32);
    const secret = randomToken(32);
    const matchCode = randomDigits(2);
    const d = describeRequestDevice(req);
    await query('DELETE FROM login_handoffs WHERE expires_at < NOW(3) - INTERVAL 1 DAY');
    await query(
      `INSERT INTO login_handoffs (qr_hash, poll_hash, device_hash, match_code, device_name, browser, operating_system, ip_address, expires_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [sha256(token), sha256(secret), sha256(ensureDeviceToken(req, res)), matchCode, d.deviceName.slice(0, 190), d.browser.slice(0, 100), d.os.slice(0, 100), clientIp(req), new Date(Date.now() + TTL_SECONDS * 1000)],
    );
    cookies.setQr(res, secret, TTL_SECONDS * 1000 + 30_000);
    return { token, matchCode, expiresIn: TTL_SECONDS };
  },

  /** Asked every few seconds by the computer. Creates its session exactly once, after approval. */
  async poll(req, res) {
    const secret = cookies.read(req, cookies.QR);
    const row = secret && await signInSchemaReady()
      ? await one('SELECT *, expires_at > NOW(3) AS live FROM login_handoffs WHERE poll_hash = ?', [sha256(secret)]) : null;
    if (!row || !row.live || row.status === 'USED') return { status: 'EXPIRED' };
    if (row.status !== 'APPROVED') return { status: row.status };
    const claimed = await query("UPDATE login_handoffs SET status = 'USED' WHERE id = ? AND status = 'APPROVED'", [row.id]);
    if (!claimed.affectedRows) return { status: 'EXPIRED' };
    cookies.clearQr(res);
    const user = await userRepo.findAuthById(row.user_id);
    assertActive(user); // may have changed since the approval
    const { limit, displaced } = await createSession(req, res, { user, deviceHash: row.device_hash, authMethod: 'QR', otpVerified: false });
    return { status: 'SIGNED_IN', sessionLimit: limit, displacedSessions: displaced };
  },

  /** What the phone shows before approving. */
  async info(req, { token }) {
    const row = await findPending(token);
    const user = await userRepo.findAuthById(req.auth.user.id);
    return {
      device: row.device_name, browser: row.browser, os: row.operating_system, ip: row.ip_address, requestedAt: row.created_at,
      sameNetwork: row.ip_address === clientIp(req), passkeyRequired: (await passkeyService.onThisDevice(req)).length > 0, signsOutThisDevice: (await sessionLimitFor(user)) === 1,
    };
  },

  async decide(req, res, { token, approve, code, passkey }) {
    if (req.auth.viaApiToken) throw forbidden();
    const row = await findPending(token);
    if (approve) await passkeyService.assertApproval(req, res, passkey);
    const actor = { actorId: req.auth.user.id, entityType: 'user', entityId: req.auth.user.id, req };
    const from = { browser: row.browser, os: row.operating_system, ip: row.ip_address };
    const matches = approve && safeEqual(row.match_code, code || '');
    // One wrong number ends the request, so it cannot be guessed.
    const r = await query("UPDATE login_handoffs SET status = ?, user_id = ? WHERE id = ? AND status = 'PENDING' AND expires_at > NOW(3)", [matches ? 'APPROVED' : 'DENIED', req.auth.user.id, row.id]);
    if (!r.affectedRows) throw expired();
    await audit(matches ? 'QR_LOGIN_APPROVED' : 'QR_LOGIN_DENIED', { ...actor, meta: { ...from, ...(approve && !matches ? { reason: 'wrong_number' } : {}) } });
    if (approve && !matches) throw badRequest('That number does not match. For your safety this request was cancelled. Refresh the code on your computer and try again.', 'QR_CODE_MISMATCH');
    return { approved: matches };
  },
};
