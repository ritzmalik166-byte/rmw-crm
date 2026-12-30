import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { notFound } from '../utils/errors.js';

/**
 * Client logos, stored in backend/assets/client-logos. The file name is the brand: eldeco.png is used for every client or
 * project whose name contains the word "Eldeco", including API keys and forms added later. A longer name wins, so
 * eldeco-sigma-3.png would replace eldeco.png for "Eldeco Sigma 3". New files are picked up when the backend restarts.
 */
const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), '../../assets/client-logos');
const words = (s) => ` ${String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()} `;

const logos = (fs.existsSync(DIR) ? fs.readdirSync(DIR) : [])
  .filter((f) => /^[a-z0-9-]+\.(png|webp|jpg|svg)$/.test(f))
  .map((file) => ({ file, brand: words(path.parse(file).name), v: Math.round(fs.statSync(path.join(DIR, file)).mtimeMs / 1000) }))
  .sort((a, b) => b.brand.length - a.brand.length);

/** Logo URL for the first of these names that belongs to a known brand, or null. */
export function clientLogo(...names) {
  for (const name of names) {
    const hit = logos.find((l) => words(name).includes(l.brand));
    if (hit) return `/api/crm/client-logos/${hit.file}?v=${hit.v}`;
  }
  return null;
}

export function sendClientLogo(req, res) {
  const hit = logos.find((l) => l.file === req.params.file); // only files found at startup, never a path from the URL
  if (!hit) throw notFound('Logo not found');
  res.sendFile(path.join(DIR, hit.file), { headers: { 'Cache-Control': 'private, max-age=604800' }, cacheControl: false });
}
