/**
 * A second deck for staged presets (preset-pairs.js, SDK 0.13.0).
 *
 * Run: node --test packages/validate/__tests__/preset-pairs.test.js
 */

import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cleanPresetPairs, mixesByPreset, secondsByPreset, STAGED_MAX_PRESETS, stagedMixes, stagedSeconds } from '../index.js';

const [A, B, C, D] = ['a', 'b', 'c', 'd'].map((n) => `com.example.pack.main/${n}`);
const reasons = (findings) => findings.map((f) => [f.param, f.reason]);
const whole = { second: { [A]: B }, mix: { [A]: 0.35 } };

test('a whole record stays as it is, and is never changed in place', () => {
  const saved = structuredClone(whole);
  const { presetPairs, findings } = cleanPresetPairs(saved);
  assert.deepEqual([presetPairs, findings, saved], [whole, [], whole]);
  assert.notEqual(presetPairs.second, saved.second);
  assert.deepEqual(cleanPresetPairs({ ...whole, moves: 'bass' }).presetPairs, { ...whole, moves: 'bass' });
});

test('a layer without a pair has none, so it is saved as before the field existed', () => {
  for (const saved of [undefined, null, [], 'x', {}, { second: {} }, { second: { [A]: [null, null] }, mix: { [A]: 0.2 } }, { second: { [A]: '' } }, { second: { [A]: 'a\u0000b' } }]) {
    assert.equal(cleanPresetPairs(saved).presetPairs, null, JSON.stringify(saved));
  }
});

test('a mix is moved into its range, left out at one half, and belongs to a partner', () => {
  const { presetPairs, findings } = cleanPresetPairs({ second: { [A]: B } });
  assert.deepEqual([presetPairs, findings], [{ second: { [A]: B } }, []]);
  const odd = cleanPresetPairs({ second: { [A]: [null, B, null], [B]: C, [C]: 7, '': B }, mix: { [A]: [0.2, 1.7], [B]: 0.5, [D]: 0.3, [C]: 'x' }, moves: 'treble', more: 1 });
  assert.deepEqual(odd.presetPairs, { second: { [A]: [null, B], [B]: C }, mix: { [A]: [null, 1] } });
  assert.deepEqual(reasons(odd.findings), [
    [`second.${C}`, 'replaced'], ['second.', 'replaced'], [`mix.${A}`, 'replaced'], [`mix.${A}`, 'clamped'], [`mix.${D}`, 'replaced'], [`mix.${C}`, 'replaced'], ['moves', 'replaced'],
  ]);
  assert.deepEqual(cleanPresetPairs(odd.presetPairs).findings, []);
  assert.deepEqual(cleanPresetPairs({ ...whole, mix: 0.3 }).presetPairs, { second: whole.second });
});

test('moves is kept only when something else than the person moves the mix', () => {
  assert.ok(!('moves' in cleanPresetPairs({ ...whole, moves: 'hand' }).presetPairs));
});

test('partners and mixes by place, and back: a preset staged twice has one for each time', () => {
  const staged = [A, B, A, C, A];
  const own = [undefined, D, C, undefined, D];
  const second = secondsByPreset(staged, own);
  assert.deepEqual(second, { [A]: [null, C, D], [B]: D });
  assert.deepEqual(stagedSeconds(second, staged), own);
  assert.deepEqual(secondsByPreset([A, B], [C, null]), { [A]: C });
  assert.equal(secondsByPreset([A, B], [null, undefined]), null);
  assert.deepEqual(stagedSeconds(undefined, [A]), [undefined]);
  assert.deepEqual(stagedSeconds({ [A]: B }, [A, A]), [B, undefined]);

  const mix = mixesByPreset(staged, [undefined, 0.2, 0.5, undefined, 0]);
  assert.deepEqual(mix, { [A]: [null, null, 0], [B]: 0.2 });
  assert.deepEqual(stagedMixes({ second, mix }, staged), [undefined, 0.2, 0.5, undefined, 0]);
  assert.deepEqual(cleanPresetPairs({ second, mix }).presetPairs, { second, mix });
  assert.equal(mixesByPreset([A, B], [0.5, undefined]), null);
  assert.deepEqual([stagedMixes({ second }, [A, B, A]), stagedMixes(null, [A])], [[undefined, 0.5, 0.5], [undefined]]);
});

test('no more partners than a layer may hold presets', () => {
  const list = Array.from({ length: STAGED_MAX_PRESETS + 5 }, () => B);
  assert.equal(cleanPresetPairs({ second: { [A]: list, [C]: B } }).presetPairs.second[A].length, STAGED_MAX_PRESETS);
});

test('a preset named like a built-in property is kept as any other', () => {
  const saved = JSON.parse(`{"second":{"__proto__":["${B}","${C}"]},"mix":{"__proto__":[0.1]}}`);
  const { presetPairs } = cleanPresetPairs(saved);
  assert.deepEqual(stagedSeconds(presetPairs.second, ['__proto__', A, '__proto__']), [B, undefined, C]);
  assert.deepEqual(stagedMixes(presetPairs, ['__proto__', A, '__proto__']), [0.1, undefined, 0.5]);
});
