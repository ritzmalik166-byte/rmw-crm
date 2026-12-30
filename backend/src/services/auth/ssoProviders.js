import { env } from '../../config/env.js';

/** OpenID Connect providers. A provider is offered only when its keys are set in .env. */
const PROVIDERS = {
  google: {
    code: 'GOOGLE', label: 'Google',
    clientId: env.GOOGLE_LOGIN_CLIENT_ID, clientSecret: env.GOOGLE_LOGIN_CLIENT_SECRET,
    authorizeUrl: 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl: 'https://oauth2.googleapis.com/token',
    issuers: ['https://accounts.google.com', 'accounts.google.com'],
    pkce: true, nonce: true, extra: { prompt: 'select_account' },
    // Google states explicitly whether it verified the address.
    email: (c) => (c.email_verified === true || c.email_verified === 'true' ? c.email : null),
  },
  microsoft: {
    code: 'MICROSOFT', label: 'Microsoft',
    clientId: env.MICROSOFT_LOGIN_CLIENT_ID, clientSecret: env.MICROSOFT_LOGIN_CLIENT_SECRET, tenant: env.MICROSOFT_LOGIN_TENANT_ID,
    authorizeUrl: `https://login.microsoftonline.com/${env.MICROSOFT_LOGIN_TENANT_ID}/oauth2/v2.0/authorize`,
    tokenUrl: `https://login.microsoftonline.com/${env.MICROSOFT_LOGIN_TENANT_ID}/oauth2/v2.0/token`,
    issuers: [`https://login.microsoftonline.com/${env.MICROSOFT_LOGIN_TENANT_ID}/v2.0`],
    pkce: true, nonce: true, extra: { prompt: 'select_account' },
    // Microsoft does not verify `email`, so another company's admin could type any address. Only our own tenant is accepted.
    email: (c) => (c.tid === env.MICROSOFT_LOGIN_TENANT_ID ? c.email || c.preferred_username : null),
  },
  linkedin: {
    code: 'LINKEDIN', label: 'LinkedIn',
    clientId: env.LINKEDIN_LOGIN_CLIENT_ID, clientSecret: env.LINKEDIN_LOGIN_CLIENT_SECRET,
    authorizeUrl: 'https://www.linkedin.com/oauth/v2/authorization',
    tokenUrl: 'https://www.linkedin.com/oauth/v2/accessToken',
    issuers: ['https://www.linkedin.com', 'https://www.linkedin.com/oauth'],
    pkce: false, nonce: false, extra: {}, // LinkedIn's web flow supports neither; `state` still binds the browser
    email: (c) => (c.email_verified === true || c.email_verified === 'true' ? c.email : null),
  },
};

export function getProvider(key) {
  const p = Object.hasOwn(PROVIDERS, key) ? PROVIDERS[key] : null;
  if (!p || !p.clientId || !p.clientSecret || (key === 'microsoft' && !p.tenant)) return null;
  return p;
}
export const enabledProviders = () => Object.keys(PROVIDERS).filter((k) => getProvider(k));

/**
 * Checks the claims of an ID token received directly from the provider's token endpoint over TLS
 * (OpenID Connect Core 3.1.3.7 allows TLS in place of the signature check in that case).
 * Returns { subject, email } or throws an Error whose message is a short reason code.
 */
export function readIdToken(provider, idToken, { nonce, now = Date.now() } = {}) {
  let c;
  try { c = JSON.parse(Buffer.from(String(idToken).split('.')[1], 'base64url').toString('utf8')); } catch { throw new Error('bad_token'); }
  if (!c || !provider.issuers.includes(c.iss)) throw new Error('bad_issuer');
  const aud = Array.isArray(c.aud) ? c.aud : [c.aud];
  if (!aud.includes(provider.clientId) || (aud.length > 1 && c.azp !== provider.clientId)) throw new Error('bad_audience');
  if (!(Number(c.exp) * 1000 > now - 60_000)) throw new Error('expired');
  if (provider.nonce && (!nonce || c.nonce !== nonce)) throw new Error('bad_nonce');
  if (!c.sub) throw new Error('no_subject');
  const email = provider.email(c);
  if (!email) throw new Error('email_unverified');
  return { subject: String(c.sub), email: String(email).trim().toLowerCase(), name: typeof c.name === 'string' ? c.name.trim() : '' };
}
