import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { downloadRecording, sniffAudio } from '../src/integrations/aicall/recordingFile.js';

const WAV = Buffer.concat([Buffer.from('RIFF\0\0\0\0WAVEfmt ', 'latin1'), Buffer.alloc(64)]);
const answer = (body, status = 200, type = 'binary/octet-stream') => async () => new Response(body, { status, headers: { 'content-type': type } });

test('the Bolna key is sent to Bolna only', async (t) => {
  const { getProvider } = await import('../src/integrations/aicall/providers.js');
  const { recordingHeaders } = getProvider('bolna');
  assert.match(recordingHeaders('https://api.bolna.ai/recordings/1').Authorization, /^Bearer /);
  for (const url of ['https://api.bolna.ai.evil.com/1', 'http://api.bolna.ai/1', 'https://s3.amazonaws.com/api.bolna.ai', 'nonsense']) assert.deepEqual(recordingHeaders(url), {});
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rec-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  let sent;
  await downloadRecording({ url: 'https://x/a', callId: 9, dir, headersFor: () => ({ Authorization: 'k' }), fetchImpl: async (_u, o) => { sent = o.headers; return new Response(WAV); } });
  assert.deepEqual(sent, { Authorization: 'k' });
});

test('recognises audio by its bytes', () => {
  assert.equal(sniffAudio(WAV), 'wav');
  assert.equal(sniffAudio(Buffer.from('ID3\x04')), 'mp3');
  assert.equal(sniffAudio(Buffer.from([0xff, 0xfb, 0x90, 0])), 'mp3');
  assert.equal(sniffAudio(Buffer.from('<?xml version')), null);
  assert.equal(sniffAudio(Buffer.alloc(0)), null);
});

test('saves by real format, and leaves nothing behind on failure', async (t) => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rec-'));
  t.after(() => fs.rmSync(dir, { recursive: true }));
  // vague type and a misleading .mp3 name: still saved as the WAV it is
  assert.equal(await downloadRecording({ url: 'https://x/a.mp3', callId: 7, dir, fetchImpl: answer(WAV) }), 'call-7.wav');
  assert.deepEqual(fs.readFileSync(path.join(dir, 'call-7.wav')), WAV);
  await assert.rejects(downloadRecording({ url: 'https://x/a', callId: 8, dir, fetchImpl: answer('<Error/>', 403) }), /HTTP 403/);
  await assert.rejects(downloadRecording({ url: 'https://x/a', callId: 8, dir, fetchImpl: answer('<html>sign in</html>', 200, 'text/html') }), /did not return audio/);
  await assert.rejects(downloadRecording({ url: 'file:///etc/passwd', callId: 8, dir }), /not a web address/);
  assert.deepEqual(fs.readdirSync(dir), ['call-7.wav']);
});
