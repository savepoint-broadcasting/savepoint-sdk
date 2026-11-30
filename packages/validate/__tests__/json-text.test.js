/**
 * Review fixes of 2026-11-28 to the package file rules: deeply nested JSON is a failure, not a thrown RangeError;
 * a key repeated in one object is refused in every JSON file the validator parses (manifest.json, strings files,
 * presets); and path case keys fold the way NTFS compares names, so the dotless i and the long s collide.
 *
 * Run: node --test packages/validate/__tests__/json-text.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_JSON_DEPTH, parseJsonText } from '../json-text.js';
import { caseKey } from '../paths.js';
import { validatePackage, validatePresetFile } from '../index.js';
import { bytes, kinds, loadFixture, text } from './helpers.js';

const fileText = (fixture, name) => text(fixture.files.find((file) => file.path === name).content);
const withFile = (fixture, name, content) => fixture.files.map((file) => (file.path === name ? { ...file, content: bytes(content) } : file));
const run = (fixture, files) => validatePackage(fixture.manifest, files, fixture.options);

test('parseJsonText parses plain JSON and refuses repeated keys, deep nesting and broken text', () => {
  assert.deepEqual(parseJsonText('{"a": 1, "b": {"a": 2}, "c": ["a", "a"], "d": "a"}'), { value: { a: 1, b: { a: 2 }, c: ['a', 'a'], d: 'a' } });
  assert.deepEqual(parseJsonText('{"a": "x\\"y", "b": "{\\"a\\": 1, \\"a\\": 2}"}').value, { a: 'x"y', b: '{"a": 1, "a": 2}' }, 'text inside strings is not structure');
  assert.equal(parseJsonText('{"a": 1, "a": 2}').problem, 'repeats the key "a" in one object');
  assert.equal(parseJsonText('{"sdk": 1, "\\u0073dk": 2}').problem, 'repeats the key "sdk" in one object', 'escapes are decoded');
  assert.equal(parseJsonText('[{"x": {"__proto__": 1, "__proto__": 2}}]').problem, 'repeats the key "__proto__" in one object');
  assert.equal(parseJsonText(`${'['.repeat(MAX_JSON_DEPTH)}${']'.repeat(MAX_JSON_DEPTH)}`).problem, undefined);
  assert.match(parseJsonText(`${'['.repeat(MAX_JSON_DEPTH + 1)}${']'.repeat(MAX_JSON_DEPTH + 1)}`).problem, /deeper than 64 levels/);
  for (const broken of ['{"a": 1', '{"a', '{"a": 1,}', 'nope', '{"a\\']) assert.ok(parseJsonText(broken).problem, broken);
});

test('a deeply nested manifest.json is a json-invalid failure, not a thrown RangeError', () => {
  const fixture = loadFixture('vendor-preset-pack');
  const deep = `${'['.repeat(100000)}${']'.repeat(100000)}`;
  const result = run(fixture, withFile(fixture, 'manifest.json', deep));
  assert.deepEqual(kinds(result), ['json-invalid']);
  assert.match(result.failures[0].message, /"manifest\.json" nests objects and lists deeper than 64 levels/);
  const deepObject = `${'{"a":'.repeat(100000)}1${'}'.repeat(100000)}`;
  assert.deepEqual(kinds(run(fixture, withFile(fixture, 'strings/en.json', deepObject))), ['json-invalid']);
  assert.deepEqual(kinds(validatePresetFile(deep, 'deep.json')), ['json-invalid']);
});

test('a key repeated in manifest.json is refused, even when JSON.parse would match the manifest', () => {
  const fixture = loadFixture('vendor-preset-pack');
  const repeated = fileText(fixture, 'manifest.json').replace('{', `{"sdk": "^9.9.9",`);
  assert.equal(JSON.stringify(JSON.parse(repeated)), JSON.stringify(fixture.manifest), 'JSON.parse keeps the last value');
  const result = run(fixture, withFile(fixture, 'manifest.json', repeated));
  assert.deepEqual(kinds(result), ['json-invalid']);
  assert.equal(result.failures[0].message, '"manifest.json" repeats the key "sdk" in one object.');
  assert.equal(result.failures[0].file, 'manifest.json');
});

test('a key repeated in a strings file or a preset is refused', () => {
  const fixture = loadFixture('vendor-preset-pack');
  const strings = fileText(fixture, 'strings/en.json').replace('"name": "Night Drive",', '"name": "Night Drive", "name": "<b>Night</b>",');
  const stringsResult = run(fixture, withFile(fixture, 'strings/en.json', strings));
  assert.deepEqual(kinds(stringsResult), ['json-invalid']);
  assert.equal(stringsResult.failures[0].message, '"strings/en.json" repeats the key "name" in one object.');

  const preset = fileText(fixture, 'presets/slow-tide.json').replace('"version": 2,', '"version": 2, "version": 1,');
  const presetResult = run(fixture, withFile(fixture, 'presets/slow-tide.json', preset));
  assert.deepEqual(kinds(presetResult), ['json-invalid']);
  assert.equal(presetResult.failures[0].message, 'presets/slow-tide.json repeats the key "version" in one object.');
  assert.deepEqual(kinds(validatePresetFile(preset, 'p.json')), ['json-invalid']);
  assert.deepEqual(kinds(validatePresetFile(bytes(preset), 'p.json')), ['json-invalid']);
  assert.equal(run(fixture, fixture.files).ok, true, 'the unchanged fixture still passes');
});

test('case keys fold as NTFS compares names: dotless i and long s collide', () => {
  assert.equal(caseKey('presets/ıce.json'), caseKey('presets/ice.json'));
  assert.equal(caseKey('presets/ıce.json'), caseKey('presets/ICE.json'));
  assert.equal(caseKey('presets/ſlow.json'), caseKey('presets/slow.json'));
  assert.equal(caseKey('Presets/A.JSON'), caseKey('presets/a.json'));
  assert.notEqual(caseKey('presets/a.json'), caseKey('presets/b.json'));

  const fixture = loadFixture('vendor-preset-pack');
  const slow = fixture.files.find((file) => file.path === 'presets/slow-tide.json');
  const result = run(fixture, [...fixture.files, { ...slow, path: 'presets/ſlow-tide.json' }]);
  assert.ok(kinds(result).includes('path-case-collision'), JSON.stringify(result.failures));
  const collision = result.failures.find((item) => item.kind === 'path-case-collision');
  assert.match(collision.message, /differ only by case/);
});
