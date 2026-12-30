/** Downloads a call recording to disk and checks it really is audio (providers can answer with an error page or a vague type). */
import fs from 'node:fs';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export const MIME = { mp3: 'audio/mpeg', wav: 'audio/wav', ogg: 'audio/ogg', webm: 'audio/webm', m4a: 'audio/mp4' };
const MAX_BYTES = 100 * 1024 * 1024;

/** The real format from the first bytes; null when it is not audio we can play. */
export function sniffAudio(head) {
  const tag = (from, to) => head.toString('latin1', from, to);
  if (tag(0, 4) === 'RIFF' && tag(8, 12) === 'WAVE') return 'wav';
  if (tag(0, 4) === 'OggS') return 'ogg';
  if (tag(4, 8) === 'ftyp') return 'm4a';
  if (head.length >= 4 && head.readUInt32BE(0) === 0x1a45dfa3) return 'webm';
  if (tag(0, 3) === 'ID3' || (head[0] === 0xff && (head[1] & 0xe0) === 0xe0)) return 'mp3';
  return null;
}

/** Saves the recording as call-<id>.<ext> in dir and returns that file name. Leaves nothing behind when it fails. */
export async function downloadRecording({ url, callId, dir, headersFor, fetchImpl = fetch }) {
  const secure = String(url).replace(/^http:\/\//i, 'https://');
  if (!/^https:\/\//i.test(secure)) throw new Error('Recording link is not a web address');
  const res = await fetchImpl(secure, { headers: headersFor?.(secure) || {}, signal: AbortSignal.timeout(60_000), redirect: 'follow' });
  if (!res.ok || !res.body) throw new Error(`Recording link answered HTTP ${res.status}`);
  if (Number(res.headers.get('content-length') || 0) > MAX_BYTES) throw new Error('Recording too large');
  await fs.promises.mkdir(dir, { recursive: true });
  const tmp = path.join(dir, `call-${Number(callId)}.${process.pid}.part`);
  try {
    let bytes = 0;
    const body = Readable.fromWeb(res.body);
    body.on('data', (chunk) => { bytes += chunk.length; if (bytes > MAX_BYTES) body.destroy(new Error('Recording too large')); });
    await pipeline(body, fs.createWriteStream(tmp));
    const fh = await fs.promises.open(tmp);
    let ext;
    try {
      const { buffer, bytesRead } = await fh.read(Buffer.alloc(16), 0, 16, 0);
      ext = sniffAudio(buffer.subarray(0, bytesRead));
    } finally { await fh.close(); }
    if (!ext) throw new Error('Recording link did not return audio');
    const file = `call-${Number(callId)}.${ext}`;
    await fs.promises.rename(tmp, path.join(dir, file));
    return file;
  } catch (err) {
    await fs.promises.rm(tmp, { force: true });
    throw err;
  }
}
