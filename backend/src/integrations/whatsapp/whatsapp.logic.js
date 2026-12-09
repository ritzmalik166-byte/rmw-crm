/**
 * Pure helpers for WhatsApp messages through AiSensy (no DB, no network) so they can be unit-tested.
 * Sending hours are in IST, using the same helpers as the AI calling agent.
 */
import { inCallingWindow, nextWindowStart, toIndianMobileE164 } from '../aicall/aiCall.logic.js';

export { toIndianMobileE164 };

/** Values a template parameter can use, e.g. "{first_name}" or "{project} in {city}". */
export const PARAM_FIELDS = Object.freeze({
  first_name: 'Lead first name',
  name: 'Lead full name',
  brand: 'Business name (MyPropertyFact, Ritz Media World…)',
  project: 'Project or service the lead asked about',
  city: 'Lead location',
  advisor_name: 'Assigned salesperson name',
  advisor_phone: 'Assigned salesperson mobile',
});

/** Used when a lead field is empty, so AiSensy never gets a blank parameter. */
const FALLBACK = Object.freeze({
  first_name: 'there', name: 'there', brand: 'our team', project: 'your enquiry', city: 'your city',
  advisor_name: 'our advisor', advisor_phone: '',
});

/** Lead status codes (plus NEW_LEAD) that can trigger an automatic message. */
export const TRIGGER_NEW_LEAD = 'NEW_LEAD';

/**
 * Lead sources that only get WhatsApp when "Meta and client leads" is switched on: Meta Lead Ads, client landing
 * pages and client Meta forms. Website and app enquiries (WEBSITE), hand-added leads and the rest always can.
 */
export const META_CLIENT_SOURCES = Object.freeze(['META', 'META_FORM', 'LANDING_PAGE']);

/** True when a lead from this source may get WhatsApp under this config. */
export const sourceAllowed = (cfg, sourceType) => cfg.includeMetaClient || !META_CLIENT_SOURCES.includes(String(sourceType || '').toUpperCase());

export const DEFAULT_CONFIG = Object.freeze({
  systemOn: false, // master switch: when false nothing is sent (automatic or manual)
  includeMetaClient: false, // also message Meta Lead Ads and client (landing page / client Meta form) leads
  windowStart: '09:00', // IST: automatic messages outside these hours wait for the next morning
  windowEnd: '21:00',
  repeatHours: 24, // never send the same template to the same number twice within this many hours (automatic sends)
  campaigns: [], // [{ key, label, campaignName, params: ['{first_name}', …], mediaUrl, mediaFilename }]
  rules: [], // [{ trigger: 'NEW_LEAD' | status code, website: code | '*', campaignKey, delayMinutes }]
});

const HHMM = /^([01]\d|2[0-3]):([0-5]\d)$/;
const KEY = /^[a-z0-9_-]{1,40}$/;
const CODE = /^[A-Z0-9_]{1,40}$/;

function clampInt(v, lo, hi, d) {
  const n = Number.parseInt(v, 10);
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
}

/** A key from a label: "Site visit reminder" -> "site_visit_reminder". */
export const keyFrom = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40);

function cleanCampaign(c) {
  if (!c || typeof c !== 'object') return null;
  const campaignName = String(c.campaignName || '').trim().slice(0, 190);
  if (!campaignName || campaignName.includes('/')) return null; // AiSensy rejects names containing "/"
  const key = KEY.test(String(c.key || '')) ? String(c.key) : keyFrom(c.label || campaignName);
  if (!key) return null;
  const mediaUrl = /^https:\/\/\S+$/i.test(String(c.mediaUrl || '').trim()) ? String(c.mediaUrl).trim().slice(0, 1000) : '';
  return {
    key,
    label: String(c.label || campaignName).trim().slice(0, 100),
    campaignName,
    params: (Array.isArray(c.params) ? c.params : []).map((p) => String(p ?? '').slice(0, 300)).slice(0, 20),
    mediaUrl,
    mediaFilename: mediaUrl ? String(c.mediaFilename || '').trim().slice(0, 190) || 'file' : '',
  };
}

function cleanRule(r, keys) {
  if (!r || typeof r !== 'object') return null;
  const trigger = String(r.trigger || '').toUpperCase();
  const website = r.website === '*' ? '*' : String(r.website || '').toUpperCase();
  if (!CODE.test(trigger) || !(website === '*' || CODE.test(website)) || !keys.has(r.campaignKey)) return null;
  return { trigger, website, campaignKey: r.campaignKey, delayMinutes: clampInt(r.delayMinutes, 0, 1440, 0) };
}

/** Merge a stored config over the defaults, dropping anything malformed (unknown campaigns, bad times, duplicates). */
export function resolveConfig(stored) {
  const s = stored && typeof stored === 'object' ? stored : {};
  const c = { ...DEFAULT_CONFIG, ...s };
  c.systemOn = Boolean(c.systemOn);
  c.includeMetaClient = Boolean(c.includeMetaClient);
  if (!HHMM.test(c.windowStart)) c.windowStart = DEFAULT_CONFIG.windowStart;
  if (!HHMM.test(c.windowEnd)) c.windowEnd = DEFAULT_CONFIG.windowEnd;
  c.repeatHours = clampInt(c.repeatHours, 0, 720, DEFAULT_CONFIG.repeatHours);
  const seen = new Set();
  c.campaigns = (Array.isArray(s.campaigns) ? s.campaigns : []).map(cleanCampaign).filter((x) => x && !seen.has(x.key) && seen.add(x.key)).slice(0, 50);
  const rules = new Set();
  c.rules = (Array.isArray(s.rules) ? s.rules : []).map((r) => cleanRule(r, seen))
    .filter((r) => r && !rules.has(`${r.trigger}|${r.website}|${r.campaignKey}`) && rules.add(`${r.trigger}|${r.website}|${r.campaignKey}`)).slice(0, 100);
  return c;
}

/** The automatic messages for an event on a lead of one website: website-specific rules and "all websites" rules. */
export function rulesFor(cfg, trigger, websiteCode) {
  return cfg.rules
    .filter((r) => r.trigger === trigger && (r.website === '*' || r.website === websiteCode))
    .map((r) => ({ ...r, campaign: cfg.campaigns.find((c) => c.key === r.campaignKey) }))
    .filter((r) => r.campaign);
}

/** Values for the template placeholders, from the lead and the assigned salesperson. */
export function leadVars(lead, advisor) {
  const name = String(lead?.name || '').trim();
  return {
    first_name: name.split(/\s+/)[0] || '',
    name,
    brand: lead?.website_name || lead?.website_code || '',
    project: String(lead?.interest || lead?.form_type || '').trim(),
    city: String(lead?.location || '').trim(),
    advisor_name: String(advisor?.full_name || '').trim(),
    advisor_phone: advisor?.mobile ? String(advisor.mobile).trim() : '',
  };
}

/** Fill "{field}" placeholders. Empty fields use a friendly fallback; text outside placeholders is kept as is. */
export function fillParam(tpl, vars) {
  const out = String(tpl ?? '').replace(/\{(\w+)\}/g, (m, k) => {
    if (!(k in PARAM_FIELDS)) return m;
    return String(vars?.[k] ?? '').trim() || FALLBACK[k] || '';
  }).replace(/\s+/g, ' ').trim();
  return out.slice(0, 1000) || '-'; // AiSensy needs every parameter to be a non-empty string
}

export const buildParams = (campaign, vars) => campaign.params.map((p) => fillParam(p, vars));

/** When an automatic message should go: now + delay, moved to the next morning if that is outside sending hours. */
export function plannedSendTime(from, cfg, delayMinutes = 0) {
  const at = new Date(from.getTime() + delayMinutes * 60_000);
  return inCallingWindow(at, cfg.windowStart, cfg.windowEnd) ? at : nextWindowStart(at, cfg.windowStart);
}

export const inSendingWindow = (date, cfg) => inCallingWindow(date, cfg.windowStart, cfg.windowEnd);
export { nextWindowStart };

/**
 * Turn an AiSensy error response into what the CRM should do.
 *   optOut: the customer opted out in AiSensy (mark the lead, never send again)
 *   retry:  temporary (server error / network); try again later
 * Errors from AiSensy's API reference: 401 bad key, 400 invalid number / template / params, 402 no credits,
 * 403 marketing disabled, 406 campaign missing or not live, 500 "safe to retry with backoff".
 */
export function classifyError(status, body) {
  const msg = String(body?.errorMessage || body?.message || body?.error || '').trim();
  const lower = msg.toLowerCase();
  const code = status ? `HTTP_${status}` : 'NETWORK';
  if (/opted[- ]?out/.test(lower)) return { code: 'OPTED_OUT', message: 'The customer opted out of WhatsApp messages', optOut: true, retry: false };
  if (!status || status >= 500 || status === 429) return { code, message: msg || 'AiSensy did not respond', optOut: false, retry: true };
  if (status === 401) return { code, message: 'AiSensy rejected the API key (check AISENSY_API_KEY)', optOut: false, retry: false };
  if (status === 402) return { code, message: msg || 'Not enough WhatsApp credits in AiSensy', optOut: false, retry: false };
  if (/campaign is not live/.test(lower)) return { code, message: 'The AiSensy campaign is paused or stopped. Set it Live in AiSensy.', optOut: false, retry: false };
  if (/campaign doesn'?t exist/.test(lower)) return { code, message: 'This campaign name does not exist in AiSensy', optOut: false, retry: false };
  if (/template params/.test(lower)) return { code, message: 'The number of template values does not match the AiSensy template', optOut: false, retry: false };
  return { code, message: msg || `AiSensy error ${status}`, optOut: false, retry: false };
}

/** Wait before retrying a temporary failure: 5, 15, then 45 minutes. null when no attempts are left. */
export function retryDelayMinutes(attempts, max = 3) {
  if (attempts >= max) return null;
  return 5 * 3 ** (attempts - 1);
}
