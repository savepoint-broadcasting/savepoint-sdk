/**
 * Contract 0.7's other settings additions: an asset drawn from the host's font library, the stepper hint on an asset,
 * and hyphens in enum values. Each needs a package whose sdk range reaches 0.7.
 *
 * Run: node --test packages/validate/__tests__/settings-fonts-enums.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateManifest, validateStrings } from '../index.js';
import { kinds, loadFixture } from './helpers.js';

const manifest = () => structuredClone(loadFixture('bundled-track-element').manifest);
const card = (m) => m.elements[0].settings.parameters;
const param = (m, id) => card(m).find((p) => p.id === id);

test('a font picker that steps through the host font library, and hyphenated enum values, load in a 0.7 package', () => {
  const m = manifest();
  assert.equal(param(m, 'font_family').source, 'fonts');
  assert.equal(param(m, 'font_family').hint, 'stepper');
  assert.ok(param(m, 'easing').values.includes('ease-in-out'));
  assert.deepEqual(validateManifest(m, { bundled: true }).failures, []);
});

test('the font library is open to every publisher, unlike the media library', () => {
  const m = manifest();
  m.id = 'com.example.track';
  m.publisher = 'com.example';
  m.elements.forEach((element) => { element.id = element.id.replace('fm.savepoint.example-track', 'com.example.track'); });
  const sources = validateManifest(m, { bundled: true }).failures.filter((f) => f.path.endsWith('.source')).map((f) => f.path);
  assert.deepEqual(sources, ['elements[1].settings.parameters[0].source'], 'only the media source is refused');
});

test('before 0.7 the font source, the asset stepper and hyphenated values are each refused', () => {
  const m = manifest();
  m.sdk = '^0.6.0';
  const paths = validateManifest(m, { bundled: true }).failures.filter((f) => f.kind === 'field-not-allowed').map((f) => f.path);
  for (const expected of ['elements[0].settings.parameters[3].source', 'elements[0].settings.parameters[3].hint', 'elements[0].settings.parameters[4].values']) {
    assert.ok(paths.includes(expected), `${expected} in ${paths.join(', ')}`);
  }
});

test('an enum value may hold hyphens but not capitals, spaces or a leading hyphen', () => {
  for (const value of ['Ease-In', 'ease in', '-ease']) {
    const m = manifest();
    param(m, 'easing').values = ['linear', value];
    assert.ok(!validateManifest(m, { bundled: true }).ok, value);
  }
});

test('option labels are keyed by the hyphenated value in a strings file', () => {
  const fixture = loadFixture('bundled-track-element');
  const en = JSON.parse(new TextDecoder().decode(fixture.files.find((f) => f.path === 'strings/en.json').content));
  assert.equal(en.element['title-card'].params.easing.options['ease-in-out'], 'Ease in and out');
  assert.deepEqual(validateStrings(fixture.manifest, { en }, fixture.options).failures, []);
  delete en.element['title-card'].params.easing.options['ease-in'];
  assert.ok(kinds(validateStrings(fixture.manifest, { en }, fixture.options)).length > 0, 'a missing option label is refused');
});
