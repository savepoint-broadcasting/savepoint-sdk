/**
 * Offer text (contract 0.3): an element whose watermark the store removes may carry element.<local>.offer, a title
 * and a body the host shows with its own button. The body alone may hold the token {{minutes}}; every other text, and
 * every other token, stays refused. English carries the pair; a translation falls back to it. Contract 0.3 still reads
 * a package written for 0.2, which may carry no offer.
 *
 * Run: node --test packages/validate/__tests__/strings-offer.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CONTRACT_SEMVER, OFFER_BODY_TOKEN, READS_EARLIER, stringKeys, validatePackage, validateStrings } from '../index.js';
import { applyOps, kinds, loadFixture, text } from './helpers.js';

const visualizer = () => loadFixture('bundled-visualizer');
const OFFER = ['element', 'reactive', 'offer'];
const KEY = 'element.reactive.offer';

function packageWith(ops, fixture = visualizer()) {
  const changed = applyOps(fixture, ops);
  return validatePackage(changed.manifest, changed.files, fixture.options);
}

const setString = (file, keys, value) => ({ op: 'setJson', file: `strings/${file}.json`, path: keys, value });
const deleteString = (file, keys) => ({ op: 'deleteJson', file: `strings/${file}.json`, path: keys });
const at = (result, kind) => result.failures.filter((f) => f.kind === kind).map((f) => f.path);

test('the token is {{minutes}} and the contract is 0.7', () => {
  assert.equal(OFFER_BODY_TOKEN, '{{minutes}}');
  assert.equal(CONTRACT_SEMVER, '0.7.0');
});

test('an offer passes in English and in a translation, with {{minutes}} any number of times', () => {
  const result = packageWith([
    setString('en', [...OFFER, 'body'], 'Free with a mark every {{minutes}} minutes. Buy Example Pro; {{minutes}} minutes is the interval.{{minutes}}'),
    setString('es', [...OFFER, 'body'], 'Gratis con una marca cada {{minutes}} minutos.'),
  ]);
  assert.deepEqual(result.failures, []);
});

test('an offer is optional, and a translation may hold either half of it', () => {
  assert.deepEqual(packageWith([deleteString('en', OFFER), deleteString('es', OFFER)]).failures, []);
  assert.deepEqual(packageWith([deleteString('es', [...OFFER, 'body'])]).failures, []);
  assert.deepEqual(packageWith([deleteString('es', [...OFFER, 'title'])]).failures, []);
});

test('stringKeys lists the offer as allowed, never as required', () => {
  const keys = stringKeys(visualizer().manifest);
  assert.ok(keys.allowed.includes(`${KEY}.title`) && keys.allowed.includes(`${KEY}.body`));
  assert.ok(!keys.required.some((key) => key.includes('.offer.')));
  const pack = stringKeys(loadFixture('vendor-preset-pack').manifest);
  assert.ok(!pack.allowed.some((key) => key.includes('.offer.')), 'a preset pack has no watermark, so no offer');
});

test('{{minutes}} is refused everywhere but offer.body', () => {
  const places = [
    [...OFFER, 'title'],
    ['element', 'reactive', 'name'],
    ['element', 'reactive', 'description'],
    ['element', 'reactive', 'params', 'preset', 'label'],
    ['element', 'reactive', 'params', 'preset', 'help'],
    ['element', 'reactive', 'params', 'order', 'options', 'random'],
    ['element', 'reactive', 'groups', 'presets'],
    ['element', 'reactive', 'actions', 'hold'],
    ['element', 'reactive', 'presets', 'slow'],
    ['package', 'name'],
    ['package', 'description'],
    ['package', 'fulfilment', 'instructions'],
  ];
  for (const keys of places) {
    const result = packageWith([setString('en', keys, `Every ${OFFER_BODY_TOKEN} minutes`)]);
    assert.deepEqual(at(result, 'strings-markup'), [keys.join('.')], `${keys.join('.')} refuses the token`);
  }
  const translated = packageWith([setString('es', [...OFFER, 'title'], 'Cada {{minutes}} minutos')]);
  assert.deepEqual(at(translated, 'strings-markup'), [`${KEY}.title`], 'a translation is held to the same rule');
});

test('any other token, markup or control character in offer.body is refused', () => {
  const bodies = [
    'Every {{ minutes }} minutes',
    'Every {{minutes} minutes',
    'Every {{Minutes}} minutes',
    'Every {{count}} minutes',
    'Every {{minutes, number}} minutes',
    'Every {{- minutes}} minutes',
    'Every {{minutes}} minutes {{',
    'Every {{minutes}} minutes, says $t(other)',
    'Buy <b>Example Pro</b> every {{minutes}} minutes',
    'Every {{minutes}} minutes\u0007',
  ];
  for (const body of bodies) {
    for (const locale of ['en', 'es']) {
      const result = packageWith([setString(locale, [...OFFER, 'body'], body)]);
      assert.deepEqual(at(result, 'strings-markup'), [`${KEY}.body`], `${locale}: ${JSON.stringify(body)} is refused`);
    }
  }
  const other = packageWith([setString('en', [...OFFER, 'body'], 'Every {{count}} minutes')]);
  assert.match(other.failures[0].message, /other than \{\{minutes\}\}/, 'the message names the one token allowed');
});

test('offer title and body have the strings limits: 1 to 120 and 1 to 2000 characters', () => {
  assert.deepEqual(packageWith([setString('en', [...OFFER, 'title'], 'T'.repeat(120))]).failures, []);
  assert.deepEqual(at(packageWith([setString('en', [...OFFER, 'title'], 'T'.repeat(121))]), 'field-length'), [`${KEY}.title`]);
  assert.deepEqual(at(packageWith([setString('en', [...OFFER, 'title'], '')]), 'field-length'), [`${KEY}.title`]);
  assert.deepEqual(at(packageWith([setString('es', [...OFFER, 'title'], 'T'.repeat(121))]), 'field-length'), [`${KEY}.title`]);
  assert.deepEqual(at(packageWith([setString('en', [...OFFER, 'title'], '   ')]), 'strings-empty'), [`${KEY}.title`]);
  const body = `${'B'.repeat(1989)}{{minutes}}`;
  assert.equal(body.length, 2000);
  assert.deepEqual(packageWith([setString('en', [...OFFER, 'body'], body)]).failures, []);
  assert.deepEqual(at(packageWith([setString('en', [...OFFER, 'body'], `${body}B`)]), 'field-length'), [`${KEY}.body`]);
});

test('English carries the offer as a pair, and a translation cannot add one English lacks', () => {
  const titleOnly = packageWith([deleteString('en', [...OFFER, 'body']), deleteString('es', [...OFFER, 'body'])]);
  assert.deepEqual(at(titleOnly, 'strings-key-missing'), [`${KEY}.body`]);
  const bodyOnly = packageWith([deleteString('en', [...OFFER, 'title']), deleteString('es', [...OFFER, 'title'])]);
  assert.deepEqual(at(bodyOnly, 'strings-key-missing'), [`${KEY}.title`]);
  const translationOnly = packageWith([deleteString('en', OFFER)]);
  assert.deepEqual(at(translationOnly, 'strings-key-unknown').sort(), [`${KEY}.body`, `${KEY}.title`]);
});

test('an offer cannot label or point the button, or carry anything but its title and body', () => {
  for (const field of ['button', 'url', 'link', 'price', 'label']) {
    const result = packageWith([setString('en', [...OFFER, field], 'Buy now')]);
    assert.ok(kinds(result).includes('field-unknown'), `${field} is refused`);
  }
});

test('only an element whose watermark the store removes takes an offer', () => {
  const noWatermark = packageWith([
    { op: 'set', path: ['elements', 0, 'watermark'], value: { applies: false } },
    { op: 'removeFile', file: 'elements/reactive/mark.png' },
  ]);
  assert.deepEqual(at(noWatermark, 'strings-key-unknown').sort(), [`${KEY}.body`, `${KEY}.body`, `${KEY}.title`, `${KEY}.title`]);
  const titleMark = packageWith([
    { op: 'set', path: ['elements', 0, 'watermark'], value: { applies: true, removedBy: 'watermark_off', mark: 'element-title' } },
    { op: 'removeFile', file: 'elements/reactive/mark.png' },
  ]);
  assert.deepEqual(titleMark.failures, [], 'any mark the store removes may carry an offer');
});

test('validateStrings applies the same offer rules', () => {
  const fixture = visualizer();
  const read = (locale) => JSON.parse(text(fixture.files.find((f) => f.path === `strings/${locale}.json`).content));
  const en = read('en');
  assert.deepEqual(validateStrings(fixture.manifest, { en, es: read('es') }, fixture.options).failures, []);
  en.element.reactive.offer.title = 'Every {{minutes}} minutes';
  assert.deepEqual(at(validateStrings(fixture.manifest, { en }, fixture.options), 'strings-markup'), [`${KEY}.title`]);
});

test('a package written for contract 0.2 to 0.6 still loads, since 0.3 to 0.7 only add', () => {
  assert.deepEqual(READS_EARLIER, ['0.6.0', '0.5.0', '0.4.0', '0.3.0', '0.2.0']);
  const withoutOffer = (sdk) => packageWith([{ op: 'set', path: ['sdk'], value: sdk }, deleteString('en', OFFER), deleteString('es', OFFER)]);
  for (const sdk of ['^0.2.0', '~0.2.0', '0.2.0', '^0.3.0', '~0.3.0', '0.3.0', '^0.4.0', '~0.4.0', '0.4.0', '^0.5.0', '~0.5.0', '0.5.0', '^0.6.0', '~0.6.0', '0.6.0', '^0.7.0', '~0.7.0', '0.7.0']) {
    assert.deepEqual(withoutOffer(sdk).failures, [], sdk);
  }
  const pack = loadFixture('vendor-preset-pack');
  assert.deepEqual(packageWith([{ op: 'set', path: ['sdk'], value: '^0.2.0' }], pack).failures, [], 'a preset pack written for 0.2');
});

test('a contract older than 0.2, or newer than 0.7, is still refused', () => {
  for (const sdk of ['^0.1.0', '~0.1.0', '0.1.0']) {
    const result = packageWith([{ op: 'set', path: ['sdk'], value: sdk }, deleteString('en', OFFER), deleteString('es', OFFER)]);
    assert.deepEqual(kinds(result), ['sdk-older-contract'], sdk);
    assert.match(result.failures[0].message, /older contract than 0\.7/);
  }
  assert.deepEqual(kinds(packageWith([{ op: 'set', path: ['sdk'], value: '^0.8.0' }])), ['sdk-newer-contract']);
});

test('a package written for contract 0.2 cannot carry an offer: its sdk must reach 0.3', () => {
  const result = packageWith([{ op: 'set', path: ['sdk'], value: '^0.2.0' }]);
  assert.deepEqual(at(result, 'strings-key-unknown').sort(), [`${KEY}.body`, `${KEY}.body`, `${KEY}.title`, `${KEY}.title`]);
  assert.deepEqual(kinds(result).filter((kind) => kind !== 'strings-key-unknown'), [], 'and nothing else');
  assert.match(result.failures[0].message, /sdk "\^0\.2\.0" is for a contract before offer text\. Set sdk to \^0\.7\.0/);
  const keys = stringKeys(applyOps(visualizer(), [{ op: 'set', path: ['sdk'], value: '^0.2.0' }]).manifest);
  assert.ok(!keys.allowed.some((key) => key.includes('.offer.')), 'stringKeys leaves the offer out too');
});
