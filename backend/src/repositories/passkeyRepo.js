import { query, one } from '../config/db.js';

let ready = false;
let checkedAt = 0;

export const passkeyRepo = {
  /** True once migration 029 is applied. */
  async ready() {
    if (ready) return true;
    if (Date.now() - checkedAt < 30_000) return false;
    checkedAt = Date.now();
    try {
      await query('SELECT id FROM user_passkeys LIMIT 1');
      await query('SELECT kind FROM passkey_challenges LIMIT 1');
      ready = true;
    } catch { ready = false; }
    return ready;
  },
  async saveChallenge({ tokenHash, userId = null, kind, challenge, expiresAt }) {
    await query('DELETE FROM passkey_challenges WHERE expires_at < NOW(3)');
    await query('INSERT INTO passkey_challenges (token_hash, user_id, kind, challenge, expires_at) VALUES (?, ?, ?, ?, ?)', [tokenHash, userId, kind, challenge, expiresAt]);
  },
  /** Returns the challenge once; a second answer to the same prompt finds nothing. */
  async takeChallenge(tokenHash) {
    const row = await one('SELECT user_id, kind, challenge FROM passkey_challenges WHERE token_hash = ? AND expires_at > NOW(3)', [tokenHash]);
    if (!row) return null;
    const r = await query('DELETE FROM passkey_challenges WHERE token_hash = ?', [tokenHash]);
    return r.affectedRows ? row : null;
  },
  listForUser: (userId) => query('SELECT * FROM user_passkeys WHERE user_id = ? ORDER BY created_at DESC', [userId]),
  findByHash: (hash) => one('SELECT * FROM user_passkeys WHERE credential_hash = ?', [hash]),
  create: (p) => query(
    'INSERT INTO user_passkeys (user_id, device_id, rp_id, credential_hash, credential_id, public_key, counter, transports, label) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    [p.userId, p.deviceId, p.rpId, p.credentialHash, p.credentialId, p.publicKey, p.counter, p.transports, p.label],
  ),
  used: (id, counter) => query('UPDATE user_passkeys SET counter = ?, last_used_at = NOW(3) WHERE id = ?', [counter, id]),
  remove: async (id, userId) => (await query('DELETE FROM user_passkeys WHERE id = ? AND user_id = ?', [id, userId])).affectedRows > 0,
  /** After a password reset. Safe to call before migration 029. */
  async removeAllForUser(userId) { if (await passkeyRepo.ready()) await query('DELETE FROM user_passkeys WHERE user_id = ?', [userId]); },
};
