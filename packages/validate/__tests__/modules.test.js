/**
 * The small modules: semver ranges, path rules, globs, image headers, the plain-text rule and the preset format.
 *
 * Run: node --test packages/validate/__tests__/modules.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { parseRange, parseVersion, placeInRange } from '../semver.js';
import { caseKey, extensionOf, globToRegExp, pathProblem } from '../paths.js';
import { readImageInfo } from '../image-info.js';
import { plainTextProblem } from '../text.js';
import { LOCALES, stringKeys, validatePackage, validatePresetFile, validateStrings } from '../index.js';
import { CORPUS, bytes, kinds, loadFixture, makeJpegHeader, makePng, text } from './helpers.js';

test('semver ranges follow npm for 0.x and 1.x', () => {
  const v010 = parseVersion('0.1.0');
  assert.equal(placeInRange(v010, parseRange('^0.1.0')), 'inside');
  assert.equal(placeInRange(parseVersion('0.2.0'), parseRange('^0.1.0')), 'above');
  assert.equal(placeInRange(v010, parseRange('^0.2.0')), 'below');
  assert.equal(placeInRange(v010, parseRange('~0.1.0')), 'inside');
  assert.equal(placeInRange(v010, parseRange('0.1.0')), 'inside');
  assert.equal(placeInRange(parseVersion('0.1.1'), parseRange('0.1.0')), 'above');
  assert.equal(placeInRange(v010, parseRange('^0.0.3')), 'above');
  assert.equal(placeInRange(parseVersion('1.9.0'), parseRange('^1.4.0')), 'inside');
  assert.equal(placeInRange(parseVersion('2.0.0'), parseRange('^1.4.0')), 'above');
  for (const bad of ['>=0.1.0', '0.1', '^0.1', 'latest', '^01.0.0', '^0.1.0-beta', '*']) assert.equal(parseRange(bad), null, bad);
});

test('versions parse strictly', () => {
  assert.deepEqual(parseVersion('1.2.3-beta.1+build.5'), { major: 1, minor: 2, patch: 3, prerelease: 'beta.1' });
  assert.equal(parseVersion('1.2'), null);
  assert.equal(parseVersion('01.2.3'), null);
  assert.equal(parseVersion('v1.2.3'), null);
});

test('path rules refuse what Windows, Linux and the package rules refuse', () => {
  for (const ok of ['icon.png', 'presets/slow-tide.json', 'presets/textures/noise.png', 'terms/en.md', 'a/b c.json']) {
    assert.equal(pathProblem(ok), null, ok);
  }
  const refused = {
    '': 'is empty',
    '/etc/passwd': 'absolute',
    'C:/x.png': 'absolute',
    'presets\\a.json': 'backslash',
    'a/../b.json': '".."',
    './a.json': '"."',
    'a//b.json': 'empty folder name',
    '.git/config': 'hidden name',
    'a/b/': 'ends with a slash',
    'a/CON.json': 'reserves',
    'a/lpt1': 'reserves',
    'a/b?.json': 'Windows refuses',
    'a/file.': 'ends with a dot',
    'a/ lead.json': 'space',
    'a\u0001.json': 'control character',
    'cafe\u0301.json': 'NFC',
    [`${'x'.repeat(129)}.json`]: 'longer than 128',
    [`${'a/'.repeat(128)}x`]: 'longer than 255',
  };
  for (const [value, words] of Object.entries(refused)) assert.match(pathProblem(value) ?? '', new RegExp(words.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')), value);
});

test('case keys and extensions', () => {
  assert.equal(caseKey('Presets/A.JSON'), caseKey('presets/a.json'));
  assert.equal(extensionOf('presets/a.JSON'), '.json');
  assert.equal(extensionOf('presets/.hidden'), '');
  assert.equal(extensionOf('presets/noext'), '');
  assert.equal(extensionOf('a.tar.gz'), '.gz');
});

test('globs cross folders only with **', () => {
  assert.ok(globToRegExp('presets/**').test('presets/a/b.json'));
  assert.ok(globToRegExp('presets/**/*.png').test('presets/noise.png'));
  assert.ok(globToRegExp('presets/**/*.png').test('presets/textures/noise.png'));
  assert.ok(!globToRegExp('presets/*.png').test('presets/textures/noise.png'));
  assert.ok(globToRegExp('presets/?.json').test('presets/a.json'));
  assert.ok(!globToRegExp('presets/a+b.json').test('presets/aab.json'));
});

test('image headers give type and size', () => {
  assert.deepEqual(readImageInfo(makePng(256, 128)), { type: 'png', width: 256, height: 128 });
  assert.deepEqual(readImageInfo(makeJpegHeader(640, 360)), { type: 'jpeg', width: 640, height: 360 });
  assert.equal(readImageInfo(new TextEncoder().encode('GIF89a')), null);
  assert.equal(readImageInfo(makePng(4, 4).subarray(0, 20)), null);
  assert.equal(readImageInfo('not bytes'), null);
});

test('the plain-text rule', () => {
  assert.equal(plainTextProblem('Blend to the next preset'), null);
  assert.equal(plainTextProblem('Less < more and 3 > 2'), null);
  assert.equal(plainTextProblem('Line one\nLine two'), null);
  assert.match(plainTextProblem('<script>x</script>'), /markup/);
  assert.match(plainTextProblem('</b>'), /markup/);
  assert.match(plainTextProblem('<!-- x -->'), /markup/);
  assert.match(plainTextProblem('Hi {{name}}'), /interpolation/);
  assert.match(plainTextProblem('$t(other.key)'), /interpolation/);
  assert.match(plainTextProblem('bell\u0007'), /control/);
});

test('validatePresetFile reads text, bytes or an object', () => {
  const text = readFileSync(path.join(CORPUS, 'valid', 'vendor-preset-pack', 'presets', 'slow-tide.json'), 'utf8');
  assert.equal(validatePresetFile(text).ok, true);
  assert.equal(validatePresetFile(new TextEncoder().encode(text)).ok, true);
  assert.equal(validatePresetFile(JSON.parse(text)).ok, true);
  const preset = JSON.parse(text);
  delete preset.init_eqs_eel;
  const result = validatePresetFile(preset, 'p.json');
  assert.deepEqual(kinds(result), ['preset-format-invalid']);
  assert.match(result.failures[0].message, /could run only as JavaScript/);
  assert.deepEqual(kinds(validatePresetFile({ ...JSON.parse(text), waves: JSON.parse(text).waves.map((w, i) => (i ? w : { ...w, point_eqs_str: 'x' })) })), ['preset-javascript']);
  assert.deepEqual(kinds(validatePresetFile({ ...JSON.parse(text), version: 3 })), ['preset-format-invalid']);
  assert.deepEqual(kinds(validatePresetFile({ ...JSON.parse(text), baseVals: { zoom: '1' } })), ['preset-format-invalid']);
  assert.deepEqual(kinds(validatePresetFile(new Uint8Array([0xff, 0xfe, 0x00]))), ['json-invalid']);
  assert.deepEqual(kinds(validatePresetFile([1, 2])), ['preset-format-invalid']);
});

test('stringKeys lists what English needs for the visualizer', () => {
  const { manifest } = loadFixture('bundled-visualizer');
  const { required, allowed } = stringKeys(manifest);
  assert.ok(required.includes('package.fulfilment.instructions'));
  assert.ok(required.includes('element.reactive.actions.cut_next'));
  assert.ok(required.includes('element.reactive.params.order.options.in_order'));
  assert.ok(!required.includes('element.reactive.params.cut_next.label'));
  assert.ok(allowed.includes('element.reactive.params.preset.help'));
  assert.ok(!required.includes('element.reactive.params.preset.help'));
});

test('validateStrings checks parsed strings without a file listing', () => {
  const fixture = loadFixture('vendor-preset-pack');
  const en = JSON.parse(new TextDecoder().decode(fixture.files.find((file) => file.path === 'strings/en.json').content));
  assert.equal(validateStrings(fixture.manifest, { en }).ok, true);
  assert.deepEqual(kinds(validateStrings(fixture.manifest, {})), ['strings-english-missing']);
  assert.deepEqual(kinds(validateStrings(fixture.manifest, { en, xx: {} })), ['strings-locale-unknown']);
  assert.deepEqual(kinds(validateStrings(fixture.manifest, { en: { ...en, extra: 1 } })), ['field-unknown']);
  const cyclic = structuredClone(en);
  cyclic.package.self = cyclic;
  assert.deepEqual(kinds(validateStrings(fixture.manifest, { en: cyclic })), ['field-type']);
});

test('a strings file and a terms file may be in every language of the list, and in no other spelling of one', () => {
  const fixture = loadFixture('vendor-preset-pack');
  const en = JSON.parse(text(fixture.files.find((file) => file.path === 'strings/en.json').content));
  assert.deepEqual([...LOCALES], ['en', 'es', 'de', 'pt', 'fr', 'hi', 'he', 'ja', 'ko', 'ar', 'zh', 'zh-Hant']);
  const names = { ar: 'مجموعة هادئة', zh: '宁静预设', 'zh-Hant': '寧靜預設' };
  const translated = Object.fromEntries(LOCALES.map((locale) => [locale, { package: { ...en.package, name: names[locale] ?? en.package.name } }]));
  assert.deepEqual(kinds(validateStrings(fixture.manifest, { ...translated, en })), []);

  // The whole package, as a store and a host check it: the files under strings/ and terms/, and the manifest's list of terms.
  const terms = fixture.files.find((file) => file.path === 'terms/en.md').content;
  const whole = (strings, termsIn = strings) => {
    const manifest = structuredClone(fixture.manifest);
    const files = fixture.files.filter((file) => file.path !== 'manifest.json');
    for (const locale of strings) files.push({ path: `strings/${locale}.json`, content: bytes(JSON.stringify({ package: { name: names[locale] ?? 'x' } })) });
    for (const locale of termsIn) {
      manifest.rights.terms.files[locale] = `terms/${locale}.md`;
      files.push({ path: `terms/${locale}.md`, content: terms });
    }
    files.push({ path: 'manifest.json', content: bytes(JSON.stringify(manifest)) });
    return validatePackage(manifest, files, fixture.options);
  };
  assert.deepEqual(kinds(whole(['ar', 'zh', 'zh-Hant'])), []);
  for (const wrong of ['zh-hant', 'zh-Hans', 'zh-TW', 'cn']) {
    assert.deepEqual(kinds(whole([wrong], [])), ['strings-locale-unknown'], `strings in ${wrong}`);
    assert.deepEqual(kinds(whole([], [wrong])), ['field-name'], `terms in ${wrong}`);
  }
});
