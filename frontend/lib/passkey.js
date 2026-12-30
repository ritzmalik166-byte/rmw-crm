import { startAuthentication, startRegistration } from '@simplewebauthn/browser';
import { api, apiMessage } from '@/lib/api';

/** True when this device has a built-in face, fingerprint or PIN check that the browser can use. */
export async function passkeySupported() {
  try { return Boolean(await window.PublicKeyCredential?.isUserVerifyingPlatformAuthenticatorAvailable?.()); } catch { return false; }
}

/** What this device calls it. */
export function passkeyName() {
  const ua = typeof navigator === 'undefined' ? '' : navigator.userAgent;
  if (/iPhone|iPad/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return 'Face ID or Touch ID';
  if (/Android/.test(ua)) return 'Face or fingerprint';
  if (/Macintosh/.test(ua)) return 'Touch ID';
  if (/Windows/.test(ua)) return 'Windows Hello';
  return 'Face or fingerprint';
}

export function passkeyMessage(err) {
  const name = err?.name;
  if (name === 'NotAllowedError' || name === 'AbortError') return 'Cancelled, or it isn’t set up on this device yet.';
  if (name === 'InvalidStateError') return 'This device is already set up. You can use it the next time you sign in.';
  if (name === 'SecurityError') return 'This web address can’t use face or fingerprint sign-in.';
  return apiMessage(err);
}

const post = (path, body = {}) => api(`/auth/passkey/${path}`, { method: 'POST', body });

/**
 * Whether this browser is set up, so the sign-in page can ask for the face / fingerprint by itself: a passkey id, 'yes'
 * (set up, id not known here), 'no', or null (never checked). Only a hint: the server decides who gets in.
 */
const HINT_KEY = 'crm:passkey';
export const passkeyHint = () => { try { return localStorage.getItem(HINT_KEY); } catch { return null; } };
export const setPasskeyHint = (v) => { try { localStorage.setItem(HINT_KEY, v); } catch { /* storage blocked */ } };

export async function passkeySetUp() {
  const response = await startRegistration({ optionsJSON: await post('register-options') });
  await post('register', { response });
  setPasskeyHint(response.id);
}

/** `auto`: started by the page, not a tap. Names this browser's own passkey, so the device skips its "choose a passkey" step. */
export async function passkeySignIn({ auto = false } = {}) {
  const optionsJSON = await post('login-options');
  const id = passkeyHint();
  if (auto && id && id !== 'yes') optionsJSON.allowCredentials = [{ id, type: 'public-key', transports: ['internal'] }];
  const response = await startAuthentication({ optionsJSON });
  try {
    const r = await post('login', { response });
    setPasskeyHint(response.id);
    return r;
  } catch (e) {
    if (e.errorCode === 'PASSKEY_UNKNOWN') setPasskeyHint('no'); // removed, or the password was reset
    throw e;
  }
}
export const passkeyApproval = async () => startAuthentication({ optionsJSON: await post('approve-options') });
