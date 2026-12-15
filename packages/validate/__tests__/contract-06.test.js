/**
 * Contract 0.6: a first-party package may arrive signed instead of bundled, and an element-title watermark may carry its
 * own words and timing (watermark.title). A package written for 0.2 to 0.5 still loads and may carry no title.
 *
 * Run: node --test packages/validate/__tests__/contract-06.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARCHIVE, CONTRACT_VERSION, WATERMARK_TITLE_LIMITS, validatePackage } from '../index.js';
import { applyOps, kinds, loadFixture } from './helpers.js';

const visualizer = () => loadFixture('bundled-visualizer');
const WATERMARK = ['elements', 0, 'watermark'];
const TITLE = { text: 'Example Title', firstDelaySeconds: 60, intervalSeconds: 1800 };

/** The visualizer fixture with an element-title watermark, written for contract 0.6 unless `sdk` says otherwise. */
function titled(title, { sdk = '^0.6.0', options } = {}) {
  const fixture = visualizer();
  const ops = [
    { op: 'set', path: ['sdk'], value: sdk },
    { op: 'set', path: WATERMARK, value: { applies: true, removedBy: 'watermark_off', mark: 'element-title', ...(title ? { title } : {}) } },
    { op: 'removeFile', file: 'elements/reactive/mark.png' },
  ];
  const changed = applyOps(fixture, ops);
  return validatePackage(changed.manifest, changed.files, { ...fixture.options, ...options });
}

test('the contract is 0.6 and the archive is a .element with checksums.json at its root', () => {
  assert.equal(CONTRACT_VERSION, '0.6');
  assert.deepEqual({ ...ARCHIVE }, { extension: '.element', checksums: 'checksums.json', algorithm: 'sha256' });
});

test('fm.savepoint loads when the package is bundled or signed, and is refused when it is neither', () => {
  const fixture = visualizer();
  const run = (options) => kinds(validatePackage(fixture.manifest, fixture.files, options));
  assert.deepEqual(run({ bundled: true }), []);
  assert.deepEqual(run({ signed: true }), []);
  assert.deepEqual(run({ bundled: false, signed: false }), ['namespace-reserved']);
  assert.deepEqual(run({}), ['namespace-reserved']);
  assert.match(validatePackage(fixture.manifest, fixture.files, {}).failures[0].message, /reserved for packages SavePoint ships or signs/);
});

test('signed changes nothing for another publisher, and the option must be a known name', () => {
  const fixture = loadFixture('vendor-preset-pack');
  assert.deepEqual(kinds(validatePackage(fixture.manifest, fixture.files, { signed: true })), []);
  assert.throws(() => validatePackage(fixture.manifest, fixture.files, { sign: true }), /Unknown validator option: sign/);
});

test('an element-title watermark may carry a title in a 0.6 package, and may still go without one', () => {
  assert.deepEqual(kinds(titled(TITLE)), []);
  assert.deepEqual(kinds(titled(undefined)), []);
  assert.deepEqual(kinds(titled({ text: 'A', firstDelaySeconds: 0, intervalSeconds: 60 })), [], 'the lowest values');
  const longest = { text: 'x'.repeat(WATERMARK_TITLE_LIMITS.maxTextLength), firstDelaySeconds: 3600, intervalSeconds: 86400 };
  assert.deepEqual(kinds(titled(longest)), [], 'the highest values');
});

test('a title outside its limits, or with an unknown field, is refused by the schema', () => {
  const cases = [
    [{ ...TITLE, text: '' }, 'field-length'],
    [{ ...TITLE, text: 'x'.repeat(41) }, 'field-length'],
    [{ ...TITLE, firstDelaySeconds: -1 }, 'field-range'],
    [{ ...TITLE, firstDelaySeconds: 3601 }, 'field-range'],
    [{ ...TITLE, intervalSeconds: 59 }, 'field-range'],
    [{ ...TITLE, intervalSeconds: 86401 }, 'field-range'],
    [{ ...TITLE, intervalSeconds: 90.5 }, 'field-type'],
    [{ ...TITLE, colour: 'red' }, 'field-unknown'],
    [{ text: 'Example Title', intervalSeconds: 1800 }, 'field-missing'],
  ];
  for (const [title, kind] of cases) assert.deepEqual(kinds(titled(title)), [kind], JSON.stringify(title));
});

test('a title is drawn on one line as plain text', () => {
  for (const text of [' Padded', 'Padded ', 'Two\nlines', 'A <b>bold</b> title', 'Tab\there']) {
    const result = titled({ ...TITLE, text });
    assert.deepEqual(kinds(result), ['field-form'], JSON.stringify(text));
    assert.equal(result.failures[0].path, 'elements[0].watermark.title.text');
  }
});

test('a title needs contract 0.6, and belongs only to an element-title mark that applies', () => {
  for (const sdk of ['^0.5.0', '~0.4.0', '0.2.0']) {
    const result = titled(TITLE, { sdk });
    assert.deepEqual(kinds(result), ['field-not-allowed'], sdk);
    assert.match(result.failures[0].message, /needs a package that declares contract 0\.6 or later/);
  }
  const onPng = applyOps(visualizer(), [{ op: 'set', path: [...WATERMARK, 'title'], value: TITLE }, { op: 'set', path: ['sdk'], value: '^0.6.0' }]);
  assert.deepEqual(kinds(validatePackage(onPng.manifest, onPng.files, { bundled: true })), ['field-not-allowed'], 'a PNG mark');
  const off = applyOps(visualizer(), [{ op: 'set', path: WATERMARK, value: { applies: false, title: TITLE } }, { op: 'set', path: ['sdk'], value: '^0.6.0' },
    { op: 'removeFile', file: 'elements/reactive/mark.png' }]);
  assert.ok(kinds(validatePackage(off.manifest, off.files, { bundled: true })).includes('field-not-allowed'), 'a watermark that does not apply');
});
