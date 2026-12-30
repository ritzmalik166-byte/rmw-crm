import crypto from 'node:crypto';

/** Firebase provider id -> our key and the code stored in sessions.auth_method / user_identities.provider. */
export const FIREBASE_PROVIDERS = {
  'google.com': { key: 'google', code: 'GOOGLE' },
  'microsoft.com': { key: 'microsoft', code: 'MICROSOFT' },
  'apple.com': { key: 'apple', code: 'APPLE' },
  'github.com': { key: 'github', code: 'GITHUB' },
  'facebook.com': { key: 'facebook', code: 'FACEBOOK' },
  'yahoo.com': { key: 'yahoo', code: 'YAHOO' },
  'twitter.com': { key: 'twitter', code: 'TWITTER' },
};

const SKEW = 60; // seconds
const MAX_SIGN_IN_AGE = 5 * 60; // the token must come from a sign-in that has just happened
const decode = (part) => JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));

/**
 * Verifies a Firebase ID token (firebase.google.com/docs/auth/admin/verify-id-tokens, "third-party JWT library").
 * `getKey(kid)` returns Google's public key. `allowed` lists our provider keys.
 * Returns { code, subject, email, name } or throws an Error whose message is a short reason code.
 */
export async function verifyFirebaseToken(token, { projectId, allowed, getKey, now = Date.now() }) {
  const parts = String(token).split('.');
  let head; let c;
  try { if (parts.length !== 3) throw new Error(); head = decode(parts[0]); c = decode(parts[1]); } catch { throw new Error('bad_token'); }
  if (!head || !c || head.alg !== 'RS256' || typeof head.kid !== 'string') throw new Error('bad_token');
  const key = await getKey(head.kid);
  if (!key || !crypto.verify('RSA-SHA256', Buffer.from(`${parts[0]}.${parts[1]}`), key, Buffer.from(parts[2], 'base64url'))) throw new Error('bad_signature');

  const t = Math.floor(now / 1000);
  if (!projectId || c.aud !== projectId || c.iss !== `https://securetoken.google.com/${projectId}`) throw new Error('bad_project');
  if (!(c.exp > t - SKEW) || !(c.iat <= t + SKEW)) throw new Error('expired');
  if (!(c.auth_time <= t + SKEW) || !(c.auth_time > t - MAX_SIGN_IN_AGE)) throw new Error('expired');
  if (typeof c.sub !== 'string' || !c.sub) throw new Error('no_subject');

  // Email/password, phone and anonymous Firebase accounts are never accepted: anyone can create those.
  const id = c.firebase?.sign_in_provider;
  const p = Object.hasOwn(FIREBASE_PROVIDERS, id || '') ? FIREBASE_PROVIDERS[id] : null;
  if (!p || !allowed.includes(p.key)) throw new Error('provider_not_allowed');
  const subject = c.firebase.identities?.[id]?.[0];
  if (!subject) throw new Error('no_subject');
  if (c.email_verified !== true || !c.email) throw new Error('email_unverified');
  return { code: p.code, subject: String(subject), email: String(c.email).trim().toLowerCase(), name: typeof c.name === 'string' ? c.name.trim() : '' };
}
