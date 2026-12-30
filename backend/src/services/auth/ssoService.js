import crypto from 'node:crypto';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { query, one } from '../../config/db.js';
import { userRepo } from '../../repositories/userRepo.js';
import { randomToken, safeEqual, encrypt, decrypt } from '../../utils/crypto.js';
import { audit } from '../auditService.js';
import { cookies } from './cookies.js';
import { getProvider, readIdToken } from './ssoProviders.js';
import { signInSchemaReady } from './signInSchema.js';
import { socialSignup } from './socialSignup.js';
import { completeFirstFactor } from './authService.js';

const baseUrl = () => (env.SSO_REDIRECT_BASE_URL || env.APP_URL).replace(/\/+$/, '');
const redirectUri = (key) => `${baseUrl()}/api/auth/sso/${key}/callback`;
const safeNext = (n) => (typeof n === 'string' && /^\/(?![/\\])[^\s\\]{0,300}$/.test(n) ? n : null);
const loginUrl = (params) => `${baseUrl()}/login?${new URLSearchParams(Object.entries(params).filter(([, v]) => v))}`;

export const ssoService = {
  /** Sends the browser to the provider. State, nonce and PKCE verifier travel in an encrypted, httpOnly cookie. */
  async start(req, res, key) {
    const p = getProvider(key);
    if (!p || !(await signInSchemaReady())) return res.redirect(303, loginUrl({ ssoError: 'unavailable' }));
    const flow = { key, state: randomToken(24), nonce: randomToken(24), verifier: randomToken(48), next: safeNext(req.query.next), exp: Date.now() + 10 * 60_000 };
    cookies.setSso(res, encrypt(JSON.stringify(flow)));
    const q = new URLSearchParams({ client_id: p.clientId, redirect_uri: redirectUri(key), response_type: 'code', scope: 'openid email profile', state: flow.state, ...p.extra });
    if (p.nonce) q.set('nonce', flow.nonce);
    if (p.pkce) { q.set('code_challenge', crypto.createHash('sha256').update(flow.verifier).digest('base64url')); q.set('code_challenge_method', 'S256'); }
    return res.redirect(303, `${p.authorizeUrl}?${q}`);
  },

  /** Provider callback. Only existing, active CRM accounts can sign in; a new device still needs the mobile OTP. */
  async callback(req, res, key) {
    let flow = null;
    try { flow = JSON.parse(decrypt(cookies.read(req, cookies.SSO))); } catch { /* missing or tampered */ }
    cookies.clearSso(res);
    const fail = (ssoError) => res.redirect(303, loginUrl({ ssoError, next: flow?.next }));
    const p = getProvider(key);
    if (!p || !(await signInSchemaReady())) return fail('unavailable');
    if (!flow || flow.key !== key || flow.exp < Date.now() || !safeEqual(flow.state, String(req.query.state || ''))) return fail('expired');
    if (req.query.error || !req.query.code) return fail('cancelled');

    let identity;
    try {
      const body = new URLSearchParams({ grant_type: 'authorization_code', code: String(req.query.code), redirect_uri: redirectUri(key), client_id: p.clientId, client_secret: p.clientSecret });
      if (p.pkce) body.set('code_verifier', flow.verifier);
      const r = await fetch(p.tokenUrl, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' }, body, signal: AbortSignal.timeout(10_000) });
      const json = await r.json().catch(() => ({}));
      if (!r.ok || !json.id_token) throw new Error(`token_${r.status}_${json.error || 'no_id_token'}`);
      identity = readIdToken(p, json.id_token, { nonce: flow.nonce });
    } catch (err) {
      logger.warn({ provider: p.code, reason: err.message }, 'Social sign-in failed');
      return fail(err.message === 'email_unverified' ? 'email_unverified' : 'failed');
    }

    const user = await this.resolveUser(p.code, identity);
    if (!user && (await socialSignup.begin(res, { ...identity, provider: p.code }))) return res.redirect(303, loginUrl({ sso: 'signup' }));
    if (!user || user.status !== 'ACTIVE') {
      await audit('LOGIN_FAILED', { actorId: user?.id || null, req, meta: { method: p.code, reason: user ? `status_${user.status}` : 'no_account' } });
      return fail(user ? 'inactive' : 'no_account');
    }
    try {
      const r = await completeFirstFactor(req, res, { user, method: p.code });
      return res.redirect(303, loginUrl({ sso: r.requiresOtp ? 'otp' : 'done', next: flow.next }));
    } catch (err) {
      logger.warn({ provider: p.code, reason: err.errorCode || err.message }, 'Social sign-in could not finish');
      return fail(err.status === 429 ? 'otp_limit' : 'otp_failed');
    }
  },

  /** Linked provider account first; otherwise link by verified email, once. */
  async resolveUser(provider, { subject, email }) {
    const linked = await one('SELECT user_id FROM user_identities WHERE provider = ? AND subject = ?', [provider, subject]);
    if (linked) return userRepo.findAuthById(linked.user_id);
    const user = await userRepo.findAuthByEmail(email);
    if (!user || user.status !== 'ACTIVE') return user;
    const other = await one('SELECT id FROM user_identities WHERE provider = ? AND user_id = ?', [provider, user.id]);
    if (other) return null; // this CRM account is already tied to a different provider account
    await query('INSERT IGNORE INTO user_identities (user_id, provider, subject, email) VALUES (?, ?, ?, ?)', [user.id, provider, subject, email]);
    return user;
  },
};
