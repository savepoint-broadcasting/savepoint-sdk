/**
 * SDK 0.14.0: settings that move by themselves (movements.js), and which engines move them. The refusals of a package are in
 * conformance/contract-0/invalid.json.
 *
 * Run: node --test packages/validate/__tests__/movements.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { FORMATS, MOVEMENTS, canMove, cleanMovements } from '../index.js';

const float = (id, more = {}) => ({ id, type: 'float', group: 'rain', min: 0, max: 100, step: 1, default: 45, flags: ['automatable'], ...more });
const SETTINGS = { parameters: [float('density'), float('direction', { min: -90, max: 90 }), float('length', { flags: [] }), { id: 'count', type: 'int', min: 1, max: 6, default: 3, group: 'rain', flags: ['automatable'] }] };
const readCurve = (curve) => (curve.shape === 'rise' ? { shape: 'rise' } : null);
const clean = (saved, host = { readCurve }) => cleanMovements(SETTINGS, saved, host);

test('a float marked automatable may move, and only an engine that says so moves it', () => {
  assert.deepEqual(SETTINGS.parameters.map(canMove), [true, true, false, false]);
  assert.deepEqual(Object.fromEntries(Object.entries(FORMATS).map(([id, rule]) => [id, rule.movesSettings])), { 'butterchurn-eel': false, 'canvas2d-builtin': false, 'webgl2-builtin': true });
});

test('each way of moving is kept as it was written, in the order of the declaration', () => {
  const saved = { direction: { from: 40, to: -40, follows: 'treble' }, density: { from: 30, to: 60, wander: 6 } };
  const { movements, findings } = clean(saved);
  assert.equal(JSON.stringify(movements), JSON.stringify({ density: { from: 30, to: 60, wander: 6 }, direction: { from: 40, to: -40, follows: 'treble' } }));
  assert.deepEqual(findings, []);
  assert.deepEqual(clean(movements).movements, movements);
  assert.deepEqual(clean({ density: { from: 0, to: 9, curve: { shape: 'rise', extra: 1 } } }).movements, { density: { from: 0, to: 9, curve: { shape: 'rise' } } }, 'the host reads its own curve');
});

test('one that follows the music may take its time (SDK 0.15.0)', () => {
  const kept = (within) => clean({ density: { from: 1, to: 2, follows: 'bass', within } }).movements.density;
  assert.deepEqual(kept(4), { from: 1, to: 2, follows: 'bass', within: 4 });
  assert.deepEqual([kept(0.01).within, kept(900).within], [MOVEMENTS.within.min, MOVEMENTS.within.max]);
  for (const none of [undefined, null, 0, -3, '4', Number.NaN]) assert.deepEqual(kept(none), { from: 1, to: 2, follows: 'bass' }, 'at once, as it was before');
});

test('what fits nothing is left out, and a value outside the range is moved into it', () => {
  const { movements, findings } = clean({
    density: { from: -20, to: 400, wander: 0.1 }, direction: { from: 1, to: 2, curve: { shape: 'other' } }, length: { from: 1, to: 2, wander: 5 }, count: { from: 1, to: 2, wander: 5 }, gone: {},
  });
  assert.deepEqual(movements, { density: { from: 0, to: 100, wander: MOVEMENTS.seconds.min } });
  assert.deepEqual(findings.map((f) => [f.param, f.reason]), [['length', 'replaced'], ['count', 'replaced'], ['gone', 'replaced'], ['density', 'clamped'], ['direction', 'replaced']]);
  for (const nothing of [undefined, null, [], 'x', {}, { density: null }, { density: { from: 1, to: '2', wander: 5 } }]) assert.equal(clean(nothing).movements, null);
  assert.equal(clean({ density: { from: 0, to: 9, curve: { shape: 'rise' } } }, {}).movements, null, 'a curve nobody can read');
});

test('one layer keeps no more than the limit', () => {
  const big = { readCurve: () => ({ points: 'x'.repeat(MOVEMENTS.maxBytes - 60) }) };
  const { movements } = clean({ density: { from: 0, to: 1, curve: {} }, direction: { from: 0, to: 1, curve: {} } }, big);
  assert.deepEqual(Object.keys(movements), ['density']);
  assert.ok(JSON.stringify(movements).length <= MOVEMENTS.maxBytes);
});
