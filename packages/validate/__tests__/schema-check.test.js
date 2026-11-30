/**
 * The JSON Schema interpreter and the contract's schema files: every schema uses only implemented keywords, every
 * reference resolves, the generated module matches the JSON files, and each keyword reports its failure kind.
 *
 * Run: node --test packages/validate/__tests__/schema-check.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { auditSchema, canonical, createSchemaChecker, findNonJson } from '../schema-check.js';
import { MANIFEST_SCHEMA, PARAMETERS_SCHEMA, STRINGS_SCHEMA } from '../schemas.generated.js';
import { SEMVER_PATTERN } from '../semver.js';
import { SDK_ROOT } from './helpers.js';

const readSchema = (name) => JSON.parse(readFileSync(path.join(SDK_ROOT, 'schema', 'contract-0', name), 'utf8'));

test('the schema files use only the keywords the interpreter implements', () => {
  for (const schema of [MANIFEST_SCHEMA, PARAMETERS_SCHEMA, STRINGS_SCHEMA]) assert.deepEqual(auditSchema(schema), []);
});

test('a schema with an unimplemented keyword is refused at load', () => {
  const schema = { $id: 'urn:test:a', type: 'object', properties: { a: { type: 'string', format: 'email' } } };
  assert.deepEqual(auditSchema(schema), ['#/properties/a/format']);
  assert.throws(() => createSchemaChecker([schema]), /unsupported keywords/);
});

test('an unresolved reference is refused at load', () => {
  assert.throws(() => createSchemaChecker([{ $id: 'urn:test:b', $ref: '#/$defs/missing' }]), /Unresolved/);
});

test('the generated module equals the JSON schema files', () => {
  assert.equal(canonical(MANIFEST_SCHEMA), canonical(readSchema('manifest.schema.json')));
  assert.equal(canonical(PARAMETERS_SCHEMA), canonical(readSchema('parameters.schema.json')));
  assert.equal(canonical(STRINGS_SCHEMA), canonical(readSchema('strings.schema.json')));
  const out = execFileSync(process.execPath, [path.join(SDK_ROOT, 'scripts', 'build-schema-module.mjs'), '--check'], { encoding: 'utf8' });
  assert.match(out, /up to date/);
});

test('the generated schemas are frozen', () => {
  assert.ok(Object.isFrozen(MANIFEST_SCHEMA));
  assert.ok(Object.isFrozen(MANIFEST_SCHEMA.properties.elements));
});

test('the manifest version pattern is the semver pattern the range code uses', () => {
  assert.equal(MANIFEST_SCHEMA.properties.version.pattern, SEMVER_PATTERN.source);
});

test('schemas are draft 2020-12 with urn ids', () => {
  for (const schema of [MANIFEST_SCHEMA, PARAMETERS_SCHEMA, STRINGS_SCHEMA]) {
    assert.equal(schema.$schema, 'https://json-schema.org/draft/2020-12/schema');
    assert.match(schema.$id, /^urn:savepoint:elements:contract-0:/);
  }
});

const TEST_SCHEMA = {
  $id: 'urn:test:keywords',
  type: 'object',
  additionalProperties: false,
  required: ['name'],
  properties: {
    name: { type: 'string', minLength: 2, maxLength: 4, pattern: '^[a-z]+$', description: 'Lower-case letters.' },
    count: { type: 'integer', minimum: 1, maximum: 3 },
    ratio: { type: 'number', exclusiveMinimum: 0 },
    tags: { type: 'array', minItems: 1, maxItems: 2, uniqueItems: true, items: { enum: ['a', 'b', 'c'] } },
    map: { type: 'object', propertyNames: { pattern: '^[a-z]$' }, additionalProperties: { const: true }, maxProperties: 1 },
    ref: { $ref: 'urn:test:other#/$defs/flag' },
  },
};
const OTHER_SCHEMA = { $id: 'urn:test:other', $defs: { flag: { type: 'boolean' } } };
const check = createSchemaChecker([TEST_SCHEMA, OTHER_SCHEMA]);
const kindsOf = (value) => check('urn:test:keywords', value, 'The value').map((item) => item.kind);

test('each keyword reports its kind', () => {
  assert.deepEqual(kindsOf({ name: 'ab' }), []);
  assert.deepEqual(kindsOf({}), ['field-missing']);
  assert.deepEqual(kindsOf({ name: 'ab', extra: 1 }), ['field-unknown']);
  assert.deepEqual(kindsOf({ name: 3 }), ['field-type']);
  assert.deepEqual(kindsOf({ name: 'a' }), ['field-length']);
  assert.deepEqual(kindsOf({ name: 'abcde' }), ['field-length']);
  assert.deepEqual(kindsOf({ name: 'AB' }), ['field-form']);
  assert.deepEqual(kindsOf({ name: 'ab', count: 1.5 }), ['field-type']);
  assert.deepEqual(kindsOf({ name: 'ab', count: 4 }), ['field-range']);
  assert.deepEqual(kindsOf({ name: 'ab', ratio: 0 }), ['field-range']);
  assert.deepEqual(kindsOf({ name: 'ab', tags: [] }), ['field-count']);
  assert.deepEqual(kindsOf({ name: 'ab', tags: ['a', 'a'] }), ['field-duplicate']);
  assert.deepEqual(kindsOf({ name: 'ab', tags: ['d'] }), ['field-value']);
  assert.deepEqual(kindsOf({ name: 'ab', map: { A: true } }), ['field-name']);
  assert.deepEqual(kindsOf({ name: 'ab', map: { a: false } }), ['field-value']);
  assert.deepEqual(kindsOf({ name: 'ab', map: { a: true, b: true } }), ['field-count']);
  assert.deepEqual(kindsOf({ name: 'ab', ref: 'yes' }), ['field-type']);
});

test('a pattern failure quotes the schema description, and paths name the field', () => {
  const [item] = check('urn:test:keywords', { name: 'AB' }, 'The value');
  assert.equal(item.path, 'name');
  assert.equal(item.message, 'name has the wrong form: Lower-case letters.');
  const [nested] = check('urn:test:keywords', { name: 'ab', tags: ['a', 'z'] }, 'The value');
  assert.equal(nested.path, 'tags[1]');
});

test('lengths count characters, not UTF-16 units', () => {
  assert.deepEqual(check('urn:test:keywords', { name: 'ab', map: {} }, 'x'), []);
  const emoji = createSchemaChecker([{ $id: 'urn:test:len', type: 'string', maxLength: 1 }]);
  assert.deepEqual(emoji('urn:test:len', '\u{1F600}', 'x'), []);
});

test('findNonJson finds cycles, functions, non-finite numbers and class instances', () => {
  const cyclic = { a: {} };
  cyclic.a.self = cyclic;
  assert.equal(findNonJson(cyclic).reason, 'refers back to itself');
  assert.equal(findNonJson({ a: [1, () => 1] }).path, 'a[1]');
  assert.equal(findNonJson({ n: Number.NaN }).reason, 'is not a finite number');
  assert.equal(findNonJson({ d: new Date() }).reason, 'is not a plain object');
  assert.equal(findNonJson({ ok: [1, 'a', null, true, { b: 2 }] }), null);
  const shared = { x: 1 };
  assert.equal(findNonJson({ a: shared, b: shared }), null);
});
