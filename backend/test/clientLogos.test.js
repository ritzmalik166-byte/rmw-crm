import test from 'node:test';
import assert from 'node:assert/strict';
import { clientLogo, sendClientLogo } from '../src/services/clientLogos.js';

test('client logos: any client or project named after the brand gets its logo', () => {
  for (const n of ['Eldeco Sigma 3', 'l-p/Eldeco Terra & sol', 'ELDECO', 'New_eldeco-api']) assert.match(clientLogo(n), /^\/api\/crm\/client-logos\/eldeco\.png\?v=\d+$/);
  assert.match(clientLogo('Landing page 4', 'Eldeco 7 Peaks'), /eldeco\.png/);
});

test('client logos: other names and unknown files get nothing', () => {
  assert.equal(clientLogo('Saya Homes', null, undefined, ''), null);
  assert.equal(clientLogo('Eldecor Interiors'), null);
  assert.throws(() => sendClientLogo({ params: { file: '../../.env' } }, {}), /Logo not found/);
});
