/**
 * Contract 0.5's double presets: two whole presets in one file and how they mix, for packages whose sdk range reaches 0.5.
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePackage } from '../index.js';
import { DOUBLE_PATTERNS } from '../contract.js';
import { checkPreset } from '../rules-presets.js';
import { applyOps, kinds, loadFixture, text } from './helpers.js';

const FILE = 'presets/ember-drift.json';
const pack = () => loadFixture('vendor-preset-pack');
const single = () => JSON.parse(text(pack().files.find((f) => f.path === FILE).content));
const mix = (more = {}) => ({ pattern: 'circle', progress: 0.45, direction: -1, random: [0, 0.25, 0.5, 0.75, 1], ...more });
const double = (more = {}) => ({ double: mix(), presets: [single(), single()], ...more });
const reasons = (value, options) => checkPreset(value, FILE, options).map((f) => f.message.replace(`${FILE} `, '').replace(`${FILE}, `, ''));

test('a double preset passes with every pattern', () => {
  for (const pattern of DOUBLE_PATTERNS) assert.deepEqual(checkPreset(double({ double: mix({ pattern }) }), FILE), [], pattern);
});

test('a double preset needs a package that declares contract 0.5', () => {
  assert.deepEqual(reasons(double(), { doubles: false }), ['is a double preset, which needs a package that declares contract 0.5 or later.']);
  const withDouble = (sdk) => {
    const fixture = pack();
    const changed = applyOps(fixture, [{ op: 'set', path: ['sdk'], value: sdk }]);
    const files = changed.files.map((f) => (f.path === FILE ? { ...f, content: new TextEncoder().encode(JSON.stringify(double())) } : f));
    return validatePackage(changed.manifest, files, fixture.options);
  };
  assert.deepEqual(withDouble('^0.5.0').failures, []);
  assert.deepEqual(kinds(withDouble('^0.4.0')), ['preset-format-invalid']);
});

test('a malformed mix is refused with its reason', () => {
  const check = (more) => reasons(double({ double: mix(more) }));
  assert.match(check({ pattern: 'swirl' })[0], /^has a double\.pattern that is not one of uniform, wipe, /);
  assert.deepEqual(check({ progress: 1.2 }), ['has a double.progress that is not a number from 0 to 1.']);
  assert.deepEqual(check({ direction: 0 }), ['has a double.direction other than 1 or -1.']);
  assert.deepEqual(check({ random: [0, 1] }), ['has a double.random that is not a list of 5 numbers from 0 to 1.']);
  assert.deepEqual(check({ speed: 1 }), ['has the field "double.speed", which a double preset does not define.']);
  assert.deepEqual(reasons(double({ double: 'circle' })), ['has a "double" that is not an object.']);
});

test('it holds exactly two presets and nothing beside them', () => {
  assert.deepEqual(reasons(double({ presets: [single()] })), ['is a double preset that does not hold exactly two presets.']);
  assert.deepEqual(reasons(double({ presets: undefined })), ['is a double preset that does not hold exactly two presets.']);
  assert.deepEqual(reasons({ ...double(), warp: '' }), ['has the field "warp", which a double preset does not define.']);
});

test('each half follows the rules of a lone preset, and says which half failed', () => {
  const { comp, ...noComp } = single();
  assert.equal(typeof comp, 'string');
  assert.deepEqual(reasons(double({ presets: [single(), noComp] })), ['preset 2, is missing the field "comp".']);
  assert.deepEqual(reasons(double({ presets: [double(), single()] })), ['preset 1, is itself a double preset.']);
  assert.deepEqual(reasons(double({ presets: [{ ...single(), sprites: [] }, single()] })), ['preset 1, has sprites, which a double preset may not carry.']);
  const javascript = checkPreset(double({ presets: [single(), { ...single(), useJS: true }] }), FILE);
  assert.deepEqual(kinds({ failures: javascript }), ['preset-javascript']);
  assert.equal(javascript[0].file, FILE);
});
