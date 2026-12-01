/**
 * The settings functions (settings.js, EL-003 decisions 5, 7, 8, 10 and 14), over the shared vector file a host's
 * browser check runs too, plus the cases a vector file cannot hold.
 *
 * Run: node --test packages/validate/__tests__/settings.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  decimalsOf, evaluateCondition, fieldStates, FINDING_REASONS, migrateSettings, resolveSettings, validateDeclaration,
  validateValues,
} from '../index.js';
import { loadFixture } from './helpers.js';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const VECTORS = JSON.parse(readFileSync(path.join(HERE, '..', 'settings-vectors.json'), 'utf8'));
const { settings, defaults } = VECTORS;
const pairs = (findings) => findings.filter((f) => f.reason !== 'filled').map((f) => [f.param, f.reason]);

test('the vector declaration is itself valid', () => {
  assert.deepEqual(validateDeclaration(settings).failures, []);
});

test('resolve: an empty record is the defaults, every value reported as filled', () => {
  const { values, unknown, findings } = resolveSettings(settings, {});
  assert.deepEqual(values, defaults);
  assert.deepEqual(unknown, {});
  assert.deepEqual(findings.map((f) => f.param), Object.keys(defaults));
  assert.ok(findings.every((f) => f.reason === 'filled'));
  assert.deepEqual(resolveSettings(settings, null).values, defaults, 'a record that is not an object counts as empty');
});

for (const vector of VECTORS.resolve) {
  test(`resolve: ${vector.name}`, () => {
    const { values, unknown, findings } = resolveSettings(settings, vector.config);
    assert.deepEqual(values, { ...defaults, ...vector.values });
    assert.deepEqual(unknown, vector.unknown ?? {});
    assert.deepEqual(pairs(findings), vector.findings);
  });
}

for (const vector of VECTORS.migrate) {
  test(`migrate: ${vector.name}`, () => {
    const before = structuredClone(vector.record);
    const migrated = migrateSettings(settings, vector.record);
    assert.deepEqual(migrated.config, vector.config);
    assert.equal(migrated.settingsVersion, vector.settingsVersion);
    assert.equal(migrated.newer, vector.newer);
    assert.deepEqual(vector.record, before, 'the record passed in is never changed');
  });
}

for (const vector of VECTORS.fieldStates) {
  test(`fieldStates: ${vector.name}`, () => {
    const states = fieldStates(settings, resolveSettings(settings, vector.config).values);
    assert.deepEqual(Object.keys(states).filter((id) => !states[id].visible), vector.hidden);
    assert.deepEqual(Object.keys(states).filter((id) => !states[id].enabled), vector.disabled);
  });
}

test('conditions: every operator and combinator', () => {
  for (const { condition, values, result } of VECTORS.conditions) {
    assert.equal(evaluateCondition(condition, values), result, JSON.stringify(condition));
  }
});

test('resolve: a float lands on its step without floating point noise', () => {
  const { values } = resolveSettings(settings, { blend: 2.349 });
  assert.equal(values.blend, 2.3);
  assert.equal(resolveSettings(settings, { blend: 9.99 }).values.blend, 10);
  assert.equal(decimalsOf(0.1), 1);
  assert.equal(decimalsOf(1, 0.25), 2);
  assert.equal(decimalsOf(1e-7), 7);
});

test('resolve: a step that rounds past the maximum steps back inside it', () => {
  const odd = { settingsVersion: 1, groups: [{ id: 'g' }], parameters: [{ id: 'n', type: 'int', min: 0, max: 10, step: 3, default: 0, group: 'g' }] };
  assert.equal(resolveSettings(odd, { n: 10 }).values.n, 9);
  assert.equal(resolveSettings(odd, { n: 5 }).values.n, 6);
});

test('resolve: values are copies, so changing them never changes the declaration or the record', () => {
  const record = { list: ['p.pack/one'] };
  const { values } = resolveSettings(settings, record);
  values.list.push('p.pack/two');
  assert.deepEqual(record.list, ['p.pack/one']);
  const fresh = resolveSettings(settings, {}).values;
  fresh.list.push('x');
  assert.deepEqual(resolveSettings(settings, {}).values.list, []);
});

test('validateValues: a cleaned record keeps unknown ids, and only size refuses', () => {
  const cleaned = validateValues(settings, { count: 99, extra: 'kept' });
  assert.equal(cleaned.ok, true);
  assert.equal(cleaned.config.count, 10);
  assert.equal(cleaned.config.extra, 'kept');
  assert.deepEqual(pairs(cleaned.findings), [['count', 'clamped']]);
  const huge = validateValues(settings, { extra: 'x'.repeat(17000) });
  assert.equal(huge.ok, false);
  assert.equal(huge.oversized, true);
  assert.ok(huge.bytes > 16 * 1024);
});

test('the visualizer fixture resolves to its declared defaults', () => {
  const declaration = loadFixture('bundled-visualizer').manifest.elements[0].settings;
  const { values } = resolveSettings(declaration, {});
  assert.equal(values.interval_seconds, 16);
  assert.equal(values.preset, null);
  assert.deepEqual(values.playlist, []);
  assert.ok(!('cut_next' in values), 'actions hold no value');
  const states = fieldStates(declaration, { ...values, advance: 'manual' });
  assert.equal(states.interval_seconds.visible, false);
  assert.equal(states.interval_random_seconds.visible, false);
});

test('the finding reasons are fixed', () => {
  assert.deepEqual(FINDING_REASONS, ['clamped', 'replaced', 'coerced', 'filled']);
});
