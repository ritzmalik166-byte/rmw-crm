/**
 * The image of the project a lead asked about, for WhatsApp templates with an image header.
 * Reads the og:image of the lead's page (e.g. https://mypropertyfact.in/k-k-avenue). Only pages on the lead's own
 * website are opened (the page URL comes from a public form), with a short timeout and a size limit. Results are
 * cached for 12 hours, so a busy project page is read about twice a day.
 */
import { logger } from '../../config/logger.js';
import { ogImageFrom, sameSite } from './whatsapp.logic.js';

const TTL = 12 * 3600_000;
const MAX_BYTES = 1_500_000;
const cache = new Map(); // pageUrl -> { url, at }

async function readHtml(url, fetchImpl) {
  const res = await fetchImpl(url, {
    redirect: 'follow',
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; CRM-LinkPreview/1.0)', Accept: 'text/html' },
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok || !/html/i.test(res.headers.get('content-type') || 'text/html')) return '';
  if (!sameSite(res.url || url, new URL(url).hostname)) return ''; // a redirect off the site: ignore
  const reader = res.body?.getReader?.();
  if (!reader) return (await res.text()).slice(0, MAX_BYTES);
  let html = ''; let size = 0;
  const dec = new TextDecoder();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length; html += dec.decode(value, { stream: true });
    if (size > MAX_BYTES || /<\/head>/i.test(html)) { reader.cancel().catch(() => {}); break; }
  }
  return html;
}

/** The project image URL for this page, or '' when the page is not on the website or has no image. Never throws. */
export async function projectImageFor(pageUrl, websiteDomain, { fetchImpl = fetch } = {}) {
  if (!pageUrl || !sameSite(pageUrl, websiteDomain)) return '';
  const hit = cache.get(pageUrl);
  if (hit && Date.now() - hit.at < TTL) return hit.url;
  let url = '';
  try { url = ogImageFrom(await readHtml(pageUrl, fetchImpl)); } catch (err) {
    logger.warn({ pageUrl, err: err.message }, 'Could not read the project image');
  }
  cache.set(pageUrl, { url, at: Date.now() });
  if (cache.size > 2000) cache.delete(cache.keys().next().value);
  return url;
}
