import test from 'node:test';
import assert from 'node:assert/strict';
import { leadVisibilitySql } from '../src/middleware/scope.js';
import { LEAD_SOURCE_TYPES } from '../src/config/leadSources.js';
import { admin } from '../src/validators/schemas.js';

const { META, LANDING_PAGE, META_FORM } = LEAD_SOURCE_TYPES;
const req = (deniedPermissions) => ({ auth: { user: { id: 7 }, ctx: { websiteIds: [1], permissions: new Set(['lead.view']), deniedPermissions } } });

test('lead visibility: a channel switched off for the user is hidden', () => {
  const client = leadVisibilitySql(req(['lead.channel.client']));
  assert.match(client.sql, /l\.source_type, ''\) NOT IN \(\?\)/);
  assert.deepEqual(client.params, [[1], 7, [LANDING_PAGE, META_FORM]]);
  assert.deepEqual(leadVisibilitySql(req(['lead.channel.meta'])).params, [[1], 7, [META]]);
});

test('lead visibility: unchanged without a denial', () => {
  for (const d of [[], undefined]) assert.deepEqual(leadVisibilitySql(req(d)).params, [[1], 7]);
});

test('user update: only lead channels can be denied', () => {
  assert.ok(admin.userUpdate.safeParse({ deniedPermissions: ['lead.channel.client'] }).success);
  assert.ok(!admin.userUpdate.safeParse({ deniedPermissions: ['lead.view'] }).success);
});
