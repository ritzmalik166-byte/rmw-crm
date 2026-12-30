import { env } from '../../config/env.js';

const base = () => ({
  httpOnly: true,
  secure: env.COOKIE_SECURE,
  sameSite: 'lax',
  path: '/',
  ...(env.COOKIE_DOMAIN ? { domain: env.COOKIE_DOMAIN } : {}),
});

const SSO = 'crm_sso';
const QR = 'crm_qr';
const SIGNUP = 'crm_signup';
const PASSKEY = 'crm_passkey';

export const cookies = {
  SSO,
  QR,
  SIGNUP,
  PASSKEY,
  setPasskey: (res, v, maxAge) => res.cookie(PASSKEY, v, { ...base(), maxAge }),
  clearPasskey: (res) => res.clearCookie(PASSKEY, base()),
  setSignup: (res, v, maxAge) => res.cookie(SIGNUP, v, { ...base(), maxAge }),
  clearSignup: (res) => res.clearCookie(SIGNUP, base()),
  setSso: (res, v) => res.cookie(SSO, v, { ...base(), maxAge: 10 * 60 * 1000 }),
  clearSso: (res) => res.clearCookie(SSO, base()),
  setQr: (res, v, maxAge) => res.cookie(QR, v, { ...base(), maxAge }),
  clearQr: (res) => res.clearCookie(QR, base()),
  setSession: (res, token, maxAgeMs) => res.cookie(env.SESSION_COOKIE_NAME, token, { ...base(), maxAge: maxAgeMs }),
  clearSession: (res) => res.clearCookie(env.SESSION_COOKIE_NAME, base()),
  setDevice: (res, token) => res.cookie(env.DEVICE_COOKIE_NAME, token, { ...base(), maxAge: 400 * 24 * 3600 * 1000 }),
  setChallenge: (res, token) => res.cookie(env.CHALLENGE_COOKIE_NAME, token, { ...base(), maxAge: 15 * 60 * 1000 }),
  clearChallenge: (res) => res.clearCookie(env.CHALLENGE_COOKIE_NAME, base()),
  read: (req, name) => req.cookies?.[name] || null,
};
