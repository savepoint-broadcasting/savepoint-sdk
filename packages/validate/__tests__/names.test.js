/**
 * The review-time names check (names.js), its published list (review/names/v0.json) and the review record schema
 * (review/record.schema.json).
 *
 * Run: node --test packages/validate/__tests__/names.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { checkNames, NAMES_V0 } from '../index.js';
import { createSchemaChecker } from '../schema-check.js';
import { SDK_ROOT, loadFixture } from './helpers.js';

const vendor = (strings, extra = {}) => ({
  manifest: { id: 'com.example.glow', publisher: 'com.example', elements: [], ...extra },
  files: [{ path: 'strings/en.json', content: JSON.stringify(strings) }],
});
const names = (found) => found.map((f) => f.name);

test('a reserved name in a vendor package is blocked, with where it was found', () => {
  const { manifest, files } = vendor({ element: { glow: { name: 'Glow for SavePoint' } } });
  const found = checkNames(manifest, files);
  assert.equal(found.list, 0);
  assert.deepEqual(names(found.blocked), ['SavePoint']);
  assert.equal(found.blocked[0].where, 'strings/en.json#element.glow.name');
  assert.equal(found.blocked[0].group, 'reserved');
});

test('the reserved publisher may use its own names', () => {
  const { files } = vendor({ element: { glow: { name: 'SavePoint Radio glow' } } });
  const found = checkNames({ id: 'fm.savepoint.glow', publisher: 'fm.savepoint', elements: [] }, files);
  assert.deepEqual(found.blocked, []);
});

test('a platform name and a claim of standing are flagged, not blocked', () => {
  const manifest = {
    id: 'com.example.pack', publisher: 'com.example',
    rights: { notices: [{ component: 'Grain', holder: 'Official Textures Ltd' }] },
    elements: [{ presets: [{ title: 'Twitch Pulse', authors: ['Example Vendor'], attribution: 'Twitch Pulse by Example Vendor' }] }],
  };
  const found = checkNames(manifest, []);
  assert.deepEqual(found.blocked, []);
  assert.deepEqual(names(found.flagged).sort(), ['Twitch', 'Twitch', 'official']);
  assert.ok(found.flagged.some((f) => f.where === 'rights.notices[0].holder' && f.group === 'standing'));
  assert.ok(found.flagged.some((f) => f.where === 'elements[0].presets[0].title' && f.group === 'platform'));
});

test('a zero-width space, full-width letters or extra spaces do not hide a reserved name', () => {
  for (const disguise of ['Save​Point glow', 'ＳａｖｅＰｏｉｎｔ glow', 'Save   Point glow', 'SAVEPOINT.FM glow']) {
    const { manifest, files } = vendor({ element: { glow: { name: disguise } } });
    assert.equal(checkNames(manifest, files).blocked.length >= 1, true, disguise);
  }
});

test('a name inside a longer word does not match', () => {
  const { manifest, files } = vendor({ element: { glow: { name: 'Unofficial Kickstart Savepointless' } } });
  const found = checkNames(manifest, files);
  assert.deepEqual(found.blocked, []);
  assert.deepEqual(found.flagged, []);
});

test('the publisher field is read, and a strings file that is not JSON is left to the validator', () => {
  const found = checkNames({ id: 'com.savepoint-fans.glow', publisher: 'com.savepoint-fans', elements: [] },
    [{ path: 'strings/en.json', content: '{not json' }]);
  assert.deepEqual(names(found.blocked), ['SavePoint'], 'a publisher dressed as SavePoint is blocked');
  assert.equal(found.blocked[0].where, 'publisher');
});

test('the conformance packages carry no blocked names', () => {
  for (const name of ['bundled-visualizer', 'bundled-preset-pack', 'vendor-preset-pack']) {
    const { manifest, files } = loadFixture(name);
    assert.deepEqual(checkNames(manifest, files).blocked, [], name);
  }
});

test('the published list is the module, word for word', () => {
  const published = JSON.parse(readFileSync(path.join(SDK_ROOT, 'review', 'names', 'v0.json'), 'utf8'));
  assert.deepEqual(published, JSON.parse(JSON.stringify(NAMES_V0)));
  assert.ok(Object.isFrozen(NAMES_V0.reserved.names) && Object.isFrozen(NAMES_V0.flagged[0].names));
});

const schema = JSON.parse(readFileSync(path.join(SDK_ROOT, 'review', 'record.schema.json'), 'utf8'));
const check = (value) => createSchemaChecker([schema])(schema.$id, value, 'The record');
const line = (n, result = 'pass') => ({ line: `C${n}`, result, note: `Line ${n} checked.` });
const sample = () => ({
  record: 0,
  item: { package: 'com.example.pack', version: '1.0.0', tier: 1, elements: ['com.example.pack.glow'] },
  validator: { sdk: '0.4.0', contract: '0.2.0', names: 0 },
  files: [{ path: 'manifest.json', bytes: 120, sha256: 'a'.repeat(64) }],
  automated: { ok: true, failures: [], names: { list: 0, blocked: [], flagged: [] } },
  checklist: Array.from({ length: 12 }, (_, i) => line(i + 1, i >= 10 ? 'not-applicable' : 'pass')),
  evidence: [{ what: 'The vendor terms', where: 'terms/en.md' }],
  decision: { state: 'approved', reasons: ['Every line that applies passes.'] },
  reviewer: 'A reviewer',
  date: '2026-12-03',
});

test('the record schema takes a complete record and refuses a malformed one', () => {
  assert.deepEqual(check(sample()), []);
  const bad = sample();
  bad.checklist[0] = { line: 'C13', result: 'maybe', note: '' };
  bad.files[0].sha256 = 'not-a-hash';
  delete bad.decision.reasons;
  const kinds = check(bad).map((f) => f.path);
  assert.ok(kinds.some((p) => p.includes('checklist')), 'the bad line is refused');
  assert.ok(kinds.some((p) => p.includes('sha256')), 'the bad hash is refused');
  assert.ok(kinds.some((p) => p.includes('decision')), 'a decision needs reasons');
});
