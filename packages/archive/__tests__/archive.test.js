/**
 * The .element archive (contract 0.6): pack writes the same bytes for the same files, reading gives the files back,
 * and the reader refuses every hostile or damaged archive before it inflates a byte.
 *
 * Run: node --test packages/archive/__tests__/archive.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { ERROR_KINDS } from '../../validate/index.js';
import { checksumsText, packPackage, readPackageArchive, verifyArchive } from '../index.js';
import { readZip } from '../zip.js';
import { loadFixture } from '../../validate/__tests__/helpers.js';
import { rawZip } from './raw-zip.js';

const seen = new Set();
const kindsOf = (outcome) => {
  for (const item of outcome.failures) seen.add(item.kind);
  return [...new Set(outcome.failures.map((item) => item.kind))].sort();
};
const fixtureFiles = (name) => loadFixture(name).files.map((file) => ({ path: file.path, content: Buffer.from(file.content) }));

/** The honest entries of an archive for a fixture: manifest, checksums, then the rest. */
function honestEntries(name = 'vendor-preset-pack') {
  const files = fixtureFiles(name);
  const manifest = files.find((file) => file.path === 'manifest.json');
  return [manifest, { path: 'checksums.json', content: checksumsText(files) }, ...files.filter((file) => file !== manifest)];
}

/** Read a hand-built archive with the honest entries changed by `change`. */
function readHostile(change, options) {
  const entries = honestEntries();
  change(entries);
  return readPackageArchive(rawZip(entries, options));
}

test('pack writes the same bytes for the same files, in whatever order they come', () => {
  const files = fixtureFiles('bundled-visualizer');
  const first = packPackage(files, { bundled: true });
  assert.equal(first.ok, true, JSON.stringify(first.failures));
  const shuffled = [...files].reverse();
  assert.ok(packPackage(shuffled, { bundled: true }).bytes.equals(first.bytes));
  assert.ok(packPackage(files, { signed: true }).bytes.equals(first.bytes), 'the options change nothing in the bytes');
});

test('manifest.json comes first and checksums.json second, then every file in path order', () => {
  const packed = packPackage(fixtureFiles('vendor-preset-pack'));
  const read = readZip(packed.bytes, { maxEntries: 100, maxFileBytes: 1e8, maxTotalBytes: 1e8, maxArchiveBytes: 1e8 });
  const paths = read.entries.map((entry) => entry.path);
  assert.deepEqual(paths.slice(0, 2), ['manifest.json', 'checksums.json']);
  assert.deepEqual(paths.slice(2), [...paths.slice(2)].sort());
});

test('reading an archive gives back exactly the files that went in, without checksums.json', () => {
  const files = fixtureFiles('vendor-preset-pack');
  const read = readPackageArchive(packPackage(files).bytes);
  assert.deepEqual(read.failures, []);
  const sort = (list) => [...list].sort((a, b) => (a.path < b.path ? -1 : 1)).map((file) => [file.path, file.content.toString('base64')]);
  assert.deepEqual(sort(read.files), sort(files));
  assert.equal(read.manifest.id, JSON.parse(files.find((file) => file.path === 'manifest.json').content).id);
});

test('verify runs the validator: fm.savepoint needs bundled or signed, another publisher needs neither', () => {
  const firstParty = packPackage(fixtureFiles('bundled-visualizer'), { signed: true }).bytes;
  assert.equal(verifyArchive(firstParty, { signed: true }).ok, true);
  assert.deepEqual(kindsOf(verifyArchive(firstParty, {})), ['namespace-reserved']);
  assert.equal(verifyArchive(packPackage(fixtureFiles('vendor-preset-pack')).bytes).ok, true);
});

test('pack refuses an invalid package, a package holding checksums.json, and a folder with no manifest', () => {
  const files = fixtureFiles('vendor-preset-pack');
  const manifest = JSON.parse(files.find((file) => file.path === 'manifest.json').content);
  const broken = files.map((file) => (file.path === 'manifest.json' ? { ...file, content: JSON.stringify({ ...manifest, price: 5 }) } : file));
  assert.deepEqual(kindsOf(packPackage(broken)), ['field-unknown']);
  assert.deepEqual(kindsOf(packPackage([...files, { path: 'checksums.json', content: '{}' }])), ['archive-checksums']);
  assert.deepEqual(kindsOf(packPackage(files.filter((file) => file.path !== 'manifest.json'))), ['manifest-file-missing']);
  assert.equal(packPackage(fixtureFiles('bundled-visualizer')).ok, false, 'a first-party package is refused unless bundled or signed');
});

test('entry names that escape or break the path rules are refused', () => {
  for (const name of ['../escape.json', '/absolute.json', 'presets\\back.json', 'C:/drive.json', 'notices/con.txt', 'presets//two.json', '.hidden']) {
    const result = readHostile((entries) => entries.push({ path: name, content: 'x' }));
    assert.deepEqual(kindsOf(result), ['path-invalid'], name);
    assert.equal(result.failures[0].file, name);
  }
});

test('repeated names, names differing only by case, and non-ASCII names without the UTF-8 flag are refused', () => {
  assert.deepEqual(kindsOf(readHostile((entries) => entries.push({ ...entries[2] }))), ['archive-entry-duplicate']);
  const upper = (entries) => entries.push({ path: entries[2].path.toUpperCase(), content: 'x' });
  assert.deepEqual(kindsOf(readHostile(upper)), ['path-case-collision']);
  assert.deepEqual(kindsOf(readHostile((entries) => entries.push({ path: 'caf\u00e9.json', content: 'x', set: { flags: 0 } }))), ['archive-invalid']);
});

test('links, folders and other entries that are not plain files are refused', () => {
  const cases = [
    { path: 'presets/link.json', content: '../../outside', set: { external: 0o120777 << 16 } },
    { path: 'presets/', content: '', set: { method: 0 } },
    { path: 'presets/folder', content: '', set: { method: 0, external: 0o040755 << 16 } },
    { path: 'presets/dos-folder', content: '', set: { method: 0, madeBy: 20, external: 0x10 } },
    { path: 'presets/device', content: '', set: { method: 0, external: 0o020644 << 16 } },
  ];
  for (const entry of cases) assert.deepEqual(kindsOf(readHostile((entries) => entries.push(entry))), ['archive-entry-not-file'], entry.path);
});

test('encryption, other compression, data descriptors, extra fields, comments and newer ZIP versions are refused', () => {
  const on = (set) => (entries) => { entries[2] = { ...entries[2], set }; };
  assert.deepEqual(kindsOf(readHostile(on({ flags: 0x0801 }))), ['archive-encrypted']);
  assert.deepEqual(kindsOf(readHostile(on({ method: 12 }))), ['archive-method']);
  for (const set of [{ flags: 0x0808 }, { extra: Buffer.from([1, 0, 0, 0]) }, { comment: Buffer.from('hi') }, { needed: 45 }]) {
    assert.deepEqual(kindsOf(readHostile(on(set))), ['archive-invalid'], JSON.stringify(Object.keys(set)));
  }
});

test('a bomb never expands: inflating stops at the declared size, and declared sizes are capped before inflating', () => {
  const zeros = Buffer.alloc(32 * 1024 * 1024);
  const bomb = { path: 'presets/bomb.json', content: 'small', set: { body: deflateRawSync(zeros), size: 5 } };
  assert.deepEqual(kindsOf(readHostile((entries) => entries.push(bomb))), ['archive-entry-corrupt']);
  const huge = { path: 'presets/huge.json', content: 'x', set: { size: 17 * 1024 * 1024 } };
  assert.deepEqual(kindsOf(readHostile((entries) => entries.push(huge))), ['archive-too-large']);
  const many = Array.from({ length: 18 }, (_, i) => ({ path: `presets/big-${i}.json`, content: 'x', set: { size: 15 * 1024 * 1024 } }));
  assert.deepEqual(kindsOf(readHostile((entries) => entries.push(...many))), ['archive-too-large'], 'the total');
});

test('damaged data is refused: a wrong CRC, a stored entry with two sizes, a truncated stream', () => {
  const on = (set) => (entries) => { entries[2] = { ...entries[2], set }; };
  assert.deepEqual(kindsOf(readHostile(on({ crc: 1234 }))), ['archive-entry-corrupt']);
  assert.deepEqual(kindsOf(readHostile(on({ method: 0, size: 1 }))), ['archive-entry-corrupt']);
  const cut = (entries) => {
    const body = deflateRawSync(Buffer.from(entries[2].content));
    entries[2] = { ...entries[2], set: { body: body.subarray(0, Math.max(1, body.length - 4)) } };
  };
  assert.deepEqual(kindsOf(readHostile(cut)), ['archive-entry-corrupt']);
});

test('stray bytes, shared data, mismatched headers and a cut-short archive are refused', () => {
  const good = rawZip(honestEntries());
  assert.deepEqual(readPackageArchive(good).failures, [], 'the honest archive reads');
  assert.deepEqual(kindsOf(readPackageArchive(good.subarray(0, good.length - 10))), ['archive-invalid'], 'cut short');
  assert.deepEqual(kindsOf(readPackageArchive(Buffer.concat([good, Buffer.from('tail')]))), ['archive-invalid'], 'bytes after the end');
  assert.deepEqual(kindsOf(readPackageArchive(Buffer.alloc(10))), ['archive-invalid'], 'too short');
  const variants = {
    'an archive comment': [honestEntries(), { comment: Buffer.from('note') }],
    'bytes before the first entry': [honestEntries(), { before: Buffer.from('MZ-prefix') }],
    'bytes before the directory': [honestEntries(), { between: Buffer.from('hidden') }],
    'a ZIP64 marker': [honestEntries(), { count: 0xffff }],
  };
  for (const [label, [entries, options]] of Object.entries(variants)) {
    assert.deepEqual(kindsOf(readPackageArchive(rawZip(entries, options))), ['archive-invalid'], label);
  }
  const shared = honestEntries();
  shared.push({ path: 'presets/shared.json', content: shared[2].content, set: { offset: 0 } });
  assert.deepEqual(kindsOf(readPackageArchive(rawZip(shared))), ['archive-invalid'], 'two entries sharing data');
  const renamed = honestEntries();
  renamed[2] = { ...renamed[2], set: { localName: '../evil.json' } };
  assert.deepEqual(kindsOf(readPackageArchive(rawZip(renamed))), ['archive-invalid'], 'a local name that differs');
});

test('the archive, entry count and sizes stop at the limits the reader is given', () => {
  const bytes = rawZip(honestEntries());
  const limits = { maxEntries: 100, maxFileBytes: 1e8, maxTotalBytes: 1e8, maxArchiveBytes: 1e8 };
  assert.deepEqual(kindsOf(readZip(bytes, { ...limits, maxArchiveBytes: bytes.length - 1 })), ['archive-too-large']);
  assert.deepEqual(kindsOf(readZip(bytes, { ...limits, maxEntries: 2 })), ['archive-too-large']);
  assert.deepEqual(readZip(bytes, { ...limits, maxArchiveBytes: bytes.length }).failures, []);
});

test('checksums.json must exist, parse, use sha256 and list every other file once with its hash', () => {
  const at = (entries) => entries.findIndex((entry) => entry.path === 'checksums.json');
  const replace = (text) => (entries) => { entries[at(entries)] = { path: 'checksums.json', content: text }; };
  assert.deepEqual(kindsOf(readHostile((entries) => entries.splice(at(entries), 1))), ['archive-checksums'], 'missing');
  assert.deepEqual(kindsOf(readHostile(replace('not json'))), ['archive-checksums'], 'not JSON');
  const listed = JSON.parse(checksumsText(fixtureFiles('vendor-preset-pack')));
  assert.deepEqual(kindsOf(readHostile(replace(JSON.stringify({ ...listed, algorithm: 'md5' })))), ['archive-checksums'], 'algorithm');
  const [first] = Object.keys(listed.files);
  const wrong = { ...listed, files: { ...listed.files, [first]: '0'.repeat(64) } };
  const result = readHostile(replace(JSON.stringify(wrong)));
  assert.deepEqual(kindsOf(result), ['archive-checksums']);
  assert.equal(result.failures[0].file, first);
  assert.deepEqual(kindsOf(readHostile((entries) => entries.push({ path: 'presets/extra.json', content: '{}' }))), ['archive-checksums'], 'unlisted');
  const absent = { ...listed, files: { ...listed.files, 'presets/ghost.json': '0'.repeat(64) } };
  assert.deepEqual(kindsOf(readHostile(replace(JSON.stringify(absent)))), ['archive-checksums'], 'listed but absent');
});

test('an archive without manifest.json is refused even when its checksums agree', () => {
  const files = fixtureFiles('vendor-preset-pack').filter((file) => file.path !== 'manifest.json');
  const entries = [{ path: 'checksums.json', content: checksumsText(files) }, ...files];
  assert.deepEqual(kindsOf(readPackageArchive(rawZip(entries))), ['manifest-file-missing']);
});

test('these tests reach every archive failure kind', () => {
  assert.deepEqual(ERROR_KINDS.filter((kind) => kind.startsWith('archive-') && !seen.has(kind)), []);
});
