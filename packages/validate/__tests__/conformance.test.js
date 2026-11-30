/**
 * The conformance corpus for contract 0.1: every valid fixture passes, and every invalid case fails with each kind
 * it expects. Hosts that vendor the validator run the same corpus against their copy.
 *
 * Run: node --test packages/validate/__tests__/conformance.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { ERROR_KINDS, validatePackage } from '../index.js';
import { applyOps, CORPUS, kinds, loadFixture } from './helpers.js';

const FIXTURES = readdirSync(path.join(CORPUS, 'valid'), { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => entry.name);
const { cases } = JSON.parse(readFileSync(path.join(CORPUS, 'invalid.json'), 'utf8'));

for (const name of FIXTURES) {
  test(`valid fixture passes: ${name}`, () => {
    const fixture = loadFixture(name);
    const result = validatePackage(fixture.manifest, fixture.files, fixture.options);
    assert.deepEqual(result.failures, []);
    assert.equal(result.ok, true);
  });
}

for (const item of cases) {
  test(`invalid case fails: ${item.name}`, () => {
    const fixture = loadFixture(item.fixture);
    const changed = applyOps(fixture, item.ops);
    const result = validatePackage(changed.manifest, changed.files, { ...fixture.options, ...item.options });
    assert.equal(result.ok, false, 'the case should fail');
    for (const kind of item.expect) assert.ok(kinds(result).includes(kind), `expected ${kind}, got ${kinds(result).join(', ')}`);
    for (const failure of result.failures) {
      assert.ok(ERROR_KINDS.includes(failure.kind));
      assert.equal(typeof failure.message, 'string');
      assert.ok(failure.message.length > 0);
    }
  });
}

test('every invalid case names a fixture and expects only known kinds', () => {
  for (const item of cases) {
    assert.ok(FIXTURES.includes(item.fixture), `${item.name}: unknown fixture ${item.fixture}`);
    assert.ok(item.expect.length > 0, `${item.name}: expects nothing`);
    for (const kind of item.expect) assert.ok(ERROR_KINDS.includes(kind), `${item.name}: unknown kind ${kind}`);
  }
});

test('the case names are unique', () => {
  const names = cases.map((item) => item.name);
  assert.equal(new Set(names).size, names.length);
});
