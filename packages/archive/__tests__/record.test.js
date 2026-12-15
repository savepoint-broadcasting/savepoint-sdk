/**
 * The release record (contract 0.6): a host opens a package only when a key it trusts signed a record naming that exact
 * archive, by size and SHA-256, and the manifest inside agrees with the record.
 *
 * Run: node --test packages/archive/__tests__/record.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { generateKeyPairSync } from 'node:crypto';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  canonicalJson, keyIdOf, openSignedArchive, packPackage, RECORD_FORMAT, releaseRecord, signRecord, verifySignedRecord,
} from '../index.js';
import { ERROR_KINDS } from '../../validate/index.js';
import { loadFixture } from '../../validate/__tests__/helpers.js';

const CLI = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'cli.js');
const seen = new Set();
const kindsOf = (outcome) => {
  for (const item of outcome.failures) seen.add(item.kind);
  return [...new Set(outcome.failures.map((item) => item.kind))].sort();
};
const fixtureFiles = (name) => loadFixture(name).files.map((file) => ({ path: file.path, content: Buffer.from(file.content) }));

function keyPair() {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  return { publicJwk: publicKey.export({ format: 'jwk' }), privateJwk: privateKey.export({ format: 'jwk' }) };
}

const FIRST_PARTY = packPackage(fixtureFiles('bundled-visualizer'), { signed: true });
const KEY = keyPair();
const signedFor = (bytes, manifest = FIRST_PARTY.manifest, key = KEY) => signRecord(releaseRecord(manifest, bytes), key.privateJwk);

test('canonical JSON sorts keys at every level and has no white space', () => {
  assert.equal(canonicalJson({ b: 1, a: { d: [2, { z: 1, y: 'x' }], c: null } }), '{"a":{"c":null,"d":[2,{"y":"x","z":1}]},"b":1}');
});

test('a key id is the RFC 7638 thumbprint, the same for the public and private halves', () => {
  assert.equal(keyIdOf(KEY.publicJwk), keyIdOf(KEY.privateJwk));
  assert.match(keyIdOf(KEY.publicJwk), /^[A-Za-z0-9_-]{43}$/);
  assert.notEqual(keyIdOf(KEY.publicJwk), keyIdOf(keyPair().publicJwk));
  assert.throws(() => keyIdOf({ kty: 'RSA', n: 'x', e: 'AQAB' }), TypeError);
});

test('a record names the package, version, sdk range, and the archive by size and SHA-256', () => {
  const record = releaseRecord(FIRST_PARTY.manifest, FIRST_PARTY.bytes);
  assert.deepEqual(Object.keys(record).sort(), ['format', 'package', 'sdk', 'sha256', 'size', 'version']);
  assert.equal(record.format, RECORD_FORMAT);
  assert.equal(record.package, FIRST_PARTY.manifest.id);
  assert.equal(record.size, FIRST_PARTY.bytes.length);
  assert.match(record.sha256, /^[0-9a-f]{64}$/);
});

test('a host opens a signed first-party archive, with signed set for the validator', () => {
  const opened = openSignedArchive(FIRST_PARTY.bytes, signedFor(FIRST_PARTY.bytes), [KEY.publicJwk]);
  assert.equal(opened.ok, true, JSON.stringify(opened.failures));
  assert.equal(opened.manifest.id, FIRST_PARTY.manifest.id);
  assert.ok(opened.files.some((file) => file.path === 'manifest.json'));
  assert.equal(opened.record.sha256, releaseRecord(FIRST_PARTY.manifest, FIRST_PARTY.bytes).sha256);
});

test('a host holding several keys picks the one the record names', () => {
  const opened = openSignedArchive(FIRST_PARTY.bytes, signedFor(FIRST_PARTY.bytes), [keyPair().publicJwk, KEY.publicJwk]);
  assert.equal(opened.ok, true);
});

test('a key the host does not trust is refused before the archive is read', () => {
  const stranger = keyPair();
  const outcome = openSignedArchive(FIRST_PARTY.bytes, signedFor(FIRST_PARTY.bytes, undefined, stranger), [KEY.publicJwk]);
  assert.deepEqual(kindsOf(outcome), ['record-signature']);
  assert.equal(outcome.manifest, null);
});

test('a record changed after signing fails its signature', () => {
  const signed = signedFor(FIRST_PARTY.bytes);
  for (const change of [{ version: '9.9.9' }, { size: signed.record.size + 1 }, { package: 'fm.savepoint.other' }]) {
    const forged = { ...signed, record: { ...signed.record, ...change } };
    assert.deepEqual(kindsOf(verifySignedRecord(forged, [KEY.publicJwk])), ['record-signature'], JSON.stringify(change));
  }
  const swapped = { ...signed, keyId: keyIdOf(keyPair().publicJwk) };
  assert.deepEqual(kindsOf(verifySignedRecord(swapped, [KEY.publicJwk])), ['record-signature']);
  const flipped = { ...signed, signature: `${signed.signature.startsWith('A') ? 'B' : 'A'}${signed.signature.slice(1)}` };
  assert.deepEqual(kindsOf(verifySignedRecord(flipped, [KEY.publicJwk])), ['record-signature']);
});

test('one changed byte in the archive fails the record, and so does a truncated or padded archive', () => {
  const signed = signedFor(FIRST_PARTY.bytes);
  const changed = Buffer.from(FIRST_PARTY.bytes);
  changed[Math.floor(changed.length / 2)] ^= 0x01;
  assert.deepEqual(kindsOf(openSignedArchive(changed, signed, [KEY.publicJwk])), ['record-mismatch']);
  assert.deepEqual(kindsOf(openSignedArchive(FIRST_PARTY.bytes.subarray(1), signed, [KEY.publicJwk])), ['record-mismatch']);
  assert.deepEqual(kindsOf(openSignedArchive(Buffer.concat([FIRST_PARTY.bytes, Buffer.from([0])]), signed, [KEY.publicJwk])), ['record-mismatch']);
});

test('a genuine signature over a record that names a different package is refused once the archive is open', () => {
  const lying = signRecord({ ...releaseRecord(FIRST_PARTY.manifest, FIRST_PARTY.bytes), version: '0.0.1' }, KEY.privateJwk);
  assert.deepEqual(kindsOf(openSignedArchive(FIRST_PARTY.bytes, lying, [KEY.publicJwk])), ['record-mismatch']);
});

test('a malformed record is refused by shape, before any key is tried', () => {
  const signed = signedFor(FIRST_PARTY.bytes);
  const cases = [
    null, [], 'text', { ...signed, extra: 1 }, { ...signed, keyId: '' }, { ...signed, signature: 'not base64url!' },
    { ...signed, record: { ...signed.record, format: 'other/1' } }, { ...signed, record: { ...signed.record, sha256: 'ABC' } },
    { ...signed, record: { ...signed.record, size: 0 } }, { ...signed, record: { ...signed.record, note: 'x' } },
  ];
  for (const item of cases) assert.deepEqual(kindsOf(verifySignedRecord(item, [KEY.publicJwk])), ['record-invalid'], JSON.stringify(item)?.slice(0, 60));
});

test('the command line packs, signs and verifies, reading the private key from the environment only', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'element-cli-'));
  try {
    const folder = path.join(dir, 'package');
    for (const file of fixtureFiles('bundled-visualizer')) {
      mkdirSync(path.dirname(path.join(folder, file.path)), { recursive: true });
      writeFileSync(path.join(folder, file.path), file.content);
    }
    const run = (args, env = {}) => execFileSync(process.execPath, [CLI, ...args], { cwd: dir, env: { ...process.env, ...env }, encoding: 'utf8' });
    const archive = path.join(dir, 'out.element');
    assert.match(run(['pack', folder, '--signed', '--out', archive]), /sha256 [0-9a-f]{64}/);
    assert.ok(readFileSync(archive).equals(FIRST_PARTY.bytes), 'the command line writes the same bytes as packPackage');
    const signedOut = run(['sign', archive, '--key-env', 'TEST_ELEMENT_KEY'], { TEST_ELEMENT_KEY: JSON.stringify(KEY.privateJwk) });
    assert.ok(!signedOut.includes(KEY.privateJwk.d), 'the private key is never printed');
    const trust = path.join(dir, 'trust.json');
    writeFileSync(trust, JSON.stringify({ keys: [KEY.publicJwk] }));
    assert.match(run(['verify', archive, '--record', `${archive}.record.json`, '--trust', trust]), /ok/);
    const bytes = readFileSync(archive);
    bytes[100] ^= 0x01;
    writeFileSync(archive, bytes);
    assert.throws(() => run(['verify', archive, '--record', `${archive}.record.json`, '--trust', trust]), (error) => error.status === 1 && /record-mismatch/.test(error.stdout));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('keygen refuses to print a private key to a terminal and writes only the public half to a file', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'element-keygen-'));
  try {
    const publicPath = path.join(dir, 'public.json');
    const privateText = execFileSync(process.execPath, [CLI, 'keygen', '--public-out', publicPath], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] });
    const privateJwk = JSON.parse(privateText);
    const publicJwk = JSON.parse(readFileSync(publicPath, 'utf8'));
    assert.equal(publicJwk.d, undefined, 'the public file holds no private part');
    assert.equal(publicJwk.kid, keyIdOf(privateJwk));
    assert.equal(privateJwk.kid, publicJwk.kid);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('these tests reach every release record failure kind', () => {
  assert.deepEqual(ERROR_KINDS.filter((kind) => kind.startsWith('record-') && !seen.has(kind)), []);
});
