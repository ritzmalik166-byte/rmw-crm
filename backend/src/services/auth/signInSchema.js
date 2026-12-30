import { query } from '../../config/db.js';

let ready = false;
let checkedAt = 0;

/** True once migration 027 is applied. Until then social and QR sign-in stay hidden and everything else works as before. */
export async function signInSchemaReady() {
  if (ready) return true;
  if (Date.now() - checkedAt < 30_000) return false;
  checkedAt = Date.now();
  try {
    await query('SELECT id FROM login_handoffs LIMIT 1');
    await query('SELECT id FROM user_identities LIMIT 1');
    ready = true;
  } catch { ready = false; }
  return ready;
}
