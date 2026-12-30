/**
 * SDK 0.14.0, in contract 0.7: SavePoint's own WebGL 2 renderers (webgl2-builtin), a package that comes with the Broadcast
 * Pass, and up to 96 settings, in groups with a switch. The refusals are in conformance/contract-0/invalid.json.
 *
 * Run: node --test packages/validate/__tests__/webgl2-builtin.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTRACT_VERSION, ENGINES, FORMATS, SOLD, validateManifest, validatePackage } from '../index.js';
import { applyOps, bytes, kinds, loadFixture, text } from './helpers.js';

/** The overlay fixture with this many density settings beside its switch and its action. */
function withDensities(count) {
  const fixture = loadFixture('bundled-overlay');
  const numbers = Array.from({ length: count }, (_, i) => ({ id: `density_${i}`, type: 'float', default: 0.5, min: 0, max: 1, step: 0.01, group: 'rain' }));
  const strings = JSON.parse(text(fixture.files.find((file) => file.path === 'strings/en.json').content));
  for (const { id } of numbers) strings.element.rain.params[id] = { label: 'Density' };
  assert.equal(fixture.manifest.elements[0].settings.groups[0].switch, 'rain_on');
  const [on, density, burst] = fixture.manifest.elements[0].settings.parameters;
  const changed = applyOps(fixture, [{ op: 'set', path: ['elements', 0, 'settings', 'parameters'], value: [on, density, ...numbers, burst] }]);
  changed.files.find((file) => file.path === 'strings/en.json').content = bytes(JSON.stringify(strings));
  return validatePackage(changed.manifest, changed.files, fixture.options);
}

test('it is an addition to 0.7: the contract keeps its number, and the older formats keep theirs', () => {
  assert.equal(CONTRACT_VERSION, '0.7');
  assert.deepEqual({ ...ENGINES }, { butterchurn: 3, canvas2d: 1, webgl2: 1 });
  assert.deepEqual([...SOLD], ['free', 'free-version', 'premium-only', 'broadcast-pass']);
  assert.deepEqual({ ...FORMATS['webgl2-builtin'], kinds: [...FORMATS['webgl2-builtin'].kinds] }, {
    tier: 1, engine: 'webgl2@1', kinds: ['visualizer', 'animation', 'overlay'], graphics: 'webgl2', extension: null, presets: false, trackComponents: 'baked', bundledOnly: true, movesSettings: true,
  });
});

test('frames that follow one another and the track\'s own waveform are allowed on track layouts, as the format is baked there', () => {
  const { manifest, files, options } = loadFixture('bundled-overlay');
  assert.deepEqual([manifest.elements[0].state, manifest.elements[0].surfaces, manifest.elements[0].inputs.audio], ['sequential', ['studio-source', 'track-components'], ['waveform']]);
  assert.deepEqual(validatePackage(manifest, files, options).failures, []);
});

test('an element may have 96 settings, its actions among them, and no more', () => {
  assert.deepEqual(withDensities(93).failures, []);
  assert.ok(kinds(withDensities(94)).length > 0);
});

test('a package for an earlier contract may not give a group a switch', () => {
  const { manifest, options } = loadFixture('bundled-visualizer');
  const { settings } = manifest.elements[0];
  settings.parameters = settings.parameters.map((p) => (p.id === 'quality' ? { id: 'quality', type: 'bool', group: 'motion', default: true } : p));
  settings.groups = settings.groups.map((g) => (g.id === 'motion' ? { ...g, switch: 'quality' } : g));
  const under = (sdk) => validateManifest({ ...manifest, sdk }, options).failures.map((f) => [f.kind, f.path]);
  assert.deepEqual(under('^0.6.0'), [['field-not-allowed', 'elements[0].settings.groups[1].switch']]);
  assert.deepEqual(under('^0.7.0'), []);
});
