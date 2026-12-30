process.env.GOOGLE_LOGIN_CLIENT_ID = 'g-client';
process.env.GOOGLE_LOGIN_CLIENT_SECRET = 'g-secret';
process.env.MICROSOFT_LOGIN_CLIENT_ID = 'ms-client';
process.env.MICROSOFT_LOGIN_CLIENT_SECRET = 'ms-secret';
process.env.MICROSOFT_LOGIN_TENANT_ID = '11111111-2222-3333-4444-555555555555';
process.env.LINKEDIN_LOGIN_CLIENT_ID = '';
process.env.LINKEDIN_LOGIN_CLIENT_SECRET = '';
import test from 'node:test';
import assert from 'node:assert/strict';

const { getProvider, enabledProviders, readIdToken } = await import('../src/services/auth/ssoProviders.js');
const token = (c) => `x.${Buffer.from(JSON.stringify(c)).toString('base64url')}.y`;
const exp = Math.floor(Date.now() / 1000) + 600;
const g = { iss: 'https://accounts.google.com', aud: 'g-client', exp, nonce: 'n', sub: '1', email: 'A@B.com', email_verified: true };
const google = getProvider('google');
const ms = getProvider('microsoft');
const read = (p, c) => readIdToken(p, token(c), { nonce: 'n' });

test('only configured providers are offered', () => {
  assert.deepEqual(enabledProviders(), ['google', 'microsoft']);
  assert.equal(getProvider('linkedin'), null);
  assert.equal(getProvider('constructor'), null);
});
test('valid Google token gives a normalised email', () => assert.deepEqual(read(google, g), { subject: '1', email: 'a@b.com', name: '' }));
test('rejects tokens that are not for this sign-in', () => {
  assert.throws(() => read(google, { ...g, aud: 'other' }), /bad_audience/);
  assert.throws(() => read(google, { ...g, iss: 'https://evil.example' }), /bad_issuer/);
  assert.throws(() => read(google, { ...g, nonce: 'z' }), /bad_nonce/);
  assert.throws(() => read(google, { ...g, exp: exp - 7200 }), /expired/);
  assert.throws(() => readIdToken(google, 'junk', { nonce: 'n' }), /bad_token/);
});
test('rejects an unverified Google email', () => assert.throws(() => read(google, { ...g, email_verified: false }), /email_unverified/));
test('Microsoft accepts only our own tenant', () => {
  const tid = process.env.MICROSOFT_LOGIN_TENANT_ID;
  const c = { iss: `https://login.microsoftonline.com/${tid}/v2.0`, aud: 'ms-client', exp, nonce: 'n', sub: '9', tid, preferred_username: 'x@rmw.com' };
  assert.equal(read(ms, c).email, 'x@rmw.com');
  assert.throws(() => read(ms, { ...c, tid: 'other' }), /email_unverified/);
});
