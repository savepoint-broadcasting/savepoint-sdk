/**
 * A second deck for staged presets (preset-pairs.js, SDK 0.13.0).
 *
 * Run: node --test packages/validate/__tests__/preset-pairs.test.js
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanPresetPairs, PRESET_PAIRS, secondsByPreset, STAGED_MAX_PRESETS, stagedSeconds } from '../index.js';
import { DOUBLE_PATTERNS } from '../contract.js';

const [A, B, C, D] = ['a', 'b', 'c', 'd'].map((n) => `com.example.pack.main/${n}`);
const reasons = (findings) => findings.map((f) => [f.param, f.reason]);
const whole = { second: { [A]: B }, pattern: 'circle', mix: 0.35 };

test('a whole record stays as it is, and is never changed in place', () => {
  const saved = structuredClone(whole);
  const { presetPairs, findings } = cleanPresetPairs(saved);
  assert.deepEqual([presetPairs, findings, saved], [whole, [], whole]);
  assert.notEqual(presetPairs.second, saved.second);
  assert.deepEqual(cleanPresetPairs({ ...whole, moves: 'bass' }).presetPairs, { ...whole, moves: 'bass' });
});

test('a layer without a pair has none, so it is saved as before the field existed', () => {
  for (const saved of [undefined, null, [], 'x', {}, { second: {} }, { second: { [A]: [null, null] }, mix: 0.2 }, { second: { [A]: '' } }, { second: { [A]: 'a\u0000b' } }]) {
    assert.equal(cleanPresetPairs(saved).presetPairs, null, JSON.stringify(saved));
  }
});

test('the rest is filled, moved into its range, or replaced', () => {
  const { presetPairs, findings } = cleanPresetPairs({ second: { [A]: B } });
  assert.deepEqual(presetPairs, { second: { [A]: B }, pattern: 'uniform', mix: 0.5 });
  assert.deepEqual(reasons(findings), [['pattern', 'filled'], ['mix', 'filled']]);
  const odd = cleanPresetPairs({ second: { [A]: [null, B, null], [C]: 7, '': B }, pattern: 'zebra', mix: 1.7, moves: 'treble', more: 1 });
  assert.deepEqual(odd.presetPairs, { second: { [A]: [null, B] }, pattern: 'uniform', mix: 1 });
  assert.deepEqual(reasons(odd.findings), [[`second.${C}`, 'replaced'], ['second.', 'replaced'], ['pattern', 'replaced'], ['mix', 'clamped'], ['moves', 'replaced']]);
  assert.deepEqual(cleanPresetPairs(odd.presetPairs).findings, []);
});

test('moves is kept only when something else than the person moves the mix', () => {
  assert.ok(!('moves' in cleanPresetPairs({ ...whole, moves: 'hand' }).presetPairs));
});

test('partners by place, and back: a preset staged twice has one for each time', () => {
  const staged = [A, B, A, C, A];
  const own = [undefined, D, C, undefined, D];
  const second = secondsByPreset(staged, own);
  assert.deepEqual(second, { [A]: [null, C, D], [B]: D });
  assert.deepEqual(stagedSeconds(second, staged), own);
  assert.deepEqual(secondsByPreset([A, B], [C, null]), { [A]: C });
  assert.equal(secondsByPreset([A, B], [null, undefined]), null);
  assert.deepEqual(stagedSeconds(undefined, [A]), [undefined]);
  assert.deepEqual(stagedSeconds({ [A]: B }, [A, A]), [B, undefined]);
});

test('no more partners than a layer may hold presets', () => {
  const list = Array.from({ length: STAGED_MAX_PRESETS + 5 }, () => B);
  assert.equal(cleanPresetPairs({ second: { [A]: list, [C]: B } }).presetPairs.second[A].length, STAGED_MAX_PRESETS);
});

test('every pattern a double preset may name', () => {
  assert.equal(PRESET_PAIRS.pattern, DOUBLE_PATTERNS);
  for (const pattern of DOUBLE_PATTERNS) assert.equal(cleanPresetPairs({ ...whole, pattern }).presetPairs.pattern, pattern);
});

test('a preset named like a built-in property is kept as any other', () => {
  const saved = JSON.parse(`{"second":{"__proto__":["${B}","${C}"]},"pattern":"uniform","mix":0.5}`);
  assert.deepEqual(stagedSeconds(cleanPresetPairs(saved).presetPairs.second, ['__proto__', A, '__proto__']), [B, undefined, C]);
});
