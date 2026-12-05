/**
 * Contract 0.4's extended presets: up to 16 shapes and 16 waves, and preset sprites with their images, for packages
 * whose sdk range reaches 0.4. Packages written for 0.2 or 0.3 keep the 4-and-4 shape and carry no sprites.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePackage, validatePresetFile } from '../index.js';
import { checkPreset } from '../rules-presets.js';
import { applyOps, kinds, loadFixture, makePng, text } from './helpers.js';

const PRESET = 'presets/ember-drift.json';
const pack = () => loadFixture('vendor-preset-pack');
const preset = () => JSON.parse(text(pack().files.find((f) => f.path === PRESET).content));

const pad = (list, count) => {
  const out = list.slice(0, count);
  while (out.length < count) out.push(structuredClone(list[out.length % list.length]));
  return out;
};
const withCounts = (count) => ({ ...preset(), shapes: pad(preset().shapes, count), waves: pad(preset().waves, count) });
const sprite = (extra = {}) => ({
  image: 'triangle',
  baseVals: { x: 0.5, y: 0.5, sx: 0.4, sy: 0.4, blendmode: 4, burn: 1 },
  init_eqs_eel: '',
  frame_eqs_eel: 'rot = time * 0.5;',
  ...extra,
});
const reasons = (failures) => failures.map((f) => f.message.replace(/^\S+ /, ''));

function packageWith(ops) {
  const fixture = pack();
  const changed = applyOps(fixture, ops);
  return validatePackage(changed.manifest, changed.files, fixture.options);
}

test('4 shapes and waves pass with or without the extension', () => {
  assert.deepEqual(checkPreset(withCounts(4), PRESET, { extended: false }), []);
  assert.deepEqual(checkPreset(withCounts(4), PRESET), []);
});

test('16 shapes and waves pass for contract 0.4, and are refused for a package written for an earlier one', () => {
  assert.deepEqual(checkPreset(withCounts(16), PRESET), []);
  assert.deepEqual(reasons(checkPreset(withCounts(16), PRESET, { extended: false })), ['must have exactly 4 shapes.', 'must have exactly 4 waves.']);
});

test('fewer than 4 or more than 16 shapes or waves are refused', () => {
  assert.deepEqual(reasons(checkPreset(withCounts(17), PRESET)), ['must have from 4 to 16 shapes.', 'must have from 4 to 16 waves.']);
  assert.deepEqual(reasons(checkPreset(withCounts(3), PRESET)), ['must have from 4 to 16 shapes.', 'must have from 4 to 16 waves.']);
});

test('a sprite with an image, base values, code, a colour key and extras passes', () => {
  const s = sprite({ colorkey: 0x000000, extras: { SpriteLayer: 1, SpriteSpeed: 0.9, SpriteName: 'sprites/triangle.png' } });
  assert.deepEqual(checkPreset({ ...preset(), sprites: [s] }, PRESET), []);
  assert.equal(validatePresetFile({ ...preset(), sprites: [s] }).ok, true);
});

test('sprites need a package that declares contract 0.4', () => {
  assert.deepEqual(reasons(checkPreset({ ...preset(), sprites: [sprite()] }, PRESET, { extended: false })),
    ['has "sprites", which needs a package that declares contract 0.4 or later.']);
});

test('a malformed sprite is refused with its reason', () => {
  const check = (s) => reasons(checkPreset({ ...preset(), sprites: [s] }, PRESET));
  const { image, ...noImage } = sprite();
  assert.ok(image);
  assert.deepEqual(check(noImage), ['is missing sprites[0].image.']);
  assert.deepEqual(check(sprite({ image: '../escape' })), ['has sprites[0].image that is not a plain image name.']);
  assert.deepEqual(check(sprite({ colorkey: 0x1000000 })), ['has sprites[0].colorkey that is not an RGB colour number from 0 to 16777215.']);
  assert.deepEqual(check(sprite({ extras: { nested: { a: 1 } } })), ['has sprites[0].extras.nested that is neither a finite number nor text of at most 256 characters.']);
  assert.deepEqual(check(sprite({ blend: 1 })), ['has the field "blend" in sprites[0], which the butterchurn-eel format does not define.']);
  assert.deepEqual(reasons(checkPreset({ ...preset(), sprites: Array.from({ length: 17 }, () => sprite()) }, PRESET)),
    ['has sprites that are not a list of at most 16.']);
});

test('a sprite carrying JavaScript is refused like any preset part', () => {
  const failures = checkPreset({ ...preset(), sprites: [sprite({ frame_eqs_str: 'a=1' })] }, PRESET);
  assert.deepEqual(kinds({ failures }), ['preset-javascript']);
  assert.match(failures[0].message, /sprites\[0\]\.frame_eqs_str/);
});

test('a package declaring ^0.4.0 may carry sprites and their images; one declaring ^0.3.0 may not', () => {
  const ops = (sdk) => [
    { op: 'set', path: ['sdk'], value: sdk },
    { op: 'set', path: ['elements', 0, 'provenance', 'sprites'], value: ['presets/sprites/triangle.png'] },
    { op: 'addFile', file: 'presets/sprites/triangle.png', png: [64, 64] },
    { op: 'setJson', file: PRESET, path: ['sprites'], value: [sprite()] },
  ];
  assert.deepEqual(packageWith(ops('^0.4.0')).failures, []);
  assert.deepEqual(kinds(packageWith(ops('^0.3.0'))), ['preset-format-invalid']);
});

test('a sprite image the manifest does not list is refused, as any unnamed file is', () => {
  const result = packageWith([
    { op: 'set', path: ['sdk'], value: '^0.4.0' },
    { op: 'addFile', file: 'presets/sprites/triangle.png', png: [64, 64] },
  ]);
  assert.deepEqual(kinds(result), ['file-not-listed']);
  assert.match(result.failures[0].message, /presets\/sprites\/triangle\.png/);
});

test('sprite images are png or jpeg only', () => {
  const result = packageWith([
    { op: 'set', path: ['sdk'], value: '^0.4.0' },
    { op: 'set', path: ['elements', 0, 'provenance', 'sprites'], value: ['presets/sprites/flame.gif'] },
    { op: 'addFile', file: 'presets/sprites/flame.gif', text: 'GIF89a' },
  ]);
  assert.ok(result.failures.some((f) => f.path.includes('provenance') || f.path === 'presets/sprites/flame.gif'));
  assert.ok(makePng(1, 1).length > 0);
});
