/**
 * TypeScript declarations for the element package validator, contract 0.1 (index.js).
 */

import type { FormatId, Locale, Manifest, SettingsDeclaration, StringsFile } from './types.js';

export type * from './types.js';

/** Every failure kind. A kind keeps its meaning once published; later contracts only add kinds. */
export type ErrorKind =
  | 'field-missing' | 'field-unknown' | 'field-type' | 'field-value' | 'field-form' | 'field-length' | 'field-range'
  | 'field-count' | 'field-duplicate' | 'field-name' | 'field-not-allowed' | 'sdk-range-invalid'
  | 'sdk-newer-contract' | 'sdk-older-contract' | 'version-prerelease' | 'namespace-reserved' | 'publisher-mismatch'
  | 'element-id-prefix' | 'element-id-duplicate' | 'engine-unknown' | 'engine-newer' | 'engine-retired'
  | 'engine-unavailable' | 'engines-mismatch' | 'kind-reserved' | 'kind-format-mismatch' | 'runtime-tier-mismatch'
  | 'runtime-engine-mismatch' | 'renders-mismatch' | 'surface-not-allowed' | 'surfaces-empty' | 'installs-mismatch'
  | 'state-not-allowed' | 'input-not-allowed' | 'output-not-allowed' | 'requires-mismatch' | 'first-party-only'
  | 'watermark-incomplete' | 'settings-missing' | 'attribution-text-missing' | 'entitlement-fields'
  | 'fulfilment-source' | 'path-wrong-folder' | 'preset-licence-fields' | 'preset-not-redistributable'
  | 'preset-id-duplicate' | 'preset-file-duplicate' | 'text-markup' | 'param-id-duplicate' | 'group-id-duplicate'
  | 'group-unknown' | 'group-missing' | 'group-empty' | 'group-switch-invalid' | 'param-default-invalid' | 'param-range-invalid'
  | 'param-replaced-by-unknown' | 'flag-reserved' | 'condition-shape' | 'condition-param-unknown'
  | 'condition-value-invalid' | 'condition-cycle' | 'condition-too-deep' | 'key-modifier-only' | 'key-altgr'
  | 'key-reserved' | 'key-duplicate' | 'effect-invalid' | 'migration-chain' | 'migration-id-unknown'
  | 'migration-step-invalid' | 'migration-value-invalid' | 'factory-preset-duplicate' | 'factory-preset-invalid'
  | 'settings-too-large' | 'listing-invalid' | 'manifest-file-missing' | 'path-invalid' | 'path-case-collision'
  | 'file-not-regular' | 'file-not-listed' | 'file-missing' | 'file-type-refused' | 'file-extension-not-allowed'
  | 'file-content-missing' | 'file-content-mismatch' | 'file-size-mismatch' | 'file-too-large' | 'package-too-large'
  | 'package-too-many-files' | 'json-invalid' | 'image-too-large' | 'icon-size' | 'notice-applies-unmatched'
  | 'preset-javascript' | 'preset-format-invalid' | 'preset-too-large' | 'strings-english-missing'
  | 'strings-locale-unknown' | 'strings-key-missing' | 'strings-key-unknown' | 'strings-markup' | 'strings-empty'
  | 'archive-invalid' | 'archive-too-large' | 'archive-encrypted' | 'archive-method' | 'archive-entry-not-file'
  | 'archive-entry-duplicate' | 'archive-entry-corrupt' | 'archive-checksums' | 'record-invalid' | 'record-signature'
  | 'record-mismatch';

/** One failure: a stable kind, the field path it concerns, a message for a person, and the file when there is one. */
export interface Failure {
  readonly kind: ErrorKind;
  readonly path: string;
  readonly message: string;
  readonly file?: string;
}

export interface ValidationResult {
  readonly ok: boolean;
  readonly failures: ReadonlyArray<Failure>;
}

export interface ValidateOptions {
  /** The package ships inside the SavePoint client. */
  bundled?: boolean;
  /**
   * The package came in an archive whose release record carries SavePoint's signature, checked by the host with a key it
   * ships (contract 0.6). Only a bundled or signed package may use fm.savepoint.
   */
  signed?: boolean;
  /** Accept pre-release package versions. */
  developerMode?: boolean;
  /** The engines the calling host ships, as name@major. */
  hostEngines?: string[];
}

/** One entry of a package's file listing, with its path relative to the package root. */
export interface PackageFile {
  path: string;
  kind?: 'file' | 'directory' | 'symlink' | 'other';
  size?: number;
  /** The hard link count, when the caller knows it; more than 1 is refused. */
  links?: number;
  /** Required for every file: the type of each file is read from its content. */
  content?: string | Uint8Array;
}

/** How a format may be drawn on track-components (contract 0.7); false means it runs in the studio only. */
export type TrackComponentMode = 'chunked' | 'baked';

export interface FormatRule {
  readonly tier: 0 | 1 | 2;
  readonly engine: string;
  readonly kinds: ReadonlyArray<string>;
  readonly graphics: string;
  /** The extension of the format's data files, or null for a format with none (canvas2d-builtin). */
  readonly extension: string | null;
  /** Whether an element plays presets in this format, and so lists it in renders. */
  readonly presets: boolean;
  readonly trackComponents: TrackComponentMode | false;
  /** Whether only a first-party package shipped inside SavePoint may use the format. */
  readonly bundledOnly: boolean;
  /** Whether the format's engine reads a layer's `movements` (movements.js, since SDK 0.14.0). */
  readonly movesSettings: boolean;
}

export declare const CONTRACT_VERSION: '0.7';
export declare const CONTRACT_SEMVER: '0.7.0';
/** The contract that added canvas2d-builtin and baked formats on track-components. */
export declare const TRACK_LAYOUTS_SINCE: '0.7.0';
/** How a package may be sold (`rights.entitlement.sold`, since SDK 0.11.0), and the contract that added the field. */
export declare const SOLD: readonly ['free', 'free-version', 'premium-only', 'broadcast-pass'];
export declare const SOLD_SINCE: '0.7.0';
export declare const TRACK_COMPONENT_MODES: ReadonlyArray<TrackComponentMode>;
/** The kinds of media file a mediaKind condition tests (contract 0.7). */
export declare const MEDIA_KINDS: ReadonlyArray<'image' | 'animated-image' | 'video'>;
/** Earlier contracts this one still reads, as semver versions (a package written for one loads unchanged). */
export declare const READS_EARLIER: ReadonlyArray<string>;
/** The one token a strings file may hold, and only in an element's offer.body (contract 0.3). */
export declare const OFFER_BODY_TOKEN: '{{minutes}}';
export declare const ERROR_KINDS: ReadonlyArray<ErrorKind>;
export declare const LOCALES: ReadonlyArray<Locale>;
export declare const ENGINES: Readonly<Record<string, number>>;
export declare const FORMATS: Readonly<Record<FormatId, FormatRule>>;
/** The `.element` archive's file name extension, the checksums file at its root and the hash it uses (contract 0.6). */
export declare const ARCHIVE: Readonly<{ extension: '.element'; checksums: 'checksums.json'; algorithm: 'sha256' }>;
/** The limits of watermark.title, in characters and seconds (contract 0.6). */
export declare const WATERMARK_TITLE_LIMITS: Readonly<{
  maxTextLength: number;
  maxFirstDelaySeconds: number;
  minIntervalSeconds: number;
  maxIntervalSeconds: number;
}>;
export declare const LIMITS: Readonly<{
  maxFiles: number;
  maxFileBytes: number;
  maxPackageBytes: number;
  maxPresetBytes: number;
  maxImagePixels: number;
  maxPathLength: number;
  maxSegmentLength: number;
  iconSize: number;
}>;

export declare const MANIFEST_SCHEMA_ID: 'urn:savepoint:elements:contract-0:manifest';
export declare const PARAMETERS_SCHEMA_ID: 'urn:savepoint:elements:contract-0:parameters';
export declare const STRINGS_SCHEMA_ID: 'urn:savepoint:elements:contract-0:strings';
export declare const MANIFEST_SCHEMA: Readonly<Record<string, unknown>>;
export declare const PARAMETERS_SCHEMA: Readonly<Record<string, unknown>>;
export declare const STRINGS_SCHEMA: Readonly<Record<string, unknown>>;

/** Validate a manifest on its own: the schema, then every manifest rule. */
export declare function validateManifest(manifest: unknown, options?: ValidateOptions): ValidationResult;

/** Validate a whole package: the manifest, every listed file, the presets and the strings files. */
export declare function validatePackage(manifest: unknown, files: ReadonlyArray<PackageFile>, options?: ValidateOptions): ValidationResult;

/** Validate a package's strings files against its manifest. */
export declare function validateStrings(
  manifest: unknown,
  stringsByLocale: Partial<Record<Locale, StringsFile | unknown>>,
  options?: ValidateOptions,
): ValidationResult;

/** Validate one element's settings declaration on its own. */
export declare function validateDeclaration(settings: SettingsDeclaration | unknown): ValidationResult;

/** Validate one preset file in the butterchurn-eel format. */
export declare function validatePresetFile(content: string | Uint8Array | Record<string, unknown>, name?: string): ValidationResult;

/** Every strings key a valid manifest needs in English, and every key a strings file may hold. */
export declare function stringKeys(manifest: Manifest): { required: string[]; allowed: string[] };


export * from './settings.js';
export * from './preset-timing.js';
export * from './preset-pairs.js';
export * from './movements.js';
export { MOVEMENTS, PRESET_TIMING, STAGED_MAX_PRESETS } from './contract.js';

/** A names list (names-v0.js; published as review/names/v<N>.json). */
export interface NamesList {
  version: number;
  reserved: { publisher: string; why: string; names: ReadonlyArray<string> };
  flagged: ReadonlyArray<{ group: string; why: string; names: ReadonlyArray<string> }>;
}

/** One name found by checkNames: which name, in which field, the field's text (up to 120 characters) and why. */
export interface NameFinding {
  name: string;
  group: string;
  where: string;
  text: string;
  why: string;
}

/** What checkNames found: blocked names the reviewer rejects, and flagged names a person reads in context. */
export interface NamesResult {
  list: number;
  blocked: NameFinding[];
  flagged: NameFinding[];
}

/** The blocked and reserved names list, version 0. */
export declare const NAMES_V0: Readonly<NamesList>;

/** The review-time names check (checklist v0 line C4). Never part of validatePackage. Since SDK 0.4.0. */
export declare function checkNames(manifest: unknown, files?: ReadonlyArray<PackageFile>, list?: NamesList): NamesResult;
