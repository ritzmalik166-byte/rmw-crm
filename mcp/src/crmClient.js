import dotenv from 'dotenv';
import { fileURLToPath } from 'node:url';

// Always read mcp/.env, whichever folder Claude starts the server from.
dotenv.config({ path: fileURLToPath(new URL('../.env', import.meta.url)), quiet: true });

const BASE = String(process.env.CRM_API_URL || '').replace(/\/+$/, '');
const TOKEN = process.env.CRM_API_TOKEN || '';

export function assertConfig() {
  const missing = [];
  if (!BASE) missing.push('CRM_API_URL');
  if (!TOKEN) missing.push('CRM_API_TOKEN');
  if (missing.length) throw new Error(`Missing environment variables: ${missing.join(', ')}`);
}

function toQuery(params = {}) {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue;
    qs.set(key, String(value));
  }
  const s = qs.toString();
  return s ? `?${s}` : '';
}

/** Calls the CRM REST API as the Owner. Returns the parsed `data` payload or throws a readable error. */
export async function crm(method, path, { query, body } = {}) {
  const res = await fetch(`${BASE}${path}${toQuery(query)}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/json',
      'User-Agent': 'rmw-crm-mcp/1.0',
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(30_000),
  });

  const type = res.headers.get('content-type') || '';
  if (!type.includes('application/json')) {
    const text = await res.text();
    if (!res.ok) throw new Error(`CRM ${res.status}: ${text.slice(0, 300)}`);
    return text; // e.g. CSV export
  }

  const json = await res.json();
  if (!res.ok || json.success === false) {
    const details = json.details ? ` ${JSON.stringify(json.details)}` : '';
    throw new Error(`CRM ${res.status} ${json.errorCode || ''}: ${json.message || 'Request failed'}${details}`.trim());
  }
  return json.data ?? json;
}
