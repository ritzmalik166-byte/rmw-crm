import { test } from 'node:test';
import assert from 'node:assert/strict';

process.env.DB_HOST ||= 'x'; process.env.DB_NAME ||= 'x'; process.env.DB_USER ||= 'x'; process.env.DB_PASSWORD ||= 'x';
process.env.APP_ENCRYPTION_KEY ||= 'test-encryption-key-at-least-32-characters';
process.env.OTP_SECRET ||= 'test-otp-secret-at-least-32-characters-long';
process.env.AISENSY_API_KEY = 'test-aisensy-key';

const {
  resolveConfig, rulesFor, sourceAllowed, leadVars, fillParam, buildParams, plannedSendTime, classifyError, retryDelayMinutes, keyFrom,
} = await import('../src/integrations/whatsapp/whatsapp.logic.js');
const { sendTemplate, AiSensyError } = await import('../src/integrations/whatsapp/aisensy.js');

// 2026-11-24 10:00 IST = 04:30 UTC
const ist = (h, m = 0, day = 24) => new Date(Date.UTC(2026, 10, day, h, m) - 330 * 60_000);

const welcome = { key: 'welcome', label: 'Welcome', campaignName: 'welcome_lead', params: ['{first_name}', '{project}'] };
const visit = { key: 'site_visit', label: 'Site visit', campaignName: 'site_visit_confirm', params: ['{first_name}', '{advisor_name}', '{advisor_phone}'] };

test('config: defaults are off and empty', () => {
  const c = resolveConfig(null);
  assert.equal(c.systemOn, false);
  assert.deepEqual(c.campaigns, []);
  assert.deepEqual(c.rules, []);
  assert.equal(c.windowStart, '09:00');
});

test('config: drops bad campaigns, duplicate keys and rules pointing at unknown templates', () => {
  const c = resolveConfig({
    windowStart: '9am',
    campaigns: [welcome, { ...welcome }, { label: 'Bad', campaignName: 'a/b', params: [] }, { label: 'No name', campaignName: '' }, visit],
    rules: [
      { trigger: 'NEW_LEAD', website: 'MPF', campaignKey: 'welcome', delayMinutes: 0 },
      { trigger: 'new_lead', website: 'MPF', campaignKey: 'welcome', delayMinutes: 5 }, // same rule again
      { trigger: 'SITE_VISIT', website: '*', campaignKey: 'site_visit', delayMinutes: 99999 },
      { trigger: 'SITE_VISIT', website: 'MPF', campaignKey: 'missing' },
    ],
  });
  assert.equal(c.windowStart, '09:00');
  assert.deepEqual(c.campaigns.map((x) => x.key), ['welcome', 'site_visit']);
  assert.equal(c.rules.length, 2);
  assert.equal(c.rules[1].delayMinutes, 1440);
});

test('config: a template without a key gets one from its label; media must be https', () => {
  const c = resolveConfig({ campaigns: [{ label: 'Price list PDF', campaignName: 'price_list', params: [], mediaUrl: 'http://x.com/a.pdf' }] });
  assert.equal(c.campaigns[0].key, 'price_list_pdf');
  assert.equal(c.campaigns[0].mediaUrl, '');
  assert.equal(keyFrom('  Site Visit — Reminder! '), 'site_visit_reminder');
});

test('lead source: only website and app leads unless Meta and client leads are switched on', () => {
  const off = resolveConfig({});
  assert.equal(off.includeMetaClient, false);
  for (const s of ['WEBSITE', 'MANUAL', null]) assert.equal(sourceAllowed(off, s), true, s);
  for (const s of ['META', 'META_FORM', 'LANDING_PAGE']) assert.equal(sourceAllowed(off, s), false, s);
  const on = resolveConfig({ includeMetaClient: true });
  for (const s of ['META', 'META_FORM', 'LANDING_PAGE', 'WEBSITE']) assert.equal(sourceAllowed(on, s), true, s);
});

test('rules: website-specific and all-website rules both apply', () => {
  const c = resolveConfig({
    campaigns: [welcome, visit],
    rules: [
      { trigger: 'NEW_LEAD', website: 'MPF', campaignKey: 'welcome' },
      { trigger: 'SITE_VISIT', website: '*', campaignKey: 'site_visit' },
    ],
  });
  assert.deepEqual(rulesFor(c, 'NEW_LEAD', 'MPF').map((r) => r.campaign.campaignName), ['welcome_lead']);
  assert.deepEqual(rulesFor(c, 'NEW_LEAD', 'RMW'), []);
  assert.equal(rulesFor(c, 'SITE_VISIT', 'CT').length, 1);
});

test('params: placeholders are filled from the lead and advisor, with fallbacks for empty fields', () => {
  const vars = leadVars(
    { name: '  Rahul  Sharma ', interest: 'Ace Hanei', location: '', website_name: 'MyPropertyFact' },
    { full_name: 'Priya Verma', mobile: '9876543210' },
  );
  assert.deepEqual(buildParams(visit, vars), ['Rahul', 'Priya Verma', '9876543210']);
  assert.equal(fillParam('{project} in {city}', vars), 'Ace Hanei in your city');
  assert.equal(fillParam('{first_name}', leadVars({}, null)), 'there');
  assert.equal(fillParam('{advisor_phone}', leadVars({}, null)), '-'); // never an empty parameter
  assert.equal(fillParam('Fixed text {unknown}', vars), 'Fixed text {unknown}');
});

test('send time: automatic messages wait for sending hours', () => {
  const c = resolveConfig({});
  assert.equal(plannedSendTime(ist(10), c).getTime(), ist(10).getTime());
  assert.equal(plannedSendTime(ist(10), c, 30).getTime(), ist(10, 30).getTime());
  assert.equal(plannedSendTime(ist(22), c).getTime(), ist(9, 0, 25).getTime());
});

test('errors: opt-out, retryable and account problems are told apart', () => {
  assert.equal(classifyError(400, { message: 'This Contact is Opted-out' }).optOut, true);
  assert.equal(classifyError(500, { message: 'Some error ocurred' }).retry, true);
  assert.equal(classifyError(0, {}).retry, true);
  const notLive = classifyError(406, { message: 'Campaign is Not Live' });
  assert.equal(notLive.retry, false);
  assert.match(notLive.message, /Live/);
  assert.match(classifyError(401, { name: 'PlatformError', message: 'Unauthorized' }).message, /API key/);
  assert.equal(retryDelayMinutes(1), 5);
  assert.equal(retryDelayMinutes(2), 15);
  assert.equal(retryDelayMinutes(3), null);
});

test('AiSensy client: posts the documented body and returns the message id', async () => {
  let sent;
  const fetchImpl = async (url, opts) => {
    sent = { url, body: JSON.parse(opts.body) };
    return { ok: true, status: 200, json: async () => ({ success: 'true', submitted_message_id: 'abc-123' }) };
  };
  const r = await sendTemplate({ campaignName: 'welcome_lead', destination: '+919876543210', userName: 'Rahul', templateParams: ['Rahul'], source: 'RMW CRM · MPF' }, { fetchImpl });
  assert.equal(r.messageId, 'abc-123');
  assert.equal(sent.url, 'https://backend.aisensy.com/campaign/t1/api/v2');
  assert.deepEqual(sent.body, { apiKey: 'test-aisensy-key', campaignName: 'welcome_lead', destination: '+919876543210', userName: 'Rahul', templateParams: ['Rahul'], source: 'RMW CRM · MPF' });
});

test('AiSensy client: errors become AiSensyError without leaking the key', async () => {
  const fetchImpl = async () => ({ ok: false, status: 400, json: async () => ({ errorMessage: 'This Contact is Opted-out', aisTraceId: 't1' }) });
  await assert.rejects(
    sendTemplate({ campaignName: 'x', destination: '+919876543210', userName: 'A', templateParams: [] }, { fetchImpl }),
    (err) => err instanceof AiSensyError && err.optOut && err.traceId === 't1' && !err.message.includes('test-aisensy-key'),
  );
  const down = async () => { throw new TypeError('fetch failed'); };
  await assert.rejects(sendTemplate({ campaignName: 'x', destination: '+91', userName: 'A', templateParams: [] }, { fetchImpl: down }), (err) => err.retry === true);
});

test('AI call trigger: only the final unanswered attempt fires NOT_REACHED', async () => {
  const { aiCallTrigger, isAiCallTrigger } = await import('../src/integrations/whatsapp/whatsapp.logic.js');
  assert.equal(aiCallTrigger({ status: 'NO_ANSWER', finalAttempt: true }), 'AI_CALL_NOT_REACHED');
  assert.equal(aiCallTrigger({ status: 'BUSY', finalAttempt: true }), 'AI_CALL_NOT_REACHED');
  assert.equal(aiCallTrigger({ status: 'NO_ANSWER', finalAttempt: false }), null);
  assert.equal(aiCallTrigger({ status: 'FAILED', finalAttempt: true }), null);
  assert.equal(aiCallTrigger({ status: 'COMPLETED', outcome: 'INTERESTED' }), 'AI_CALL_INTERESTED');
  assert.equal(aiCallTrigger({ status: 'COMPLETED', outcome: 'CALLBACK' }), 'AI_CALL_CALLBACK');
  assert.equal(aiCallTrigger({ status: 'COMPLETED', outcome: 'NOT_INTERESTED' }), 'AI_CALL_NOT_INTERESTED');
  assert.equal(aiCallTrigger({ status: 'COMPLETED', outcome: 'DO_NOT_CALL' }), null);
  assert.equal(aiCallTrigger({ status: 'COMPLETED', outcome: 'WRONG_NUMBER' }), null);
  assert.equal(isAiCallTrigger('AI_CALL_NOT_REACHED'), true);
  assert.equal(isAiCallTrigger('NEW_LEAD'), false);
});

test('AI call trigger: rules with an AI call trigger are kept and matched', () => {
  const c = resolveConfig({ campaigns: [welcome], rules: [{ trigger: 'AI_CALL_NOT_REACHED', website: '*', campaignKey: 'welcome', delayMinutes: 5 }] });
  assert.equal(c.rules.length, 1);
  assert.equal(rulesFor(c, 'AI_CALL_NOT_REACHED', 'MPF').length, 1);
  assert.equal(rulesFor(c, 'NEW_LEAD', 'MPF').length, 0);
});

test('page link: MPF project page, else form page, else website home; tracking removed', async () => {
  const { pageLink, publicUrl } = await import('../src/integrations/whatsapp/whatsapp.logic.js');
  assert.equal(pageLink({ extra: { projectLink: 'https://mypropertyfact.in/k-k-avenue?utm_source=x' }, website_domain: 'mypropertyfact.in' }), 'https://mypropertyfact.in/k-k-avenue');
  assert.equal(pageLink({ extra: JSON.stringify({}), landing_page: 'ritzmediaworld.com/seo?gclid=1', website_domain: 'ritzmediaworld.com' }), 'https://ritzmediaworld.com/seo');
  assert.equal(pageLink({ extra: null, landing_page: null, website_domain: 'contenaissance.com' }), 'https://contenaissance.com');
  assert.equal(publicUrl('javascript:alert(1)'), '');
  assert.equal(publicUrl('localhost'), '');
});

test('project image: og:image read only from the lead website', async () => {
  const { ogImageFrom, sameSite } = await import('../src/integrations/whatsapp/whatsapp.logic.js');
  assert.equal(ogImageFrom('<head><meta property="og:image" content="https://apis.mypropertyfact.in/a.jpg"/></head>'), 'https://apis.mypropertyfact.in/a.jpg');
  assert.equal(ogImageFrom('<meta content="https://x.com/b.jpg" name="twitter:image">'), 'https://x.com/b.jpg');
  assert.equal(ogImageFrom('<meta property="og:image" content="http://insecure/c.jpg">'), '');
  assert.equal(sameSite('https://www.mypropertyfact.in/x', 'mypropertyfact.in'), true);
  assert.equal(sameSite('https://evil.com/mypropertyfact.in', 'mypropertyfact.in'), false);
  assert.equal(sameSite('http://169.254.169.254/latest', 'mypropertyfact.in'), false);
  const { projectImageFor } = await import('../src/integrations/whatsapp/projectImage.js');
  let calls = 0;
  const fake = async (url) => { calls += 1; return new Response('<meta property="og:image" content="https://cdn.mypropertyfact.in/p.jpg">', { headers: { 'content-type': 'text/html' } }); };
  assert.equal(await projectImageFor('https://evil.com/x', 'mypropertyfact.in', { fetchImpl: fake }), '');
  assert.equal(calls, 0);
  assert.equal(await projectImageFor('https://mypropertyfact.in/test-proj', 'mypropertyfact.in', { fetchImpl: fake }), 'https://cdn.mypropertyfact.in/p.jpg');
});

test('config: {project_image} media keeps a fallback; a plain URL drops it', () => {
  const c = resolveConfig({ campaigns: [
    { key: 'img', label: 'Img', campaignName: 'mpf_welcome_image', params: [], mediaUrl: '{project_image}', mediaFallbackUrl: 'https://x.in/logo.jpg' },
    { key: 'pdf', label: 'Pdf', campaignName: 'pdf_t', params: [], mediaUrl: 'https://x.in/b.pdf', mediaFallbackUrl: 'https://x.in/logo.jpg' },
    { key: 'bad', label: 'Bad', campaignName: 'bad_t', params: [], mediaUrl: '{other}' },
  ] });
  assert.equal(c.campaigns[0].mediaUrl, '{project_image}');
  assert.equal(c.campaigns[0].mediaFallbackUrl, 'https://x.in/logo.jpg');
  assert.equal(c.campaigns[1].mediaFallbackUrl, '');
  assert.equal(c.campaigns[2].mediaUrl, '');
});
