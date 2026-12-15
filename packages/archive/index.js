/**
 * @module archive
 * The `.element` archive (contract 0.6): a package folder in one ZIP, with `manifest.json` and `checksums.json` at its
 * root. Node only; the validator itself stays free of Node modules.
 *
 *   packPackage(files, options)          validate a folder's files, then write the archive (the same bytes every time)
 *   readPackageArchive(bytes)            unpack and check every file against checksums.json, validating nothing else
 *   verifyArchive(bytes, options)        readPackageArchive, then the validator
 *   openSignedArchive(bytes, signed, keys, options)
 *                                        a host's whole check: the record's signature, the archive's hash and size,
 *                                        the files, then the validator with `signed` set
 *
 * `checksums.json` is `{ "algorithm": "sha256", "files": { "<path>": "<hex>" } }`, listing every other file once, sorted
 * by path. It is not a package file: the validator never sees it, and a package may not hold a file of that name.
 */

import { createHash } from 'node:crypto';
import { ARCHIVE, LIMITS } from '../validate/contract.js';
import { failure, result } from '../validate/failures.js';
import { validatePackage } from '../validate/index.js';
import { readZip, writeZip } from './zip.js';
import { recordMismatches, verifySignedRecord } from './record.js';

export { canonicalJson, keyIdOf, RECORD_FORMAT, recordMismatches, releaseRecord, signRecord, verifySignedRecord } from './record.js';
export { crc32 } from './zip.js';

const MANIFEST = 'manifest.json';
const HEX_64 = /^[0-9a-f]{64}$/;

/**
 * The reader's limits, from the contract's: one entry more than a package may hold (the checksums file), and room for
 * the checksums file and the ZIP headers on top of the package's own size.
 */
export const ARCHIVE_LIMITS = Object.freeze({
  maxEntries: LIMITS.maxFiles + 1,
  maxFileBytes: LIMITS.maxFileBytes,
  maxTotalBytes: LIMITS.maxPackageBytes + 1024 * 1024,
  maxArchiveBytes: LIMITS.maxPackageBytes + 4 * 1024 * 1024,
});

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex');
const byPath = (a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);
const asBytes = (content) => (typeof content === 'string' ? Buffer.from(content, 'utf8') : Buffer.from(content));

/**
 * The checksums file's text for a package's files: sorted, two-space indented, ending in a newline.
 * @param {ReadonlyArray<{path: string, content: Uint8Array|string}>} files
 * @returns {string}
 */
export function checksumsText(files) {
  const listed = {};
  for (const file of [...files].sort(byPath)) listed[file.path] = sha256(asBytes(file.content));
  return `${JSON.stringify({ algorithm: ARCHIVE.algorithm, files: listed }, null, 2)}\n`;
}

/**
 * Validate a package's files and write its archive. manifest.json comes first, checksums.json second, and every other
 * file after them in path order, so the same files give the same bytes whatever order they are passed in.
 * @param {ReadonlyArray<{path: string, content: Uint8Array|string}>} files the package folder, paths relative to its root
 * @param {import('../validate/index.js').ValidateOptions} [options] as the validator's; a first-party package being
 *   prepared for signing passes `signed: true`
 * @returns {{ok: boolean, failures: ReadonlyArray<object>, bytes: Buffer|null, manifest: object|null}}
 */
export function packPackage(files, options) {
  const reserved = files.find((file) => file.path === ARCHIVE.checksums);
  if (reserved) return packFailure([failure('archive-checksums', '', `A package may not hold ${ARCHIVE.checksums}; pack writes it.`, ARCHIVE.checksums)]);
  const manifestFile = files.find((file) => file.path === MANIFEST);
  if (!manifestFile) return packFailure([failure('manifest-file-missing', '', 'The package has no manifest.json at its root.')]);
  let manifest;
  try {
    manifest = JSON.parse(asBytes(manifestFile.content).toString('utf8'));
  } catch {
    return packFailure([failure('json-invalid', '', 'manifest.json is not valid JSON.', MANIFEST)]);
  }
  const checked = validatePackage(manifest, files, options);
  if (!checked.ok) return { ok: false, failures: checked.failures, bytes: null, manifest };
  const rest = files.filter((file) => file.path !== MANIFEST).sort(byPath);
  const entries = [
    { path: MANIFEST, content: asBytes(manifestFile.content) },
    { path: ARCHIVE.checksums, content: Buffer.from(checksumsText(files), 'utf8') },
    ...rest.map((file) => ({ path: file.path, content: asBytes(file.content) })),
  ];
  return { ok: true, failures: [], bytes: writeZip(entries), manifest };
}

/**
 * Unpack an archive and check every file against checksums.json. The package's own rules are not checked here.
 * @param {Uint8Array} bytes
 * @returns {{failures: ReadonlyArray<object>, files: Array<{path: string, content: Buffer}>, manifest: object|null}}
 */
export function readPackageArchive(bytes) {
  const unpacked = readZip(bytes, ARCHIVE_LIMITS);
  if (unpacked.failures.length) return { failures: unpacked.failures, files: [], manifest: null };
  const checksumsEntry = unpacked.entries.find((entry) => entry.path === ARCHIVE.checksums);
  const files = unpacked.entries.filter((entry) => entry.path !== ARCHIVE.checksums);
  const problems = checksumProblems(checksumsEntry, files);
  if (problems.length) return { failures: problems, files: [], manifest: null };
  const manifestFile = files.find((file) => file.path === MANIFEST);
  if (!manifestFile) return { failures: [failure('manifest-file-missing', '', 'The archive has no manifest.json at its root.')], files: [], manifest: null };
  try {
    return { failures: [], files, manifest: JSON.parse(manifestFile.content.toString('utf8')) };
  } catch {
    return { failures: [failure('json-invalid', '', 'manifest.json is not valid JSON.', MANIFEST)], files: [], manifest: null };
  }
}

/**
 * Unpack an archive, check its checksums, then validate the package in it.
 * @param {Uint8Array} bytes
 * @param {import('../validate/index.js').ValidateOptions} [options]
 * @returns {{ok: boolean, failures: ReadonlyArray<object>, files: Array<{path: string, content: Buffer}>, manifest: object|null}}
 */
export function verifyArchive(bytes, options) {
  const read = readPackageArchive(bytes);
  if (read.failures.length) return { ...result(read.failures), files: [], manifest: read.manifest };
  const checked = validatePackage(read.manifest, read.files, options);
  return { ...checked, files: checked.ok ? read.files : [], manifest: read.manifest };
}

/**
 * A host's whole check of a downloaded package, in the order that opens nothing untrusted: the record's signature
 * against the keys the host ships, the archive's size and SHA-256 against the record, then the files and their
 * checksums, the manifest against the record, and finally the validator with `signed` set.
 * @param {Uint8Array} bytes the archive
 * @param {unknown} signed the parsed signed release record
 * @param {ReadonlyArray<object>} trustedKeys the host's public keys, as JWKs
 * @param {{developerMode?: boolean, hostEngines?: string[]}} [options] the validator's other options
 * @returns {{ok: boolean, failures: ReadonlyArray<object>, files: Array<{path: string, content: Buffer}>, manifest: object|null, record: object|null}}
 */
export function openSignedArchive(bytes, signed, trustedKeys, options = {}) {
  const verified = verifySignedRecord(signed, trustedKeys);
  if (verified.failures.length) return { ...result(verified.failures), files: [], manifest: null, record: null };
  const before = recordMismatches(verified.record, bytes);
  if (before.length) return { ...result(before), files: [], manifest: null, record: verified.record };
  const read = readPackageArchive(bytes);
  if (read.failures.length) return { ...result(read.failures), files: [], manifest: read.manifest, record: verified.record };
  const after = recordMismatches(verified.record, bytes, read.manifest);
  if (after.length) return { ...result(after), files: [], manifest: read.manifest, record: verified.record };
  const checked = validatePackage(read.manifest, read.files, { ...options, bundled: false, signed: true });
  return { ...checked, files: checked.ok ? read.files : [], manifest: read.manifest, record: verified.record };
}

function checksumProblems(checksumsEntry, files) {
  const bad = (message, file) => [failure('archive-checksums', '', message, file)];
  if (!checksumsEntry) return bad(`The archive has no ${ARCHIVE.checksums} at its root.`);
  let parsed;
  try {
    parsed = JSON.parse(checksumsEntry.content.toString('utf8'));
  } catch {
    return bad(`${ARCHIVE.checksums} is not valid JSON.`, ARCHIVE.checksums);
  }
  const listed = parsed?.files;
  const shapeOk = parsed && typeof parsed === 'object' && parsed.algorithm === ARCHIVE.algorithm
    && Object.keys(parsed).length === 2 && listed && typeof listed === 'object' && !Array.isArray(listed);
  if (!shapeOk) return bad(`${ARCHIVE.checksums} must be { "algorithm": "${ARCHIVE.algorithm}", "files": { path: hex } }.`, ARCHIVE.checksums);
  const out = [];
  const present = new Set(files.map((file) => file.path));
  for (const path of Object.keys(listed)) {
    if (!present.has(path)) out.push(...bad(`${ARCHIVE.checksums} lists "${path}", which the archive does not hold.`, path));
  }
  for (const file of files) {
    const expected = listed[file.path];
    if (expected === undefined) out.push(...bad(`The archive holds "${file.path}", which ${ARCHIVE.checksums} does not list.`, file.path));
    else if (typeof expected !== 'string' || !HEX_64.test(expected)) out.push(...bad(`${ARCHIVE.checksums} gives "${file.path}" a hash that is not lower-case SHA-256 hex.`, file.path));
    else if (expected !== sha256(file.content)) out.push(...bad(`"${file.path}" differs from its SHA-256 in ${ARCHIVE.checksums}.`, file.path));
  }
  return out;
}

function packFailure(failures) {
  return { ok: false, failures, bytes: null, manifest: null };
}
