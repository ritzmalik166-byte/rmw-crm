import { encrypt, decrypt } from '../../utils/crypto.js';
import { AppError } from '../../utils/errors.js';
import { userRepo } from '../../repositories/userRepo.js';
import { cookies } from './cookies.js';
import { authService } from './authService.js';

const TTL_MS = 30 * 60_000;
const LABEL = { GOOGLE: 'Google', MICROSOFT: 'Microsoft', LINKEDIN: 'LinkedIn', APPLE: 'Apple', GITHUB: 'GitHub', FACEBOOK: 'Facebook', YAHOO: 'Yahoo', TWITTER: 'X' };

/** The verified identity waiting in this browser's encrypted, httpOnly cookie, or null. */
export function readSignup(raw, now = Date.now()) {
  try {
    const s = JSON.parse(decrypt(raw));
    return s.kind === 'signup' && s.exp > now && LABEL[s.provider] && s.subject && s.email ? s : null;
  } catch { return null; }
}
export const sealSignup = ({ provider, subject, email, name }, now = Date.now()) =>
  encrypt(JSON.stringify({ kind: 'signup', provider, subject, email, name: String(name || '').slice(0, 150), exp: now + TTL_MS }));

/**
 * Someone proved who they are with Google etc. but has no CRM account: they fill in a short form and a Super Admin
 * approves it, like any other account request. Nothing is saved until the form is sent.
 */
export const socialSignup = {
  /** Remembers the identity for the form. False if a CRM account already uses this email (tied to another provider account). */
  async begin(res, identity) {
    if (await userRepo.findAuthByEmail(identity.email)) return false;
    cookies.setSignup(res, sealSignup(identity), TTL_MS);
    return true;
  },

  pending(req) {
    const s = readSignup(cookies.read(req, cookies.SIGNUP));
    return s && { name: s.name, email: s.email, provider: LABEL[s.provider] };
  },

  async complete(req, res, { fullName, mobile, avatar }) {
    const s = readSignup(cookies.read(req, cookies.SIGNUP));
    if (!s) throw new AppError('This sign-up has expired. Go back and choose your sign-in option again.', { status: 410, errorCode: 'SIGNUP_EXPIRED' });
    // The email comes from the provider, never from the form.
    const r = await authService.registerRequest(req, { fullName, mobile, avatar, email: s.email, notes: `Signed up with ${LABEL[s.provider]}`, identity: { provider: s.provider, subject: s.subject } });
    cookies.clearSignup(res);
    return r;
  },
};
