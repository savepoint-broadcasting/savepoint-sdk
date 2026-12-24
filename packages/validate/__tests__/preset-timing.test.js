/**
 * Staged presets and their timing (preset-timing.js, SDK 0.12.0), over the shared vector file a host's tests run too,
 * plus the cases a vector file cannot hold.
 *
 * Run: node --test packages/validate/__tests__/preset-timing.test.js
 */

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import {
  CONTRACT_VERSION, cleanPresetTiming, cleanStagedPresets, defaultPresetTiming, lengthsByPreset, PRESET_TIMING, presetTurns, STAGED_MAX_PRESETS, stagedLengths, stagedParameter,
} from '../index.js';
import { PRESET_ID_MAX_LENGTH } from '../contract.js';
import { loadFixture } from './helpers.js';

const VECTORS = JSON.parse(readFileSync(new URL('../preset-timing-vectors.json', import.meta.url), 'utf8'));
const pairs = (findings) => findings.map((f) => [f.param, f.reason]);

test('the defaults are the vectors\', clean, and a new object each time', () => {
  assert.deepEqual(defaultPresetTiming(), VECTORS.defaults);
  assert.deepEqual(cleanPresetTiming(defaultPresetTiming()), { presetTiming: VECTORS.defaults, findings: [] });
  assert.notEqual(defaultPresetTiming(), defaultPresetTiming());
});

for (const vector of VECTORS.timing) {
  test(`timing: ${vector.name}`, () => {
    const before = structuredClone(vector.saved);
    const { presetTiming, findings } = cleanPresetTiming(vector.saved);
    assert.deepEqual(presetTiming, vector.presetTiming === null ? null : { ...VECTORS.defaults, ...vector.presetTiming });
    assert.deepEqual(pairs(findings), vector.findings);
    assert.deepEqual(vector.saved, before, 'the record passed in is never changed');
    if (presetTiming) assert.deepEqual(cleanPresetTiming(presetTiming).findings, [], 'a clean record stays as it is');
  });
}

for (const vector of VECTORS.staged) {
  test(`staged: ${vector.name}`, () => {
    const { ok, presets, findings, tooMany } = cleanStagedPresets(vector.saved);
    assert.deepEqual({ ok, presets, tooMany }, { ok: true, presets: vector.presets, tooMany: false });
    assert.deepEqual(pairs(findings), vector.findings);
  });
}

for (const vector of VECTORS.turns) {
  test(`turns: ${vector.name}`, () => {
    const [from, to] = vector.shown;
    assert.deepEqual(presetTurns({ ...VECTORS.defaults, ...vector.timing }, vector.count, { from, to }, vector.lengths), vector.starts);
  });
}

for (const vector of VECTORS.lengths) {
  test(`lengths: ${vector.name}`, () => {
    assert.deepEqual(lengthsByPreset(vector.presets, vector.own), vector.lengths);
    assert.deepEqual(stagedLengths(vector.lengths ?? undefined, vector.presets), vector.own.map((n) => n ?? undefined));
  });
}

test('a list given for a preset staged once gives its first, and a number for one staged twice is the first one\'s', () => {
  assert.deepEqual(stagedLengths({ a: [5, 6], b: 7 }, ['a', 'b', 'b', 'toString']), [5, 7, undefined, undefined]);
});

test('500 lengths are kept in all, however many times a preset is staged', () => {
  const { presetTiming } = cleanPresetTiming({ ...VECTORS.defaults, change: 'custom', lengths: { a: Array.from({ length: 600 }, () => 2), b: 3 } });
  assert.deepEqual([presetTiming.lengths.a.length, presetTiming.lengths.b], [STAGED_MAX_PRESETS, undefined]);
});

test('every turn has its shortest time inside the time the layer is shown: five seconds, or one with lengths of its own', () => {
  for (const change of PRESET_TIMING.change) {
    for (const [from, to] of [[0, 61], [12.5, 99], [70, 110], [170, 180], [0.1 * 187, 0.35 * 187]]) {
      const least = change === 'custom' ? PRESET_TIMING.minLengthSeconds : PRESET_TIMING.minTurnSeconds;
      const starts = presetTurns({ change, everySeconds: 7 }, 9, { from, to }, [0.01, 400, 3, undefined, 0.5, 12, 1, 90, 2]);
      starts.forEach((start, i) => assert.ok(start >= from - 0.001 && (starts[i + 1] ?? to) - start >= least - 0.002, `${change} ${from} to ${to}, turn ${i}`));
    }
  }
});

test('numbers that are not finite become their default', () => {
  const { presetTiming, findings } = cleanPresetTiming({ ...VECTORS.defaults, everySeconds: NaN, blendSeconds: Infinity });
  assert.deepEqual(presetTiming, VECTORS.defaults);
  assert.deepEqual(pairs(findings), [['everySeconds', 'replaced'], ['blendSeconds', 'replaced']]);
});

test('no count of changes is kept: it follows from what is staged', () => {
  assert.deepEqual(Object.keys(defaultPresetTiming()), ['change', 'everySeconds', 'order', 'transition', 'blendSeconds']);
  assert.deepEqual(cleanPresetTiming({ ...VECTORS.defaults, changes: 4 }).presetTiming, VECTORS.defaults);
});

test('a layer that never had lengths gains none, and at most 500 are kept', () => {
  assert.equal('lengths' in cleanPresetTiming({ change: 'custom' }).presetTiming, false);
  assert.equal('lengths' in cleanPresetTiming({ ...VECTORS.defaults, lengths: {} }).presetTiming, false);
  const lengths = Object.fromEntries(Array.from({ length: STAGED_MAX_PRESETS + 3 }, (_, i) => [`com.example.pack.main/p${i}`, i + 1]));
  const { presetTiming, findings } = cleanPresetTiming({ ...VECTORS.defaults, change: 'custom', lengths });
  assert.equal(Object.keys(presetTiming.lengths).length, STAGED_MAX_PRESETS);
  assert.equal(findings.length, 3);
});

test('up to 500 staged presets, and past that the first of them', () => {
  const many = (n) => Array.from({ length: n }, (_, i) => `com.example.pack.main/p${i}`);
  assert.equal(cleanStagedPresets(many(STAGED_MAX_PRESETS)).ok, true);
  const over = cleanStagedPresets(many(STAGED_MAX_PRESETS + 1));
  assert.equal(over.ok, false);
  assert.equal(over.tooMany, true);
  assert.deepEqual(over.presets, many(STAGED_MAX_PRESETS));
  assert.deepEqual(cleanStagedPresets(['x'.repeat(PRESET_ID_MAX_LENGTH), 'x'.repeat(PRESET_ID_MAX_LENGTH + 1), 'a\u0000b']).presets, ['x'.repeat(PRESET_ID_MAX_LENGTH)]);
});

test('an element already declares the list its staged presets are kept in; one without a list has none', () => {
  const { manifest } = loadFixture('bundled-visualizer');
  const settings = manifest.elements.find((e) => e.kind === 'visualizer').settings;
  const list = settings.parameters.find((p) => p.type === 'asset' && p.multiple);
  assert.equal(stagedParameter(settings), list?.id ?? null);
  const one = { id: 'preset', type: 'asset', source: 'presets', default: null, nullable: true, group: 'main' };
  const files = { id: 'files', type: 'asset', source: 'media', multiple: true, default: [], group: 'main' };
  const staged = { id: 'stage', type: 'asset', source: 'presets', multiple: true, default: [], group: 'main' };
  assert.equal(stagedParameter({ settingsVersion: 1, groups: [], parameters: [one, files, staged] }), 'stage');
  assert.equal(stagedParameter({ settingsVersion: 1, groups: [], parameters: [one, files] }), null);
  assert.equal(stagedParameter(null), null);
});

test('the limits hold together, and the contract stays 0.7', () => {
  assert.equal(CONTRACT_VERSION, '0.7');
  assert.equal(PRESET_TIMING.everySeconds.min, PRESET_TIMING.minTurnSeconds, 'an interval is never shorter than a turn may be');
  for (const field of ['everySeconds', 'blendSeconds']) {
    const { min, max, default: value } = PRESET_TIMING[field];
    assert.ok(value >= min && value <= max, field);
  }
});
