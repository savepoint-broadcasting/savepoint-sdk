/**
 * How a package is sold (`rights.entitlement.sold`, contract 0.7, SDK 0.11.0): free, a free version whose watermark a
 * purchase lifts, or premium only. The field is optional, a package without it still loads, and it must agree with the
 * package's watermarks.
 *
 * Run: node --test packages/validate/__tests__/how-sold.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTRACT_VERSION, SOLD, SOLD_SINCE, validatePackage } from '../index.js';
import { applyOps, kinds, loadFixture } from './helpers.js';

const set = (path, value) => ({ op: 'set', path, value });
const WATERMARK = ['elements', 0, 'watermark'];
const noOffer = (locale) => ({ op: 'deleteJson', file: `strings/${locale}.json`, path: ['element', 'reactive', 'offer'] });
/** No watermark, and so no offer text: an offer belongs to a watermark the store lifts. */
const NO_MARK = [set(WATERMARK, { applies: false }), { op: 'removeFile', file: 'elements/reactive/mark.png' }, noOffer('en'), noOffer('es')];

/** The bundled visualizer, whose watermark a purchase lifts, written for contract 0.7 and sold as `sold`. */
function sold(value, more = [], sdk = '^0.7.0') {
  const fixture = loadFixture('bundled-visualizer');
  const changed = applyOps(fixture, [set(['sdk'], sdk), set(['rights', 'entitlement', 'sold'], value), ...more]);
  return validatePackage(changed.manifest, changed.files, fixture.options);
}

test('the first three ways a package is sold, in the contract that added them', () => {
  assert.deepEqual(SOLD.slice(0, 3), ['free', 'free-version', 'premium-only']);
  assert.equal(SOLD_SINCE, '0.7.0');
  assert.equal(CONTRACT_VERSION, '0.7', 'the field adds to 0.7, so a package written for ^0.7.0 is read as before');
});

test('each value loads on a package whose watermark agrees with it', () => {
  assert.deepEqual(sold('free-version').failures, []);
  assert.deepEqual(sold('premium-only', NO_MARK).failures, []);
  assert.deepEqual(sold('free', NO_MARK).failures, []);
});

test('a package that does not say how it is sold loads as before, with and without a watermark', () => {
  for (const ops of [[], NO_MARK]) {
    const fixture = loadFixture('bundled-visualizer');
    const changed = applyOps(fixture, [set(['sdk'], '^0.7.0'), ...ops]);
    assert.deepEqual(validatePackage(changed.manifest, changed.files, fixture.options).failures, []);
  }
});

test('a value that contradicts the watermark is refused, and says which element', () => {
  const premium = sold('premium-only');
  assert.deepEqual(kinds(premium), ['entitlement-fields']);
  assert.match(premium.failures[0].message, /elements\[0\]\.watermark must be/);
  assert.deepEqual(kinds(sold('free')), ['entitlement-fields']);
  assert.deepEqual(kinds(sold('free-version', NO_MARK)), ['entitlement-fields']);
});

test('the field needs contract 0.7 and one of its three values', () => {
  assert.deepEqual(kinds(sold('free-version', [], '^0.6.0')), ['field-not-allowed']);
  assert.deepEqual(kinds(sold('rented')), ['field-value']);
});
