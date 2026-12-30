import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
const { sealSignup, readSignup, socialSignup } = await import('../src/services/auth/socialSignup.js');
const { authService } = await import('../src/services/auth/authService.js');
const { userRepo } = await import('../src/repositories/userRepo.js');
const { encrypt } = await import('../src/utils/crypto.js');
const who = { provider: 'GOOGLE', subject: 'g-1', email: 'new@b.com', name: 'New Person' };
const fakeRes = () => ({ set: {}, cleared: [], cookie(n, v) { this.set[n] = v; }, clearCookie(n) { this.cleared.push(n); } });

test('the pending identity survives the round trip, and expires', () => {
  const raw = sealSignup(who);
  assert.equal(readSignup(raw).email, 'new@b.com');
  assert.equal(readSignup(raw, Date.now() + 31 * 60_000), null);
});
test('rejects missing, altered and unrelated cookies', () => {
  assert.equal(readSignup(null), null);
  assert.equal(readSignup('junk'), null);
  const raw = sealSignup(who);
  assert.equal(readSignup(`${raw.slice(0, -6)}AAAAA=`), null);
  assert.equal(readSignup(encrypt(JSON.stringify({ ...who, exp: Date.now() + 1e6 }))), null);
});
test('sign-up starts only when no CRM account uses the email', async () => {
  const m = mock.method(userRepo, 'findAuthByEmail', async () => ({ id: 1 }));
  const res = fakeRes();
  assert.equal(await socialSignup.begin(res, who), false);
  assert.deepEqual(res.set, {});
  m.mock.mockImplementation(async () => null);
  assert.equal(await socialSignup.begin(res, who), true);
  assert.ok(res.set.crm_signup);
});
test('the request uses the verified email, not one sent by the browser', async () => {
  const m = mock.method(authService, 'registerRequest', async () => ({ requestId: 7 }));
  const res = fakeRes();
  const req = { cookies: { crm_signup: sealSignup(who) } };
  assert.deepEqual(socialSignup.pending(req), { name: 'New Person', email: 'new@b.com', provider: 'Google' });
  await socialSignup.complete(req, res, { fullName: 'N P', mobile: '+919800000000', avatar: 'x', email: 'owner@b.com' });
  const sent = m.mock.calls[0].arguments[1];
  assert.equal(sent.email, 'new@b.com');
  assert.deepEqual(sent.identity, { provider: 'GOOGLE', subject: 'g-1' });
  assert.deepEqual(res.cleared, ['crm_signup']);
  await assert.rejects(socialSignup.complete({ cookies: {} }, res, {}), /expired/);
});
