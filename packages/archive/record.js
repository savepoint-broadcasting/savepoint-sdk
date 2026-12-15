/**
 * @module record
 * The release record (contract 0.6): what a publisher signs to say "this archive is my package, this version". It names
 * the package, the version, the manifest's sdk range, and the archive's SHA-256 and size, and is signed with Ed25519.
 * A host checks the signature with a public key it ships, then the archive's hash and size, before it opens a byte of
 * the archive. The signature covers the record's canonical JSON: keys sorted, no white space.
 *
 * Keys travel as JWKs (`kty` OKP, `crv` Ed25519). A key's id is its RFC 7638 thumbprint, so a record names the key that
 * signed it and a host can hold several trusted keys, for example while one replaces another.
 */

import { createHash, createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import { failure } from '../validate/failures.js';

/** The record's format name and version; a later format gets a new name. */
export const RECORD_FORMAT = 'savepoint-element-release/1';

const RECORD_FIELDS = ['format', 'package', 'version', 'sdk', 'sha256', 'size'];
const SIGNED_FIELDS = ['record', 'keyId', 'signature'];
const HEX_64 = /^[0-9a-f]{64}$/;
const BASE64URL = /^[A-Za-z0-9_-]+$/;

/**
 * JSON with keys sorted at every level and no white space: the bytes a signature covers.
 * @param {unknown} value plain JSON data
 * @returns {string}
 */
export function canonicalJson(value) {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/**
 * The RFC 7638 thumbprint of an Ed25519 public key, base64url: the id a record names it by.
 * @param {{kty: string, crv: string, x: string}} jwk a public key, or a private key whose public half it reads
 * @returns {string}
 */
export function keyIdOf(jwk) {
  if (jwk?.kty !== 'OKP' || jwk?.crv !== 'Ed25519' || typeof jwk?.x !== 'string') throw new TypeError('An Ed25519 JWK is needed.');
  return createHash('sha256').update(canonicalJson({ crv: jwk.crv, kty: jwk.kty, x: jwk.x })).digest('base64url');
}

/**
 * The record for an archive: its package, version and sdk range from the manifest, and the archive's hash and size.
 * @param {{id: string, version: string, sdk: string}} manifest
 * @param {Uint8Array} archive the archive's bytes
 * @returns {Readonly<object>}
 */
export function releaseRecord(manifest, archive) {
  return Object.freeze({
    format: RECORD_FORMAT,
    package: manifest.id,
    version: manifest.version,
    sdk: manifest.sdk,
    sha256: createHash('sha256').update(archive).digest('hex'),
    size: archive.length,
  });
}

/**
 * Sign a record with an Ed25519 private key.
 * @param {object} record from releaseRecord
 * @param {object} privateJwk the private key as a JWK (`d` present)
 * @returns {{record: object, keyId: string, signature: string}}
 */
export function signRecord(record, privateJwk) {
  const key = createPrivateKey({ key: privateJwk, format: 'jwk' });
  const signature = sign(null, Buffer.from(canonicalJson(record)), key).toString('base64url');
  return { record: { ...record }, keyId: keyIdOf(privateJwk), signature };
}

/**
 * Check a signed record's shape and signature against the keys this host trusts. Nothing about the archive is read.
 * @param {unknown} signed the parsed signed record
 * @param {ReadonlyArray<object>} trustedKeys public keys as JWKs
 * @returns {{failures: ReadonlyArray<object>, record: object|null}}
 */
export function verifySignedRecord(signed, trustedKeys) {
  const shape = shapeProblem(signed);
  if (shape) return { failures: [failure('record-invalid', '', `The release record ${shape}.`)], record: null };
  const key = trustedKeys.find((candidate) => keyIdOf(candidate) === signed.keyId);
  if (!key) return { failures: [failure('record-signature', 'keyId', 'The release record is signed by a key this host does not trust.')], record: null };
  let good = false;
  try {
    const publicKey = createPublicKey({ key: { kty: key.kty, crv: key.crv, x: key.x }, format: 'jwk' });
    good = verify(null, Buffer.from(canonicalJson(signed.record)), publicKey, Buffer.from(signed.signature, 'base64url'));
  } catch {
    good = false;
  }
  if (!good) return { failures: [failure('record-signature', 'signature', 'The release record\'s signature does not match its contents.')], record: null };
  return { failures: [], record: signed.record };
}

/**
 * Whether an archive and its manifest are the ones a verified record names.
 * @param {object} record a record verifySignedRecord accepted
 * @param {Uint8Array} archive
 * @param {{id: string, version: string}} [manifest] once the archive is open
 * @returns {ReadonlyArray<object>} failures, empty when everything matches
 */
export function recordMismatches(record, archive, manifest) {
  const out = [];
  if (archive.length !== record.size) out.push(failure('record-mismatch', 'size', `The archive is ${archive.length} bytes; its release record says ${record.size}.`));
  else if (createHash('sha256').update(archive).digest('hex') !== record.sha256) {
    out.push(failure('record-mismatch', 'sha256', 'The archive\'s SHA-256 differs from its release record: it changed after signing.'));
  }
  if (manifest && (manifest.id !== record.package || manifest.version !== record.version || manifest.sdk !== record.sdk)) {
    out.push(failure('record-mismatch', 'package',
      `The archive holds ${manifest.id} ${manifest.version}; its release record names ${record.package} ${record.version}.`));
  }
  return out;
}

function shapeProblem(signed) {
  if (!signed || typeof signed !== 'object' || Array.isArray(signed)) return 'is not a JSON object';
  const extra = Object.keys(signed).filter((key) => !SIGNED_FIELDS.includes(key));
  if (extra.length) return `has fields it does not define: ${extra.join(', ')}`;
  if (typeof signed.keyId !== 'string' || !BASE64URL.test(signed.keyId)) return 'has no key id';
  if (typeof signed.signature !== 'string' || !BASE64URL.test(signed.signature)) return 'has no signature';
  const record = signed.record;
  if (!record || typeof record !== 'object' || Array.isArray(record)) return 'holds no record';
  const recordExtra = Object.keys(record).filter((key) => !RECORD_FIELDS.includes(key));
  if (recordExtra.length) return `record has fields it does not define: ${recordExtra.join(', ')}`;
  if (record.format !== RECORD_FORMAT) return `is not a ${RECORD_FORMAT} record`;
  for (const key of ['package', 'version', 'sdk']) {
    if (typeof record[key] !== 'string' || !record[key]) return `record has no ${key}`;
  }
  if (typeof record.sha256 !== 'string' || !HEX_64.test(record.sha256)) return 'record has no SHA-256 in lower-case hex';
  if (!Number.isSafeInteger(record.size) || record.size <= 0) return 'record has no size';
  return null;
}
