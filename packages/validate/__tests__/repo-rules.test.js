/**
 * Repository rules that hold from the first commit: no hand-written file over 900 lines, no em or en dash in any
 * text file, no withheld partner brand or name in this public repository, the hand-written types list exactly the
 * failure kinds the code reports, and the validator logs nothing and reads nothing.
 *
 * Run: node --test packages/validate/__tests__/repo-rules.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { ERROR_KINDS } from '../index.js';
import { SDK_ROOT } from './helpers.js';

const LINE_LIMIT = 900;
const TEXT_EXTENSIONS = new Set(['.js', '.mjs', '.cjs', '.ts', '.json', '.md', '.txt', '']);
const SKIP_DIRS = new Set(['.git', 'node_modules', '.data', '.product', '.snapshots', '.wt']);
const GENERATED = new Set(['packages/validate/schemas.generated.js']);

function listFiles(dir = '') {
  const found = [];
  for (const entry of readdirSync(path.join(SDK_ROOT, dir), { withFileTypes: true })) {
    const rel = dir ? `${dir}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) found.push(...listFiles(rel));
    } else if (TEXT_EXTENSIONS.has(path.extname(entry.name))) found.push(rel);
  }
  return found;
}

const FILES = listFiles();
const read = (rel) => readFileSync(path.join(SDK_ROOT, rel), 'utf8');

test('no hand-written file is over 900 lines', () => {
  const over = FILES.filter((rel) => !GENERATED.has(rel) && !rel.endsWith('.json'))
    .map((rel) => [rel, read(rel).split('\n').length - 1])
    .filter(([, lines]) => lines > LINE_LIMIT);
  assert.deepEqual(over, []);
});

test('no em or en dash in any text file', () => {
  const found = FILES.filter((rel) => /[\u2013\u2014]/.test(read(rel)));
  assert.deepEqual(found, []);
});

// A partner's brand and names stay out of this public repository until the partner agrees in writing. They are
// base64 here so that this guard does not carry them either.
const WITHHELD = ['bWlsa1xzP2Ryb3A=', 'XGJzZXJnZVxi', 'dm9sc2tpeQ=='].map((item) => Buffer.from(item, 'base64').toString('utf8'));

test('no withheld partner brand or name in the public repository', () => {
  const pattern = new RegExp(WITHHELD.join('|'), 'i');
  const found = FILES.filter((rel) => pattern.test(read(rel)));
  assert.deepEqual(found, []);
});

test('index.d.ts lists exactly the failure kinds the code reports', () => {
  const declared = read('packages/validate/index.d.ts');
  const union = declared.slice(declared.indexOf('export type ErrorKind'), declared.indexOf(';', declared.indexOf('export type ErrorKind')));
  const listed = [...union.matchAll(/'([a-z0-9-]+)'/g)].map((match) => match[1]);
  assert.deepEqual(listed, [...ERROR_KINDS]);
});

test('the validator imports no Node module, reads no file and logs nothing', () => {
  const sources = FILES.filter((rel) => rel.startsWith('packages/validate/') && rel.endsWith('.js') && !rel.includes('__tests__'));
  for (const rel of sources) {
    const text = read(rel);
    assert.ok(!/from\s+'node:/.test(text), `${rel} imports a Node module`);
    assert.ok(!/\bconsole\./.test(text), `${rel} calls console`);
    assert.ok(!/\b(fetch|require|process)\b/.test(text.replace(/\/\/.*$|\/\*[\s\S]*?\*\//gm, '')), `${rel} reaches outside`);
  }
});

test('the licence file is the unmodified Apache License 2.0 text', async () => {
  const { createHash } = await import('node:crypto');
  const hash = createHash('sha256').update(readFileSync(path.join(SDK_ROOT, 'LICENSE'))).digest('hex');
  assert.equal(hash, 'cfc7749b96f63bd31c3c42b5c471bf756814053e847c10f3eb003417bc523d30');
});
