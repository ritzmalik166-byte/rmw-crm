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

export const passkeySetUp = async () => post('register', { response: await startRegistration({ optionsJSON: await post('register-options') }) });
export const passkeySignIn = async () => post('login', { response: await startAuthentication({ optionsJSON: await post('login-options') }) });
export const passkeyApproval = async () => startAuthentication({ optionsJSON: await post('approve-options') });
