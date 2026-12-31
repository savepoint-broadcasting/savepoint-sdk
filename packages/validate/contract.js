/**
 * @module contract
 * The contract constants of SDK contract 0.7: the version, the closed lists and the limits.
 *
 * These are fixed in code on purpose. Vendors' tools, the store's intake and every host run the same validator
 * release, so a limit that one party could tune would let a package pass in one place and fail in another. A value
 * changes only with a new contract version. Contract 0.x lasts until the store opens, and a 0.x minor may break.
 */

/** The contract this validator implements, as MAJOR.MINOR. */
export const CONTRACT_VERSION = '0.7';

/** The same contract as a semver version, which the manifest's `sdk` range is tested against. */
export const CONTRACT_SEMVER = '0.7.0';

/**
 * Earlier contracts this one still reads, as semver versions. Contracts 0.3 to 0.7 only add (offer text; extended
 * presets; double presets; the title watermark's own words and timing; track layouts), so a package written for 0.2 to
 * 0.6 loads unchanged; it may use nothing a later contract added (`OFFER_SINCE`, `EXTENDED_PRESETS_SINCE`,
 * `DOUBLE_PRESETS_SINCE`, `WATERMARK_TITLE_SINCE`, `TRACK_LAYOUTS_SINCE`).
 */
export const READS_EARLIER = Object.freeze(['0.6.0', '0.5.0', '0.4.0', '0.3.0', '0.2.0']);

/** The contract that added offer text: a package's `sdk` range must reach it for its strings to carry an offer. */
export const OFFER_SINCE = '0.3.0';

/**
 * The contract that added extended presets: up to 16 custom waves and 16 custom shapes, and preset sprites. A package's
 * `sdk` range must reach it for its presets to use either.
 */
export const EXTENDED_PRESETS_SINCE = '0.4.0';

/**
 * The contract that added double presets: two presets in one file, mixed for as long as they show. A package's `sdk`
 * range must reach it for a preset file to hold one.
 */
export const DOUBLE_PRESETS_SINCE = '0.5.0';

/**
 * The contract that added `watermark.title`: the words an `element-title` watermark draws, when it first shows and how
 * often it returns. A package's `sdk` range must reach it for an element to carry one.
 */
export const WATERMARK_TITLE_SINCE = '0.6.0';

/**
 * The contract that opened track layouts (`track-components`) to more than one way of drawing: the `canvas2d-builtin`
 * format, and a baked format (`butterchurn-eel`) there. A package's `sdk` range must reach it for an element to use
 * either.
 */
export const TRACK_LAYOUTS_SINCE = '0.7.0';

/**
 * How a package is sold (`rights.entitlement.sold`, contract 0.7). `free` costs nothing. `free-version` is free with a
 * watermark that a purchase lifts. `premium-only` has no free version: a host uses its elements only under a purchase.
 * `broadcast-pass` (since SDK 0.14.0) comes with SavePoint's Broadcast Pass and is for first-party packages only: a host uses its
 * elements only while the install has a pass, a trial included.
 * The field is optional. A host reads a package without it from its watermark: one with a watermark a purchase lifts has
 * a free version, and any other is free.
 */
export const SOLD = Object.freeze(['free', 'free-version', 'premium-only', 'broadcast-pass']);

/** The contract that added `rights.entitlement.sold`. A package's `sdk` range must reach it for the package to say it. */
export const SOLD_SINCE = '0.7.0';

/**
 * The limits of `watermark.title`, in characters and seconds. The first showing may come at once or up to an hour in;
 * the title returns at most once a minute and at least once a day.
 */
export const WATERMARK_TITLE_LIMITS = Object.freeze({
  maxTextLength: 40,
  maxFirstDelaySeconds: 3600,
  minIntervalSeconds: 60,
  maxIntervalSeconds: 86400,
});

/**
 * The `.element` archive (contract 0.6): a ZIP holding the package folder, with `manifest.json` at its root and
 * `checksums.json` beside it. The checksums file lists the SHA-256 of every other file and is not itself a package file:
 * the validator never sees it. `packages/archive/` writes and reads the archive.
 */
export const ARCHIVE = Object.freeze({
  extension: '.element',
  checksums: 'checksums.json',
  algorithm: 'sha256',
});

/**
 * How a double preset divides the picture between its two presets: `uniform` mixes them evenly over all of it, and every
 * other pattern gives each preset its own area, through a soft edge. A host's engine draws each of them.
 */
export const DOUBLE_PATTERNS = Object.freeze([
  'uniform', 'wipe', 'plasma', 'circle', 'plasma-2', 'plasma-3', 'square', 'triangle', 'star', 'rings',
  'spiral', 'spiral-2', 'spiral-3', 'horizontal', 'vertical', 'curtain', 'stripes', 'arrow', 'corner', 'patches',
]);

/** The publisher namespace reserved for packages SavePoint itself ships. */
export const FIRST_PARTY_NAMESPACE = 'fm.savepoint';

/**
 * Watermark marks that name no package file. `host-standard` is the host's own tile, drawn in a corner over the layer.
 * `element-title` (contract 0.2) is a periodic title the element draws inside its engine, so the engine's own effects
 * can carry it, and stops drawing while the host's licence flag `watermarkOff` is set. It is for first-party elements only,
 * because a third-party element could simply not draw it.
 */
export const BUILT_IN_MARKS = Object.freeze(['host-standard', 'element-title']);

/**
 * The one token a strings file may hold (contract 0.3), and only in an element's `offer.body`: the host replaces it
 * with the element's watermark interval in minutes. Every other text stays plain, with no interpolation.
 */
export const OFFER_BODY_TOKEN = '{{minutes}}';

/**
 * The locales a strings file or a terms file may use; English is required. Arabic, Chinese (`zh`, simplified) and
 * traditional Chinese (`zh-Hant`) since SDK 0.13.0.
 */
export const LOCALES = Object.freeze(['en', 'es', 'de', 'pt', 'fr', 'hi', 'he', 'ja', 'ko', 'ar', 'zh', 'zh-Hant']);

/** Kinds a contract 0.x manifest names but refuses: UI controls and transitions come later. */
export const RESERVED_KINDS = Object.freeze(['transition', 'control']);

/** Kinds whose elements install into a library rather than being placed as layers, with the library each uses. */
export const LIBRARY_KINDS = Object.freeze({
  'preset-pack': 'preset-library',
  track: 'audio-library',
  sound: 'audio-library',
  media: 'media-library',
});

/**
 * How a format may be drawn on `track-components` (contract 0.7); a format with `trackComponents: false` runs in the
 * studio only. `chunked`: the host draws any frame on its own, so pre-render may split a track into chunks across
 * threads, and the element's state must be none or smoothing. `baked`: the host renders the whole track once, in order
 * and from the track's own decoded audio, before the track airs, so a sequential state and waveform audio are allowed.
 */
export const TRACK_COMPONENT_MODES = Object.freeze(['chunked', 'baked']);

/**
 * The formats contract 0.7 accepts, each with the tier of its content, the engine that plays it, the kinds that may
 * use it, the graphics it needs, the extension of its data files (null when it has none), whether an element plays
 * presets in it, how it may appear on `track-components` (a `TRACK_COMPONENT_MODES` value, or false), whether only a
 * package shipped inside SavePoint may use it, and whether its engine moves settings by itself (movements.js, since SDK 0.14.0).
 *
 * `butterchurn-eel` is Butterchurn 3 preset JSON whose equations travel as EEL source, run by SavePoint's WASM-only
 * engine copy; the JavaScript preset form is refused. Since contract 0.7 it is baked on `track-components`.
 *
 * `canvas2d-builtin` (contract 0.7) is one of SavePoint's own renderers, drawn on the 2D canvas the host shares between
 * its pre-render workers and the browser. The package carries no code: `runtime.renderer` names a renderer the host
 * already ships, so only a package shipped inside SavePoint may use the format.
 *
 * `webgl2-builtin` (contract 0.7, since SDK 0.14.0) is the same for SavePoint's renderers that draw on a WebGL 2 canvas of
 * their own. Their frames follow one another, so it is baked on `track-components`, and the layers below may show through it.
 */
export const FORMATS = Object.freeze({
  'butterchurn-eel': Object.freeze({
    tier: 1,
    engine: 'butterchurn@3',
    kinds: Object.freeze(['visualizer', 'preset-pack']),
    graphics: 'webgl2',
    extension: '.json',
    presets: true,
    trackComponents: 'baked',
    bundledOnly: false,
    movesSettings: false,
  }),
  'canvas2d-builtin': Object.freeze({
    tier: 1,
    engine: 'canvas2d@1',
    kinds: Object.freeze(['visualizer', 'animation', 'overlay']),
    graphics: 'canvas2d',
    extension: null,
    presets: false,
    trackComponents: 'chunked',
    bundledOnly: true,
    movesSettings: false,
  }),
  'webgl2-builtin': Object.freeze({
    tier: 1,
    engine: 'webgl2@1',
    kinds: Object.freeze(['visualizer', 'animation', 'overlay']),
    graphics: 'webgl2',
    extension: null,
    presets: false,
    trackComponents: 'baked',
    bundledOnly: true,
    movesSettings: true,
  }),
});

/**
 * Settings that move by themselves (movements.js, since SDK 0.14.0): the parts of the music one may follow, the seconds a
 * wandering one may stay with one mind, the seconds one that follows the music may take on its way (since 0.15.0), and the most
 * the movements of one layer may take as JSON.
 */
export const MOVEMENTS = Object.freeze({
  follows: Object.freeze(['bass', 'mids', 'treble']),
  seconds: Object.freeze({ min: 2, max: 600 }),
  within: Object.freeze({ min: 0.1, max: 60 }),
  maxBytes: 16 * 1024,
});

/** Engine names this contract knows, with the one major each supports. */
export const ENGINES = Object.freeze({ butterchurn: 3, canvas2d: 1, webgl2: 1 });

/**
 * The host sources an asset parameter may draw from. `presets` is the preset library. Since contract 0.7, `media` is the
 * station's media library, for first-party elements only, and the value is the file's path there; `fonts` is the
 * host's font library, and the value is the font's family name.
 */
export const HOST_SOURCES = Object.freeze(['presets', 'media', 'fonts']);

/**
 * The kinds of media file a `mediaKind` condition tests (contract 0.7). The host decides a file's kind, since it owns
 * the media library: an `animated-image` is a file that can hold an animation, such as a GIF or a WebP.
 */
export const MEDIA_KINDS = Object.freeze(['image', 'animated-image', 'video']);

/** The longest media library path an asset parameter with the source `media` may hold. */
export const MEDIA_REF_MAX_LENGTH = 1024;

/** Hints each parameter type accepts; the first is the default look. */
export const TYPE_HINTS = Object.freeze({
  bool: Object.freeze(['checkbox', 'switch']),
  int: Object.freeze(['slider', 'number']),
  float: Object.freeze(['slider', 'number']),
  enum: Object.freeze(['select', 'stepper', 'segmented']),
  string: Object.freeze([]),
  color: Object.freeze([]),
  asset: Object.freeze(['select', 'browser', 'stepper']),
  action: Object.freeze(['button']),
});

/** Fields every parameter type takes. */
const COMMON_PARAMETER_FIELDS = ['id', 'type', 'hint', 'group', 'visibleWhen', 'enabledWhen', 'flags', 'deprecated'];

/** The fields each parameter type takes; any other field is refused. */
export const TYPE_FIELDS = Object.freeze({
  bool: Object.freeze([...COMMON_PARAMETER_FIELDS, 'default']),
  int: Object.freeze([...COMMON_PARAMETER_FIELDS, 'default', 'min', 'max', 'step', 'unit', 'nullable']),
  float: Object.freeze([...COMMON_PARAMETER_FIELDS, 'default', 'min', 'max', 'step', 'unit', 'nullable']),
  enum: Object.freeze([...COMMON_PARAMETER_FIELDS, 'default', 'values']),
  string: Object.freeze([...COMMON_PARAMETER_FIELDS, 'default', 'maxLength', 'multiline']),
  color: Object.freeze([...COMMON_PARAMETER_FIELDS, 'default', 'alpha']),
  asset: Object.freeze([...COMMON_PARAMETER_FIELDS, 'default', 'source', 'nullable', 'multiple']),
  action: Object.freeze([...COMMON_PARAMETER_FIELDS, 'defaultKeys', 'effect']),
});

/** Flags named by the contract but not yet usable. */
export const RESERVED_FLAGS = Object.freeze(['identity']);

/** The studio's limit on one saved layer's settings, which an element's defaults must fit under. */
export const SETTINGS_RECORD_MAX_BYTES = 16 * 1024;

/** The longest value a string parameter may hold, the studio's text limit. */
export const STRING_VALUE_MAX_LENGTH = 2000;

/** How many presets one layer may give an opacity of their own. */
export const PRESET_OPACITY_MAX_PRESETS = 500;

/** The longest preset id a saved layer may name: the preset pack's element id, a slash and the preset's own id. */
export const PRESET_ID_MAX_LENGTH = 200;

/** How many presets one layer may hold staged. */
export const STAGED_MAX_PRESETS = 500;

/**
 * The timing of a layer's staged presets on track layouts (`presetTiming`, a host field beside the layer's `config`;
 * preset-timing.js, SDK 0.12.0): the values each choice takes, the range, step and default of each time in seconds, and
 * the shortest turn a preset gets: `minTurnSeconds` where the host works the turns out, `minLengthSeconds` where they are
 * set one by one (`custom`). The first value of each choice is its default. There is no count of changes: a host works it
 * out from what is staged.
 */
export const PRESET_TIMING = Object.freeze({
  change: Object.freeze(['spread', 'interval', 'custom']),
  order: Object.freeze(['staged', 'shuffled']),
  transition: Object.freeze(['blend', 'cut']),
  everySeconds: Object.freeze({ min: 5, max: 3600, step: 1, default: 20 }),
  blendSeconds: Object.freeze({ min: 0.1, max: 10, step: 0.1, default: 2.7 }),
  minTurnSeconds: 5,
  minLengthSeconds: 1,
});

/**
 * A second deck for a layer's staged presets (`presetPairs`, a host field beside `presetTiming` and `presetOpacity`;
 * preset-pairs.js, SDK 0.13.0): how much of a pair's second preset shows, from 0 to 1.
 */
export const PRESET_PAIRS = Object.freeze({
  mix: Object.freeze({ min: 0, max: 1, step: 0.01, default: 0.5 }),
});

/** How deeply conditions may nest. */
export const CONDITION_MAX_DEPTH = 4;

/** Package file limits (EL-014 S10). */
export const LIMITS = Object.freeze({
  maxFiles: 4096,
  maxFileBytes: 16 * 1024 * 1024,
  maxPackageBytes: 256 * 1024 * 1024,
  maxPresetBytes: 1024 * 1024,
  maxImagePixels: 4096 * 4096,
  maxPathLength: 255,
  maxSegmentLength: 128,
  iconSize: 256,
});

/** File roles: which part of the manifest names a file, and the extensions that role accepts. */
export const ROLE_EXTENSIONS = Object.freeze({
  manifest: Object.freeze(['.json']),
  strings: Object.freeze(['.json']),
  icon: Object.freeze(['.png']),
  notice: Object.freeze(['.txt', '.md']),
  terms: Object.freeze(['.md', '.txt']),
  mark: Object.freeze(['.png']),
  preset: Object.freeze(['.json']),
  main: Object.freeze(['.json']),
  thumbnail: Object.freeze(['.png', '.jpg', '.jpeg']),
  texture: Object.freeze(['.png', '.jpg', '.jpeg']),
  sprite: Object.freeze(['.png', '.jpg', '.jpeg']),
});

/** The folder each role's files must sit in. An empty string means the package root. */
export const ROLE_FOLDERS = Object.freeze({
  notice: 'notices/',
  terms: 'terms/',
  preset: 'presets/',
  thumbnail: 'presets/',
  texture: 'presets/',
  sprite: 'presets/',
});

/**
 * Extensions refused in tiers 0 and 1 whatever names them: markup, scripts, WebAssembly, executables, libraries
 * and nested archives (EL-014 S10; EL-000 D14 rules out vendor code).
 */
export const REFUSED_EXTENSIONS = Object.freeze([
  '.html', '.htm', '.xhtml', '.svg', '.svgz', '.xml',
  '.js', '.mjs', '.cjs', '.jsx', '.ts', '.mts', '.cts', '.tsx', '.wasm', '.node',
  '.exe', '.dll', '.so', '.dylib', '.com', '.msi', '.bat', '.cmd', '.ps1', '.sh', '.bash', '.app', '.bin', '.scr',
  '.py', '.pl', '.rb', '.php', '.lua', '.jar', '.asar',
  '.zip', '.element', '.tar', '.gz', '.tgz', '.7z', '.rar', '.xz', '.bz2', '.zst',
]);

/** Windows device names, refused as a path segment with or without an extension. */
export const WINDOWS_RESERVED_NAMES = Object.freeze([
  'con', 'prn', 'aux', 'nul',
  'com0', 'com1', 'com2', 'com3', 'com4', 'com5', 'com6', 'com7', 'com8', 'com9',
  'lpt0', 'lpt1', 'lpt2', 'lpt3', 'lpt4', 'lpt5', 'lpt6', 'lpt7', 'lpt8', 'lpt9',
]);

/** Key codes that are modifiers on their own and cannot be a shortcut's key. */
export const MODIFIER_CODES = Object.freeze([
  'ControlLeft', 'ControlRight', 'ShiftLeft', 'ShiftRight', 'AltLeft', 'AltRight',
  'MetaLeft', 'MetaRight', 'OSLeft', 'OSRight', 'CapsLock', 'Fn', 'FnLock', 'AltGraph',
]);

/**
 * Default key chords an element may not declare, with the reason the studio shows. Matched on the exact modifier
 * set. Any chord with Meta is refused as well (system and app command keys), and so is any chord with both Ctrl and
 * Alt, which is AltGr on Windows.
 */
export const RESERVED_CHORDS = Object.freeze([
  ...['KeyW', 'KeyT', 'KeyN'].flatMap((code) => [
    { code, ctrl: true, why: 'the browser keeps it for tabs and windows' },
    { code, ctrl: true, shift: true, why: 'the browser keeps it for tabs and windows' },
  ]),
  { code: 'Tab', ctrl: true, why: 'the browser keeps it for switching tabs' },
  { code: 'Tab', ctrl: true, shift: true, why: 'the browser keeps it for switching tabs' },
  { code: 'PageUp', ctrl: true, why: 'the browser keeps it for switching tabs' },
  { code: 'PageDown', ctrl: true, why: 'the browser keeps it for switching tabs' },
  { code: 'KeyP', ctrl: true, shift: true, why: 'Firefox keeps it for a private window' },
  { code: 'KeyQ', ctrl: true, why: 'the desktop app keeps it for quitting' },
  { code: 'KeyR', ctrl: true, why: 'the desktop app keeps it for reloading' },
  { code: 'KeyR', ctrl: true, shift: true, why: 'the desktop app keeps it for reloading' },
  { code: 'KeyI', ctrl: true, shift: true, why: 'the desktop app keeps it for developer tools' },
  { code: 'KeyM', ctrl: true, why: 'the desktop app keeps it for minimizing' },
  { code: 'Equal', ctrl: true, why: 'the desktop app keeps it for zoom' },
  { code: 'Equal', ctrl: true, shift: true, why: 'the desktop app keeps it for zoom' },
  { code: 'Minus', ctrl: true, why: 'the desktop app keeps it for zoom' },
  { code: 'Digit0', ctrl: true, why: 'the desktop app keeps it for zoom' },
  { code: 'F11', why: 'the desktop app and the browser keep it for full screen' },
  { code: 'F12', why: 'the browser keeps it for developer tools' },
  { code: 'F5', why: 'the browser keeps it for reloading' },
  { code: 'Tab', alt: true, why: 'the system keeps it for switching windows' },
  { code: 'F4', alt: true, why: 'the system keeps it for closing windows' },
  { code: 'Escape', ctrl: true, shift: true, why: 'the system keeps it for the task manager' },
  ...['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].map((code) => ({
    code, ctrl: true, why: 'macOS keeps it for switching spaces',
  })),
  ...['Tab', 'Enter', 'Escape', 'Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].map((code) => ({
    code, why: 'the page keeps it for focus and controls',
  })),
  { code: 'Tab', shift: true, why: 'the page keeps it for focus' },
  { code: 'KeyZ', ctrl: true, why: 'it stays with undo' },
  { code: 'KeyZ', ctrl: true, shift: true, why: 'it stays with redo' },
  { code: 'KeyY', ctrl: true, why: 'it stays with redo' },
  // The studio's own keys (SDK 0.3.1), with each modifier set its listener answers to: saving ignores Shift, the
  // talk key ignores modifiers, and a scene key is a bare digit on the main row or the number pad.
  { code: 'KeyS', ctrl: true, why: 'the studio keeps it for saving the scene' },
  { code: 'KeyS', ctrl: true, shift: true, why: 'the studio keeps it for saving the scene' },
  { code: 'KeyM', why: 'the studio keeps it for talking while held' },
  { code: 'KeyM', shift: true, why: 'the studio keeps it for talking while held' },
  { code: 'KeyM', alt: true, why: 'the studio keeps it for talking while held' },
  { code: 'KeyM', alt: true, shift: true, why: 'the studio keeps it for talking while held' },
  { code: 'KeyM', ctrl: true, shift: true, why: 'the studio keeps it for talking while held' },
  ...[1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((n) => [`Digit${n}`, `Numpad${n}`].map((code) => ({
    code, why: 'the studio keeps it for showing a scene',
  }))),
].map((chord) => Object.freeze(chord)));

/** The inputs a buyer may be asked for by a vendor fulfilment, in the store's snake_case. */
export const BUYER_INPUTS = Object.freeze(['bios_serial']);
