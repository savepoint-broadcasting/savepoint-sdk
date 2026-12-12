/** The opacities a layer keeps for single presets (settings.js, cleanPresetOpacity; SDK 0.8.0). */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanPresetOpacity } from '../index.js';
import { PRESET_ID_MAX_LENGTH, PRESET_OPACITY_MAX_PRESETS } from '../contract.js';

const A = 'com.example.pack.main/aurora';
const B = 'com.example.pack.main/bloom';

test('whole numbers from 0 to 100 are kept as they are', () => {
  const saved = { [A]: 0, [B]: 100 };
  const { ok, presetOpacity, findings, tooMany } = cleanPresetOpacity(saved);
  assert.equal(ok, true);
  assert.equal(tooMany, false);
  assert.deepEqual(presetOpacity, saved);
  assert.deepEqual(findings, []);
  assert.notEqual(presetOpacity, saved, 'a copy, not the caller\'s object');
});

test('a number is rounded and kept within 0 to 100, and reported', () => {
  const { presetOpacity, findings } = cleanPresetOpacity({ [A]: 41.6, [B]: 250 });
  assert.deepEqual(presetOpacity, { [A]: 42, [B]: 100 });
  assert.deepEqual(findings, [
    { param: A, reason: 'clamped', from: 41.6, to: 42 },
    { param: B, reason: 'clamped', from: 250, to: 100 },
  ]);
});

test('an entry that is not a number, or has a malformed id, is left out and reported', () => {
  const long = 'x'.repeat(PRESET_ID_MAX_LENGTH + 1);
  const { ok, presetOpacity, findings } = cleanPresetOpacity({ [A]: 40, [B]: '40', '': 10, 'a\u0000b': 10, [long]: 10, nan: NaN, none: null });
  assert.equal(ok, true);
  assert.deepEqual(presetOpacity, { [A]: 40 });
  assert.deepEqual(findings.map((f) => f.reason), Array(6).fill('replaced'));
  assert.ok(findings.every((f) => f.to === null));
});

test('a layer without a map, or with something else in its place, has none', () => {
  for (const saved of [undefined, null, 'x', 7, [], [50]]) {
    assert.deepEqual(cleanPresetOpacity(saved), { ok: true, presetOpacity: {}, findings: [], tooMany: false });
  }
});

test('up to 500 presets, and no more', () => {
  const many = (n) => Object.fromEntries(Array.from({ length: n }, (_, i) => [`com.example.pack.main/p${i}`, 50]));
  assert.equal(cleanPresetOpacity(many(PRESET_OPACITY_MAX_PRESETS)).ok, true);
  const over = cleanPresetOpacity(many(PRESET_OPACITY_MAX_PRESETS + 1));
  assert.equal(over.ok, false);
  assert.equal(over.tooMany, true);
});

test('an id named after an object\'s own machinery is a plain entry', () => {
  const { presetOpacity } = cleanPresetOpacity(JSON.parse('{"__proto__": 30, "constructor": 20}'));
  assert.ok(Object.hasOwn(presetOpacity, '__proto__'));
  assert.equal(Object.getPrototypeOf(presetOpacity), Object.prototype);
  assert.equal(presetOpacity.constructor, 20);
});
