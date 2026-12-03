import test from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_HOST ||= 'x'; process.env.DB_NAME ||= 'x'; process.env.DB_USER ||= 'x'; process.env.DB_PASSWORD ||= 'x';
process.env.APP_ENCRYPTION_KEY ||= 'x'.repeat(32);

const { bearerToken } = await import('../src/middleware/auth.js');
const { originCheck } = await import('../src/middleware/security.js');

const req = (headers, method = 'POST') => ({
  method, headers, get: (name) => headers[name.toLowerCase()],
});

test('bearerToken reads a well-formed token only', () => {
  const token = 'a'.repeat(64);
  assert.equal(bearerToken(req({ authorization: `Bearer ${token}` })), token);
  assert.equal(bearerToken(req({ authorization: 'Bearer short' })), null);
  assert.equal(bearerToken(req({ authorization: `Basic ${token}` })), null);
  assert.equal(bearerToken(req({})), null);
});

test('originCheck lets cookie-less bearer requests through', () => {
  let err = 'unset';
  originCheck(req({ authorization: `Bearer ${'a'.repeat(64)}` }), {}, (e) => { err = e; });
  assert.equal(err, undefined);
});

test('originCheck still blocks bearer requests that also carry cookies', () => {
  let err;
  originCheck(req({ authorization: `Bearer ${'a'.repeat(64)}`, cookie: 'crm_sid=1' }), {}, (e) => { err = e; });
  assert.ok(err, 'expected CSRF rejection');
});

test('originCheck still blocks cookie requests from unknown origins', () => {
  let err;
  originCheck(req({ origin: 'https://evil.example', cookie: 'crm_sid=1' }), {}, (e) => { err = e; });
  assert.ok(err, 'expected CSRF rejection');
});
