import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { verifyFirebaseToken } from '../src/services/auth/firebaseToken.js';

const { publicKey, privateKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const other = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const sign = (claims, { head = { alg: 'RS256', kid: 'k1' }, key = privateKey } = {}) => {
  const body = `${b64(head)}.${b64(claims)}`;
  return `${body}.${crypto.sign('RSA-SHA256', Buffer.from(body), key).toString('base64url')}`;
};
const t = Math.floor(Date.now() / 1000);
const ok = {
  iss: 'https://securetoken.google.com/demo', aud: 'demo', sub: 'fb-uid', iat: t, auth_time: t, exp: t + 3600,
  name: ' Test User ', email: 'A@B.com', email_verified: true, firebase: { sign_in_provider: 'google.com', identities: { 'google.com': ['g-1'], email: ['A@B.com'] } },
};
const opts = { projectId: 'demo', allowed: ['google', 'microsoft'], getKey: async (kid) => (kid === 'k1' ? publicKey : undefined) };
const fails = (token, re, o = opts) => assert.rejects(verifyFirebaseToken(token, o), re);

test('valid token gives the provider account and a normalised email', async () => {
  assert.deepEqual(await verifyFirebaseToken(sign(ok), opts), { code: 'GOOGLE', subject: 'g-1', email: 'a@b.com', name: 'Test User' });
});
test('rejects forged, unsigned and altered tokens', async () => {
  await fails(sign(ok, { key: other.privateKey }), /bad_signature/);
  await fails(sign(ok, { head: { alg: 'RS256', kid: 'nope' } }), /bad_signature/);
  await fails(sign(ok, { head: { alg: 'none', kid: 'k1' } }), /bad_token/);
  const [h, , s] = sign(ok).split('.');
  await fails(`${h}.${b64({ ...ok, email: 'owner@b.com' })}.${s}`, /bad_signature/);
  await fails('junk', /bad_token/);
});
test('rejects another project, and old tokens', async () => {
  await fails(sign({ ...ok, aud: 'other' }), /bad_project/);
  await fails(sign({ ...ok, iss: 'https://securetoken.google.com/other' }), /bad_project/);
  await fails(sign(ok), /bad_project/, { ...opts, projectId: undefined });
  await fails(sign({ ...ok, exp: t - 3600 }), /expired/);
  await fails(sign({ ...ok, auth_time: t - 3600 }), /expired/);
  await fails(sign({ ...ok, auth_time: undefined }), /expired/);
});
test('rejects providers that are not switched on', async () => {
  const as = (p) => sign({ ...ok, firebase: { sign_in_provider: p, identities: { [p]: ['x'] } } });
  await fails(as('github.com'), /provider_not_allowed/);
  await fails(as('password'), /provider_not_allowed/);
  await fails(as('anonymous'), /provider_not_allowed/);
});
test('rejects an unverified email', () => fails(sign({ ...ok, email_verified: false }), /email_unverified/));
