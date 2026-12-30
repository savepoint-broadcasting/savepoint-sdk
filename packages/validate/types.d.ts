/**
 * Types for an element package manifest, its settings declaration and its strings files, contract 0.1.
 * Hand-written to match schema/contract-0/*.json; the JSON Schema files are normative where the two differ.
 */

export type Locale = 'en' | 'es' | 'de' | 'pt' | 'fr' | 'hi' | 'he' | 'ja' | 'ko' | 'ar' | 'zh' | 'zh-Hant';
export type PlatformKey = 'win32-x64' | 'linux-x64' | 'linux-arm64' | 'darwin-x64' | 'darwin-arm64';
export type FormatId = 'butterchurn-eel' | 'canvas2d-builtin' | 'webgl2-builtin';
export type ElementKind =
  | 'visualizer' | 'particles' | 'filter' | 'animation' | 'theme' | 'sound' | 'track' | 'preset-pack' | 'media' | 'overlay'
  | 'transition' | 'control';
export type Surface = 'track-components' | 'studio-source';
export type LibraryDestination = 'audio-library' | 'media-library' | 'font-library' | 'preset-library';

export interface Manifest {
  /** The SDK contract range, such as "^0.1.0". */
  sdk: string;
  /** Reverse-DNS package id in lower case, such as "com.example.visuals". */
  id: string;
  /** Strict semver 2.0.0. */
  version: string;
  /** The first two segments of the package id. */
  publisher: string;
  icon?: string;
  /** Every engine the elements name, as name@major. */
  engines: string[];
  rights: Rights;
  elements: ElementDeclaration[];
}

export interface Rights {
  notices: Notice[];
  terms: Terms;
  entitlement: Entitlement;
  vendorFulfilment?: VendorFulfilment;
}

export interface Notice {
  component: string;
  /** An SPDX identifier or LicenseRef- identifier. */
  licence: string;
  holder: string;
  file: string;
  appliesTo?: string[];
}

export interface Terms {
  id: string;
  version: string;
  files: Partial<Record<Locale, string>> & { en: string };
  commercialUse: 'allowed' | 'with-entitlement' | 'not-allowed' | 'see-terms';
  attribution: { required: boolean; text?: string };
  acceptAtInstall: boolean;
}

export type Entitlement = (
  | { source: 'savepoint' }
  | { source: 'vendor-signed'; keyId: string }
  | { source: 'external'; display: string }
) & { sold?: Sold };

/** How a package is sold (contract 0.7). Absent: read from the watermark, as contract.js SOLD says. */
export type Sold = 'free' | 'free-version' | 'premium-only' | 'broadcast-pass';

export interface VendorFulfilment {
  kind: 'licence-code';
  buyerInputs: Array<'bios_serial'>;
  platforms: PlatformKey[];
}

export interface ElementDeclaration {
  /** The package id, a dot, and one local segment. */
  id: string;
  kind: ElementKind;
  tags?: string[];
  surfaces: Surface[];
  installs?: LibraryDestination;
  runtime: Runtime;
  renders?: FormatId[];
  presetFormat?: FormatId;
  state?: 'none' | 'smoothing' | 'sequential';
  requires: Requires;
  inputs?: Inputs;
  outputs?: Array<'audio'>;
  watermark?: Watermark;
  layout?: { defaults: { width: number; height: number; opacity?: number } };
  settings?: SettingsDeclaration;
  system?: boolean;
  deprecated?: { replacedBy?: string };
  provenance?: Provenance;
  presets?: PresetRecord[];
}

export interface Runtime {
  tier: 0 | 1 | 2;
  format: FormatId;
  engine?: string;
  main?: string;
  /** For canvas2d-builtin and webgl2-builtin only (contract 0.7): the name of a renderer SavePoint ships. */
  renderer?: string;
}

export interface Requires {
  graphics: 'none' | 'canvas2d' | 'webgl2' | 'webgpu' | 'native';
  gpu?: 'none' | 'preferred' | 'required';
  softwareGraphics?: 'ok' | 'slow' | 'unsupported';
  nativeApi?: 'd3d9' | 'd3d11' | 'opengl-3.3' | 'vulkan';
  minCores?: number;
  minMemoryMB?: number;
  platforms: Array<'any' | PlatformKey>;
  desktopApp: boolean;
}

export interface Inputs {
  audio?: Array<'levels' | 'spectrum' | 'waveform'>;
  track?: boolean;
  media?: boolean;
}

export interface Watermark {
  applies: boolean;
  removedBy?: 'watermark_off' | 'vendor-binary';
  /** A PNG under elements/<local>/, "host-standard" or, for a first-party element, "element-title". */
  mark?: string;
  placement?: 'bottom-right' | 'bottom-left' | 'top-right' | 'top-left';
  /** With mark "element-title" (contract 0.6): the words drawn, when they first show and how often they return. */
  title?: WatermarkTitle;
}

/**
 * The title an element-title watermark draws (contract 0.6). The host counts from the moment the layer goes on air. An
 * element-title mark without one draws the element's name from its strings.
 */
export interface WatermarkTitle {
  /** Plain text, up to WATERMARK_TITLE_LIMITS.maxTextLength characters. */
  text: string;
  /** Seconds on air before the first showing, 0 to maxFirstDelaySeconds. */
  firstDelaySeconds: number;
  /** Seconds between showings after the first, minIntervalSeconds to maxIntervalSeconds. */
  intervalSeconds: number;
}

export interface Provenance {
  takedownContact: string;
  textures?: string[];
  packaging?: { component: string; licence: string; holder: string; file?: string };
}

export interface PresetRecord {
  id: string;
  file: string;
  title: string;
  authors: string[];
  source: string;
  originalSha256?: string;
  licenceStatus: 'licensed' | 'partner-granted' | 'vendor-owned' | 'unlicensed-assumed-free';
  licence?: string;
  grantRef?: string;
  commercialUse?: boolean;
  attribution?: string;
  takedownContact?: string;
  convertedBy?: string;
  conversion?: { converter: string; version: string; warnings?: string[]; failures?: string[] };
  thumbnail?: string;
  redistributable: boolean;
}

export interface SettingsDeclaration {
  settingsVersion: number;
  groups: Array<{
    id: string;
    collapsed?: boolean;
    /** The bool parameter of this group that turns all of it on and off (since SDK 0.14.0). */
    switch?: string;
    /** With `switch`: the slider of this group a host shows first. */
    lead?: string;
  }>;
  parameters: Parameter[];
  migrations?: Migration[];
  factoryPresets?: Array<{ id: string; values: Record<string, unknown> }>;
}

interface ParameterBase {
  id: string;
  group: string;
  visibleWhen?: Condition;
  enabledWhen?: Condition;
  flags?: Array<'automatable' | 'hidden' | 'advanced' | 'noPreview'>;
  deprecated?: { replacedBy?: string };
}

export type Unit = '%' | 's' | 'ms' | 'px' | 'deg' | 'dB' | 'x';

export interface BoolParameter extends ParameterBase { type: 'bool'; hint?: 'checkbox' | 'switch'; default: boolean }
export interface IntParameter extends ParameterBase {
  type: 'int'; hint?: 'slider' | 'number'; default: number | null; min: number; max: number; step?: number; unit?: Unit;
  /** Contract 0.7: the value may be null, for a number left blank. */
  nullable?: boolean;
}
export interface FloatParameter extends ParameterBase {
  type: 'float'; hint?: 'slider' | 'number'; default: number | null; min: number; max: number; step?: number; unit?: Unit;
  /** Contract 0.7: the value may be null, for a number left blank. */
  nullable?: boolean;
}
export interface EnumParameter extends ParameterBase {
  type: 'enum'; hint?: 'select' | 'stepper' | 'segmented'; default: string; values: string[];
}
export interface StringParameter extends ParameterBase { type: 'string'; default: string; maxLength?: number; multiline?: boolean }
export interface ColorParameter extends ParameterBase { type: 'color'; default: string; alpha?: boolean }
export interface AssetParameter extends ParameterBase {
  type: 'asset'; hint?: 'select' | 'browser' | 'stepper'; source: 'presets' | 'media' | 'fonts'; nullable?: boolean; multiple?: boolean; default: string | string[] | null;
}
export interface ActionParameter extends ParameterBase {
  type: 'action'; hint?: 'button'; defaultKeys?: KeyChord[]; effect?: ActionEffect;
}

export type Parameter =
  | BoolParameter | IntParameter | FloatParameter | EnumParameter | StringParameter | ColorParameter | AssetParameter | ActionParameter;

export interface KeyChord { code: string; ctrl?: boolean; shift?: boolean; alt?: boolean; meta?: boolean }

export type ActionEffect =
  | { kind: 'randomize'; params: string[] }
  | { kind: 'reset'; params: string[] }
  | { kind: 'reset'; group: string };

export type Condition =
  | { param: string; eq: unknown }
  | { param: string; neq: unknown }
  | { param: string; in: unknown[] }
  | { param: string; notIn: unknown[] }
  | { param: string; truthy: true }
  | { param: string; falsy: true }
  | { param: string; mediaKind: Array<'image' | 'animated-image' | 'video'> }
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition };

export type MigrationStep =
  | { rename: { from: string; to: string } }
  | { remove: { id: string } }
  | { mapValues: { id: string; map: Record<string, string> } }
  | { scale: { id: string; factor: number } }
  | { coerceBool: { id: string } }
  | { fill: { id: string; value: unknown } };

export interface Migration { from: number; to: number; steps: MigrationStep[] }

export interface StringsFile {
  package?: { name?: string; description?: string; fulfilment?: { name?: string; instructions?: string } };
  element?: Record<string, ElementStrings>;
}

export interface ElementStrings {
  name?: string;
  description?: string;
  params?: Record<string, { label?: string; help?: string; deprecated?: string; options?: Record<string, string> }>;
  groups?: Record<string, string>;
  actions?: Record<string, string>;
  presets?: Record<string, string>;
  /**
   * Offer text (contract 0.3), for an element whose watermark applies with removedBy watermark_off. The host shows it
   * with its own button, which a package cannot label or point. `body` may hold OFFER_BODY_TOKEN, `{{minutes}}`.
   */
  offer?: { title?: string; body?: string };
}
