/**
 * TypeScript declarations for the contract's constants (contract.js), so a host can read them on their own: the
 * versions, the limits, and the key lists a studio uses to refuse chords the browser, the system or the studio keeps.
 */

export declare const CONTRACT_VERSION: string;
export declare const CONTRACT_SEMVER: string;
/** Earlier contracts this one still reads, as semver versions (a package written for one loads unchanged). */
export declare const READS_EARLIER: readonly string[];
/** The contract that added offer text; a package's sdk range must reach it for its strings to carry an offer. */
export declare const OFFER_SINCE: string;
export declare const EXTENDED_PRESETS_SINCE: string;
/** The contract that added double presets, and the patterns one may name. */
export declare const DOUBLE_PRESETS_SINCE: string;
export declare const DOUBLE_PATTERNS: readonly string[];
/** The contract that added watermark.title, and its limits in characters and seconds. */
export declare const WATERMARK_TITLE_SINCE: string;
export declare const TRACK_LAYOUTS_SINCE: string;
export declare const TRACK_COMPONENT_MODES: readonly string[];
/** How a package may be sold (rights.entitlement.sold), and the contract that added the field. */
export declare const SOLD: readonly ['free', 'free-version', 'premium-only', 'broadcast-pass'];
export declare const SOLD_SINCE: string;
export declare const WATERMARK_TITLE_LIMITS: Readonly<{
  maxTextLength: number;
  maxFirstDelaySeconds: number;
  minIntervalSeconds: number;
  maxIntervalSeconds: number;
}>;
/** The .element archive: its extension, the checksums file at its root and the hash it uses (contract 0.6). */
export declare const ARCHIVE: Readonly<{ extension: string; checksums: string; algorithm: string }>;
export declare const FIRST_PARTY_NAMESPACE: string;
export declare const BUILT_IN_MARKS: readonly string[];
/** The one token a strings file may hold, and only in an element's offer.body (contract 0.3). */
export declare const OFFER_BODY_TOKEN: '{{minutes}}';
export declare const LOCALES: readonly string[];
export declare const RESERVED_KINDS: readonly string[];
export declare const LIBRARY_KINDS: Readonly<Record<string, string>>;
export declare const FORMATS: Readonly<Record<string, Readonly<Record<string, unknown>>>>;
export declare const ENGINES: Readonly<Record<string, number>>;
/** Settings that move by themselves (movements.js): the parts of the music, a wander's seconds and the most one layer keeps. */
export declare const MOVEMENTS: Readonly<{
  follows: readonly ['bass', 'mids', 'treble'];
  seconds: Readonly<{ min: number; max: number }>;
  within: Readonly<{ min: number; max: number }>;
  maxBytes: number;
}>;
export declare const HOST_SOURCES: readonly string[];
export declare const MEDIA_KINDS: readonly string[];
export declare const MEDIA_REF_MAX_LENGTH: number;
export declare const TYPE_HINTS: Readonly<Record<string, readonly string[]>>;
export declare const TYPE_FIELDS: Readonly<Record<string, readonly string[]>>;
export declare const RESERVED_FLAGS: readonly string[];
export declare const SETTINGS_RECORD_MAX_BYTES: number;
export declare const STRING_VALUE_MAX_LENGTH: number;
export declare const PRESET_OPACITY_MAX_PRESETS: number;
export declare const PRESET_ID_MAX_LENGTH: number;
/** How many presets one layer may hold staged, and the choices, ranges and defaults of their timing (preset-timing.js). */
export declare const STAGED_MAX_PRESETS: number;
export declare const PRESET_TIMING: Readonly<{
  change: readonly ['spread', 'interval', 'custom'];
  order: readonly ['staged', 'shuffled'];
  transition: readonly ['blend', 'cut'];
  everySeconds: Readonly<{ min: number; max: number; step: number; default: number }>;
  blendSeconds: Readonly<{ min: number; max: number; step: number; default: number }>;
  minTurnSeconds: number;
  minLengthSeconds: number;
}>;
/** The mix's range and what may move it, of a second deck for staged presets (preset-pairs.js). */
export declare const PRESET_PAIRS: Readonly<{
  mix: Readonly<{ min: number; max: number; step: number; default: number }>;
}>;
export declare const CONDITION_MAX_DEPTH: number;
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
export declare const ROLE_EXTENSIONS: Readonly<Record<string, readonly string[]>>;
export declare const ROLE_FOLDERS: Readonly<Record<string, string>>;
export declare const REFUSED_EXTENSIONS: readonly string[];
export declare const WINDOWS_RESERVED_NAMES: readonly string[];

/** Key codes that are modifiers on their own and cannot be a shortcut's key. */
export declare const MODIFIER_CODES: readonly string[];

/** A chord no element may declare as a default, matched on its exact modifiers, with the reason a studio shows. */
export interface ReservedChord {
  readonly code: string;
  readonly ctrl?: boolean;
  readonly shift?: boolean;
  readonly alt?: boolean;
  readonly why: string;
}

export declare const RESERVED_CHORDS: readonly ReservedChord[];
export declare const BUYER_INPUTS: readonly string[];
