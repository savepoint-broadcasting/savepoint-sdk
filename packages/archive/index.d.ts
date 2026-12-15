/**
 * Types for the `.element` archive and its release record (contract 0.6). Node only.
 */

import type { Failure, ValidateOptions } from '../validate/index.js';

export interface PackageFile {
  readonly path: string;
  readonly content: Uint8Array | string;
}

export interface UnpackedFile {
  readonly path: string;
  readonly content: Buffer;
}

export interface ArchiveLimits {
  readonly maxEntries: number;
  readonly maxFileBytes: number;
  readonly maxTotalBytes: number;
  readonly maxArchiveBytes: number;
}

/** The reader's limits, derived from the contract's package limits. */
export declare const ARCHIVE_LIMITS: ArchiveLimits;

/** The release record's format name. */
export declare const RECORD_FORMAT: 'savepoint-element-release/1';

export interface ReleaseRecord {
  readonly format: typeof RECORD_FORMAT;
  readonly package: string;
  readonly version: string;
  readonly sdk: string;
  /** The archive's SHA-256, lower-case hex. */
  readonly sha256: string;
  /** The archive's size in bytes. */
  readonly size: number;
}

export interface SignedRecord {
  readonly record: ReleaseRecord;
  /** The RFC 7638 thumbprint of the signing key's public half. */
  readonly keyId: string;
  /** Ed25519 over the record's canonical JSON, base64url. */
  readonly signature: string;
}

/** An Ed25519 key as a JWK; a private key also carries `d`. */
export interface Ed25519Jwk {
  readonly kty: 'OKP';
  readonly crv: 'Ed25519';
  readonly x: string;
  readonly d?: string;
  readonly kid?: string;
}

export interface PackResult {
  readonly ok: boolean;
  readonly failures: ReadonlyArray<Failure>;
  readonly bytes: Buffer | null;
  readonly manifest: Record<string, unknown> | null;
}

export interface ReadResult {
  readonly failures: ReadonlyArray<Failure>;
  readonly files: UnpackedFile[];
  readonly manifest: Record<string, unknown> | null;
}

export interface VerifyResult extends ReadResult {
  readonly ok: boolean;
}

export interface OpenResult extends VerifyResult {
  readonly record: ReleaseRecord | null;
}

export declare function checksumsText(files: ReadonlyArray<PackageFile>): string;
export declare function packPackage(files: ReadonlyArray<PackageFile>, options?: ValidateOptions): PackResult;
export declare function readPackageArchive(bytes: Uint8Array): ReadResult;
export declare function verifyArchive(bytes: Uint8Array, options?: ValidateOptions): VerifyResult;
export declare function openSignedArchive(
  bytes: Uint8Array,
  signed: unknown,
  trustedKeys: ReadonlyArray<Ed25519Jwk>,
  options?: Pick<ValidateOptions, 'developerMode' | 'hostEngines'>,
): OpenResult;

export declare function canonicalJson(value: unknown): string;
export declare function keyIdOf(jwk: Ed25519Jwk): string;
export declare function releaseRecord(manifest: { id: string; version: string; sdk: string }, archive: Uint8Array): ReleaseRecord;
export declare function signRecord(record: ReleaseRecord, privateJwk: Ed25519Jwk): SignedRecord;
export declare function verifySignedRecord(
  signed: unknown,
  trustedKeys: ReadonlyArray<Ed25519Jwk>,
): { readonly failures: ReadonlyArray<Failure>; readonly record: ReleaseRecord | null };
export declare function recordMismatches(
  record: ReleaseRecord,
  archive: Uint8Array,
  manifest?: { id: string; version: string; sdk: string },
): ReadonlyArray<Failure>;
export declare function crc32(bytes: Uint8Array): number;
