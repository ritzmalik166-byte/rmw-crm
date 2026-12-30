import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { one } from '../../config/db.js';
import { AppError, unauthorized, forbidden } from '../../utils/errors.js';
import { audit } from '../auditService.js';
import { completeFirstFactor, assertActive } from './authService.js';
import { FIREBASE_PROVIDERS, verifyFirebaseToken } from './firebaseToken.js';
import { signInSchemaReady } from './signInSchema.js';
import { socialSignup } from './socialSignup.js';
import { ssoService } from './ssoService.js';

const KEYS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const known = Object.values(FIREBASE_PROVIDERS).map((p) => p.key);
const allowed = env.FIREBASE_LOGIN_PROVIDERS.split(',').map((s) => s.trim().toLowerCase()).filter((k) => known.includes(k));
const configured = Boolean(env.FIREBASE_PROJECT_ID && env.FIREBASE_WEB_API_KEY && allowed.length);

let keys = new Map();
let keysUntil = 0;
let fetchedAt = 0;
/** Google's signing keys, cached for as long as Google says. An unknown key id refreshes at most once a minute. */
async function getKey(kid) {
  const stale = Date.now() > keysUntil || !keys.has(kid);
  if (stale && Date.now() - fetchedAt > (keys.size ? 60_000 : 0)) {
    const r = await fetch(KEYS_URL, { signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new Error(`keys_${r.status}`);
    const { keys: list } = await r.json();
    keys = new Map(list.map((k) => [k.kid, crypto.createPublicKey({ key: k, format: 'jwk' })]));
    fetchedAt = Date.now();
    keysUntil = fetchedAt + Number(/max-age=(\d+)/.exec(r.headers.get('cache-control') || '')?.[1] || 3600) * 1000;
  }
  return keys.get(kid);
}

let schemaOk = false;
let checkedAt = 0;
/** True once migrations 027 and 028 are applied. */
async function schemaReady() {
  if (schemaOk) return true;
  if (!(await signInSchemaReady()) || Date.now() - checkedAt < 30_000) return false;
  checkedAt = Date.now();
  const c = await one("SELECT COLUMN_TYPE AS type FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'user_identities' AND COLUMN_NAME = 'provider'");
  schemaOk = String(c?.type || '').includes('TWITTER');
  return schemaOk;
}

export const firebaseService = {
  /** Settings the sign-in page needs, or null when Firebase is off. The web API key is public by design. */
  async publicConfig() {
    if (!configured || !(await schemaReady())) return null;
    return {
      apiKey: env.FIREBASE_WEB_API_KEY, projectId: env.FIREBASE_PROJECT_ID,
      authDomain: env.FIREBASE_AUTH_DOMAIN || `${env.FIREBASE_PROJECT_ID}.firebaseapp.com`,
      providers: allowed,
    };
  },

  /** Only active CRM accounts can sign in (someone new is asked for their details first); a new device still needs the mobile OTP. */
  async signIn(req, res, { idToken }) {
    if (!configured || !(await schemaReady())) throw new AppError('That sign-in option is not available right now.', { status: 503, errorCode: 'SSO_UNAVAILABLE' });
    let who;
    try {
      who = await verifyFirebaseToken(idToken, { projectId: env.FIREBASE_PROJECT_ID, allowed, getKey });
    } catch (err) {
      logger.warn({ reason: err.message }, 'Firebase sign-in failed');
      if (err.message === 'email_unverified') throw forbidden('That account has no verified email, so we could not match it to a CRM user.', 'EMAIL_UNVERIFIED');
      throw unauthorized('We could not sign you in with that account. Please try again.', 'SSO_FAILED');
    }
    const user = await ssoService.resolveUser(who.code, who);
    if (!user && (await socialSignup.begin(res, { ...who, provider: who.code }))) return { needsSignup: true };
    if (!user || user.status !== 'ACTIVE') {
      await audit('LOGIN_FAILED', { actorId: user?.id || null, req, meta: { method: who.code, reason: user ? `status_${user.status}` : 'no_account' } });
      if (user) assertActive(user);
      throw forbidden('This CRM account is already linked to a different sign-in account. Use that one, or your password.', 'NO_ACCOUNT');
    }
    return completeFirstFactor(req, res, { user, method: who.code });
  },
};
