/** Social sign-in through Firebase Authentication. Loaded only on the sign-in page, and only when Firebase is set up. */
const PROVIDER_ID = {
  google: 'google.com', microsoft: 'microsoft.com', apple: 'apple.com', github: 'github.com', facebook: 'facebook.com', yahoo: 'yahoo.com', twitter: 'twitter.com',
};

const MESSAGES = {
  'auth/popup-closed-by-user': 'Sign-in was cancelled.',
  'auth/cancelled-popup-request': 'Sign-in was cancelled.',
  'auth/user-cancelled': 'Sign-in was cancelled.',
  'auth/popup-blocked': 'Your browser blocked the sign-in window. Allow pop-ups for this site, then try again.',
  'auth/account-exists-with-different-credential': 'That email has already been used here with another sign-in option. Use that option instead.',
  'auth/network-request-failed': 'Network error. Check your connection and try again.',
  'auth/unauthorized-domain': 'This web address is not allowed yet. Add it under Firebase → Authentication → Settings → Authorized domains.',
  'auth/operation-not-allowed': 'This sign-in option is not switched on in Firebase yet.',
};
export const firebaseMessage = (err) => (err?.code?.startsWith?.('auth/') ? MESSAGES[err.code] || 'We could not sign you in with that account. Please try again.' : err?.message || 'Something went wrong');

let ready;
/** Call early: a popup opened long after the click, while code is still downloading, would be blocked. */
export function loadFirebase({ apiKey, authDomain, projectId }) {
  ready ??= Promise.all([import('firebase/app'), import('firebase/auth')]).then(([app, auth]) => ({
    ...auth,
    // Nothing is kept in the browser: the CRM has its own session.
    instance: auth.initializeAuth(app.initializeApp({ apiKey, authDomain, projectId }), { persistence: auth.inMemoryPersistence, popupRedirectResolver: auth.browserPopupRedirectResolver }),
  })).catch((e) => { ready = undefined; throw e; });
  return ready;
}

/**
 * Opens the provider's window, then passes the signed token to `exchange` (our API).
 * If the provider does not vouch for the email, Firebase emails a confirmation link to it.
 */
export async function firebaseSignIn(cfg, key, exchange) {
  const fb = await loadFirebase(cfg);
  const provider = new fb.OAuthProvider(PROVIDER_ID[key]);
  if (key !== 'twitter') provider.addScope('email');
  if (key === 'google' || key === 'microsoft') provider.setCustomParameters({ prompt: 'select_account' });
  const { user } = await fb.signInWithPopup(fb.instance, provider);
  try {
    return await exchange(await user.getIdToken());
  } catch (err) {
    if (err.errorCode !== 'EMAIL_UNVERIFIED' || !user.email) throw err;
    await fb.sendEmailVerification(user);
    throw new Error(`We sent a confirmation link to ${user.email}. Open it, then sign in this way again.`);
  } finally {
    fb.signOut(fb.instance).catch(() => {});
  }
}
