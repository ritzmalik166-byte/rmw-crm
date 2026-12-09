/**
 * AiSensy API campaign client. One POST per message:
 *   POST https://backend.aisensy.com/campaign/t1/api/v2
 *   { apiKey, campaignName, destination, userName, templateParams[], source?, media? }
 * 200 -> { success: "true", submitted_message_id } means accepted and queued by AiSensy, not yet delivered.
 * The API key is never logged or returned.
 */
import { env } from '../../config/env.js';
import { classifyError } from './whatsapp.logic.js';

export class AiSensyError extends Error {
  constructor(status, body) {
    const c = classifyError(status, body);
    super(c.message);
    this.name = 'AiSensyError';
    this.status = status;
    this.code = c.code;
    this.optOut = c.optOut;
    this.retry = c.retry;
    this.traceId = body?.aisTraceId || null;
  }
}

export const isDryRun = () => env.WHATSAPP_DRY_RUN;
export const isConfigured = () => isDryRun() || Boolean(env.AISENSY_API_KEY);
export const missingConfig = () => (isConfigured() ? [] : ['AISENSY_API_KEY']);
export const providerId = () => (isDryRun() ? 'dry_run' : 'aisensy');

/** Send one approved template. Returns { messageId }; throws AiSensyError. */
export async function sendTemplate({ campaignName, destination, userName, templateParams, source, media }, { fetchImpl = fetch } = {}) {
  if (isDryRun()) return { messageId: `dry-${Date.now().toString(36)}` };
  if (!env.AISENSY_API_KEY) throw new AiSensyError(401, { message: 'AISENSY_API_KEY is not set' });
  const body = {
    apiKey: env.AISENSY_API_KEY,
    campaignName,
    destination,
    userName: String(userName || 'Customer').slice(0, 256),
    templateParams,
    ...(source ? { source: String(source).slice(0, 100) } : {}),
    ...(media?.url ? { media: { url: media.url, filename: media.filename || 'file' } } : {}),
  };
  let res;
  try {
    res = await fetchImpl(env.AISENSY_API_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(20_000),
    });
  } catch (err) {
    throw new AiSensyError(0, { message: `Could not reach AiSensy (${err.name === 'TimeoutError' ? 'timed out' : 'network error'})` });
  }
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  if (res.ok && data && String(data.success) === 'true') return { messageId: data.submitted_message_id ? String(data.submitted_message_id).slice(0, 120) : null };
  throw new AiSensyError(res.ok ? 502 : res.status, data || {});
}
