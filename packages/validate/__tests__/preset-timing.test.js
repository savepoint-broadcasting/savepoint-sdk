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
  CONTRACT_VERSION, cleanPresetTiming, cleanStagedPresets, defaultPresetTiming, PRESET_TIMING, presetTurns, STAGED_MAX_PRESETS, stagedParameter,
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
    assert.deepEqual(presetTurns({ ...VECTORS.defaults, ...vector.timing }, vector.count, { from, to }), vector.starts);
  });
}

test('every turn has its five seconds inside the time the layer is shown', () => {
  for (const change of PRESET_TIMING.change) {
    for (const [from, to] of [[0, 61], [12.5, 99], [70, 110], [170, 180], [0.1 * 187, 0.35 * 187]]) {
      const starts = presetTurns({ change, everySeconds: 7 }, 9, { from, to });
      starts.forEach((start, i) => assert.ok(start >= from - 0.001 && (starts[i + 1] ?? to) - start >= 4.998, `${change} ${from} to ${to}, turn ${i}`));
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
