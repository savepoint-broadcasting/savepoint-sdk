/**
 * Contract 0.7: track layouts. A bundled first-party package may name one of SavePoint's own 2D renderers
 * (canvas2d-builtin), and butterchurn-eel may appear on track-components, where the host bakes it before the track
 * airs. Packages written for 0.2 to 0.6 still load.
 *
 * Run: node --test packages/validate/__tests__/contract-07.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTRACT_VERSION, ENGINES, FORMATS, TRACK_COMPONENT_MODES, TRACK_LAYOUTS_SINCE, validateManifest, validatePackage,
} from '../index.js';
import { applyOps, kinds, loadFixture } from './helpers.js';

const ELEMENT = ['elements', 0];

/** Validate a fixture after applying ops, with the fixture's own options. */
function run(name, ops = []) {
  const fixture = loadFixture(name);
  const changed = applyOps(fixture, ops);
  return validatePackage(changed.manifest, changed.files, fixture.options);
}

/** The bundled visualizer placed on track layouts as well as the studio, written for contract 0.7. */
const onTrackLayouts = (more = []) => run('bundled-visualizer', [
  { op: 'set', path: ['sdk'], value: '^0.7.0' },
  { op: 'set', path: [...ELEMENT, 'surfaces'], value: ['studio-source', 'track-components'] },
  ...more,
]);

test('the contract is 0.7, and it knows the canvas2d engine and two ways of drawing on track layouts', () => {
  assert.equal(CONTRACT_VERSION, '0.7');
  assert.equal(TRACK_LAYOUTS_SINCE, '0.7.0');
  assert.deepEqual([...TRACK_COMPONENT_MODES], ['chunked', 'baked']);
  assert.equal(ENGINES.butterchurn, 3);
  assert.equal(ENGINES.canvas2d, 1);
  assert.equal(FORMATS['butterchurn-eel'].trackComponents, 'baked');
  assert.equal(FORMATS['canvas2d-builtin'].trackComponents, 'chunked');
  assert.equal(FORMATS['canvas2d-builtin'].bundledOnly, true);
  assert.equal(FORMATS['canvas2d-builtin'].extension, null);
});

test('a bundled first-party element drawn by a SavePoint renderer loads', () => {
  assert.deepEqual(run('bundled-track-element').failures, []);
});

test('butterchurn-eel is baked on track layouts from 0.7, so a sequential state and waveform audio are allowed', () => {
  const result = onTrackLayouts();
  assert.deepEqual(result.failures, []);
  const element = loadFixture('bundled-visualizer').manifest.elements[0];
  assert.equal(element.state, 'sequential', 'the fixture keeps its sequential state');
  assert.ok(element.inputs.audio.includes('waveform'), 'and its waveform input');
});

test('a baked element on track layouts still cannot output audio', () => {
  const result = onTrackLayouts([{ op: 'set', path: [...ELEMENT, 'outputs'], value: ['audio'] }]);
  assert.deepEqual(kinds(result), ['output-not-allowed']);
});

test('before 0.7, butterchurn-eel on track layouts is refused with the way forward', () => {
  const result = run('bundled-visualizer', [{ op: 'set', path: [...ELEMENT, 'surfaces'], value: ['studio-source', 'track-components'] }]);
  assert.deepEqual(kinds(result), ['surface-not-allowed']);
  assert.match(result.failures[0].message, /from contract 0\.7, which bakes it before the track airs/);
});

test('a renderer name is lower case with hyphens, as the host names its renderers', () => {
  const manifest = loadFixture('bundled-track-element').manifest;
  for (const renderer of ['Title-Card', 'title_card', '-title', '', 'a'.repeat(49)]) {
    const changed = structuredClone(manifest);
    changed.elements[0].runtime.renderer = renderer;
    assert.ok(!validateManifest(changed, { bundled: true }).ok, renderer);
  }
  const ok = structuredClone(manifest);
  ok.elements[0].runtime.renderer = 'audio-waveform-visualizer';
  assert.deepEqual(validateManifest(ok, { bundled: true }).failures, []);
});

test('the built-in format refuses a data file and explains why it is first-party only', () => {
  const withMain = structuredClone(loadFixture('bundled-track-element').manifest);
  withMain.elements[0].runtime.main = 'title-card.json';
  assert.ok(kinds(validateManifest(withMain, { bundled: true })).includes('field-not-allowed'));
  const unbundled = validateManifest(loadFixture('bundled-track-element').manifest, { signed: true });
  assert.deepEqual(unbundled.failures.map((f) => `${f.kind} ${f.path}`), [
    'first-party-only elements[0].runtime.format', 'first-party-only elements[1].runtime.format',
  ], 'once per built-in element, and the media source passes for a signed first-party package');
  assert.match(unbundled.failures[0].message, /draws with a renderer built into SavePoint/);
});
