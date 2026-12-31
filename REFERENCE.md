# SavePoint Elements SDK reference

The full technical detail. For what this is and how to start, read the [front page](README.md).

The schemas and the validator for SavePoint element packages: visualizers, preset packs and the other kinds a SavePoint
station can install. Anyone may build and test a package against this SDK under the Apache License 2.0. Listing or
selling a package in the SavePoint store needs an invitation and the vendor agreement.

**Status: pre-release, contract 0.7.** The contract stays at major version 0 until the store opens, and a 0.x minor
release may break packages written for the one before. The npm package name and the command-line tool's name are not
chosen yet, so `package.json` is marked private.

## What is here

| Path | What it holds |
|---|---|
| `schema/contract-0/manifest.schema.json` | The manifest schema (JSON Schema draft 2020-12): package identity, rights, elements, presets |
| `schema/contract-0/parameters.schema.json` | An element's settings declaration: parameters, groups, conditions, actions with default keys, migrations, factory presets |
| `schema/contract-0/strings.schema.json` | A strings file, `strings/<locale>.json`, holding every text a host shows |
| `packages/validate/` | The validator: plain ES modules with no dependency, and hand-written TypeScript declarations |
| `packages/archive/` | The `.element` archive and its signed release record, for Node: pack, read, verify, sign, and a command-line tool |
| `conformance/contract-0/` | Valid fixture packages and invalid cases, each with the failure kinds it must produce |
| `scripts/build-schema-module.mjs` | Writes `packages/validate/schemas.generated.js` from the JSON schema files |
| `review/checklist-v0.md` | The review checklist: the lines every package goes through, by runtime tier |
| `review/names/v0.json` | The blocked and reserved names list, version 0 (the module `packages/validate/names-v0.js` is its source) |
| `review/record.schema.json` | The review record: one package version's results against the checklist |

The JSON schema files are the source of truth. After editing one, run `npm run schemas`; a test fails while the
generated module and the JSON files differ.

## The validator

```js
import { validatePackage, validateManifest } from './packages/validate/index.js';

const result = validatePackage(manifest, files, { bundled: false });
// result.ok is true or false; result.failures lists { kind, path, message, file? }
```

`files` lists every entry under the package folder: `{ path, content }`, with the path relative to the package root
in forward slashes and the content as text or bytes. Content is required, because each file's type is read from it.

The validator is pure. It reads no file, opens no connection and logs nothing; the caller decides what to log and do
with the failures. The same release runs in this SDK, in a host's vendored copy and in the store's intake, so a package
that passes on a vendor's machine passes in review and at install.

Each failure carries a `kind` from `ERROR_KINDS`. A kind keeps its meaning once published, and later contracts only
add kinds. Messages are plain English and name the field and the fix.

| Option | Meaning |
|---|---|
| `bundled` | The package ships inside the SavePoint client. |
| `signed` | The package came in an archive whose release record carries SavePoint's signature, which the host checked with a key it ships before opening the archive (contract 0.6). Only a bundled or signed package may use the `fm.savepoint` namespace. |
| `developerMode` | Pre-release package versions are accepted. |
| `hostEngines` | The engines the calling host ships, as `name@major`. A package naming another engine is refused with the update message. |

Other exports: `validateManifest` (the manifest alone), `validateStrings`, `validateDeclaration` (one settings block),
`validatePresetFile` (one preset), `stringKeys` (the strings keys a manifest needs), the schemas, `CONTRACT_VERSION`,
`OFFER_BODY_TOKEN` and the contract limits.

## The settings functions

A host runs these on an element's saved values, in the browser and on the server, so both agree value for value.
Each takes a valid settings declaration and returns what it changed as findings, `{ param, reason, from, to }`, with
`reason` one of `clamped`, `replaced`, `coerced` or `filled`.

```js
import { migrateSettings, resolveSettings, fieldStates, validateValues } from './packages/validate/index.js';

const migrated = migrateSettings(settings, { settingsVersion: 1, config: saved }); // newer records come back as they are
const { values, unknown } = resolveSettings(settings, migrated.config);            // defaults overlaid, each value made to fit
const states = fieldStates(settings, values);                                       // { [id]: { visible, enabled } }
const forSave = validateValues(settings, values);                                   // ok is false only when over 16 KB
```

- `migrateSettings` runs the declared steps (`rename`, `remove`, `mapValues`, `scale`, `coerceBool`, `fill`) from the
  record's version up to the declaration's.
- `resolveSettings` clamps numbers and puts them on their step, cuts text and lists to fit, turns a legacy 0 or 1 into
  a bool, replaces any other misfit with its default, keeps unknown ids apart and leaves actions out.
- `fieldStates` evaluates `visibleWhen` and `enabledWhen`. Visibility chains: a parameter whose condition names a
  parameter hidden by its own condition is hidden too. A deprecated parameter shows only while its value differs from
  its default.
- `evaluateCondition` and `decimalsOf` are exported for hosts that draw readouts.

### An opacity kept for one preset

A layer that plays presets may keep an opacity for some of them. It is a host field of the layer's record, beside
`config`, so an element declares nothing for it and receives nothing: the host draws the layer at that opacity while the
preset shows, and at the layer's own opacity for every preset the map leaves out.

```js
import { cleanPresetOpacity } from './packages/validate/index.js';

const { ok, presetOpacity } = cleanPresetOpacity(layer.presetOpacity); // { 'com.example.pack.main/aurora': 40 }
```

A key is the preset's qualified id, `<pack element id>/<preset id>`, of at most 200 characters. A value is a whole number
from 0 to 100; others are rounded and kept within it, and an entry that is not a number is left out. One layer may name up
to 500 presets, and `ok` is false only past that. An id no installed pack holds is kept, because the pack may come back.

### Presets staged on a track layout, and when they change

Since SDK 0.12.0. A layer on a track layout may have its presets staged by hand. The staged list is the element's own
list of presets: the first parameter with `"type": "asset"`, `"source": "presets"` and `"multiple": true`, which
`stagedParameter(settings)` names. When they change is a host field of the layer's record, `presetTiming`, beside
`config`. An element declares nothing for it and receives nothing, so every visualizer has it without a new release.

```js
import { cleanPresetTiming, cleanStagedPresets, stagedParameter } from './packages/validate/index.js';

const list = stagedParameter(settings);                              // 'playlist'
const { presets } = cleanStagedPresets(layer.config[list]);          // well-formed ids, in order
const { presetTiming } = cleanPresetTiming(layer.presetTiming);      // whole and within its limits, or null
```

| Field | Value | Default |
|---|---|---|
| `change` | `spread`: each staged preset gets one equal turn. `interval`: a change every `everySeconds`, going round again until the time is up. `custom`: one turn each, as long as its share in `lengths` | `spread` |
| `everySeconds` | 5 to 3600, whole seconds. Used by `interval` | 20 |
| `order` | `staged`: the list as it stands. `shuffled`: the whole list, in an order of the track's own, before it begins again | `staged` |
| `transition` | `blend` over `blendSeconds`, or `cut` | `blend` |
| `blendSeconds` | 0.1 to 10, in steps of 0.1. Used by `blend` | 2.7 |
| `lengths` | How long each preset plays against the others, by preset id: `{ "<preset id>": 45 }`, or a list for one staged more than once. Used by `custom` | absent |

- **The time they share is the time the layer is shown.** For most layers that is the whole track. A layer shown from 1:10
  to 1:50 with three presets staged gives each about 13 seconds of those 40, and `interval` counts from 1:10.
  `presetTurns(presetTiming, count, { from, to })` gives the start of each turn in seconds of the track.
- **`lengths` are shares.** They always fill the time the layer is shown, so a host writes the seconds it shows, and on a
  shorter or longer track the presets keep their proportions. A preset without a length gets the average of the rest. Pass
  them to `presetTurns` as its fourth argument, in the order the presets play. They stay in the record while another
  `change` is chosen, and a layer that never had any gains none.
- **A preset may be staged more than once.** Each place in the list has a turn of its own, and counts as one of the 500. Its
  `lengths` entry is then a list, one for each time it stands in the staged order, with null where it has none:
  `{ "<preset id>": [45, 12, 30] }`. `stagedLengths(presetTiming.lengths, presets)` reads them in the staged order, and
  `lengthsByPreset(presets, lengths)` writes them back. Where the same preset plays twice in a row, a host lets it run on.
- The number of changes is never stored. With `spread` and `custom` it is one less than the presets staged.
- A turn lasts at least 5 seconds (`PRESET_TIMING.minTurnSeconds`), or 1 second with `custom`
  (`PRESET_TIMING.minLengthSeconds`), counted against that same time. Where more presets are
  staged than it has room for, the first ones of the order play.
- A preset no installed pack holds stays in the list, because the pack may come back. A host skips it, and the others
  share its time.
- A layer may hold up to 500 staged presets (`STAGED_MAX_PRESETS`); `cleanStagedPresets` answers `ok: false` past that,
  with the first 500.
- A layer without `presetTiming` is not staged by hand. A host plays it by the element's own settings, as before.
- `cleanPresetTiming` fills a missing field (`filled`), moves a time into its range and onto its step (`clamped`), and
  gives any other misfit its default (`replaced`).

### A second deck for staged presets

Since SDK 0.13.0. A staged preset may have a partner, and the two show together for its whole turn: each is drawn by itself, and
the host mixes the two finished pictures. The staged list stays the first deck alone. The partners are a host field of the layer's record, `presetPairs`, beside
`presetTiming`, for a track layout and the Studio alike. An element declares nothing for it.

```js
import { cleanPresetPairs, mixesByPreset, secondsByPreset, stagedMixes, stagedSeconds } from './packages/validate/index.js';

const { presetPairs } = cleanPresetPairs(layer.presetPairs);         // null when no preset has a partner
const partners = stagedSeconds(presetPairs?.second, presets);        // one for each staged preset, or undefined
const mixes = stagedMixes(presetPairs, presets);                     // how much of it shows, or undefined
```

| Field | Value | Default |
|---|---|---|
| `second` | Each preset's partner, by preset id, or a list for one staged more than once, with null where it has none | the field is absent without one |
| `mix` | How much of its partner each preset shows, from 0 to 1, kept as `second` is | 0.5, left out |

- **A layer without a pair has no `presetPairs`,** so it is saved exactly as before the field existed.
- How a mix moves by itself is the host's own, in a field it keeps beside these.
- A partner no installed pack holds is kept, and the staged preset plays alone until the pack is back.
- Both presets come from the element's own packs. Neither may be a double preset or carry sprites, as in a double preset file.

`packages/validate/settings-vectors.json` and `packages/validate/preset-timing-vectors.json` hold shared cases; the SDK's
tests run them, and so can a host's own.

### A group with a switch

Since SDK 0.14.0. An element made of parts, each of which can be on or off, gives every part a group of its own and names the
part's switch in it:

```json
"groups": [{ "id": "rain", "switch": "rain_on", "lead": "rain_density" }]
```

| Field | Value |
|---|---|
| `switch` | A `bool` parameter of this group. It turns the whole group on and off |
| `lead` | An `int` or `float` slider of this group, optional. A host shows it first, with the group's other settings behind it |

A host draws such a group as one row. While it is off, only the switch shows, and the other settings keep their values. So they
need no `visibleWhen` or `enabledWhen` that repeats the switch. The group's name comes from `groups.<id>` in the strings, as
every group's does.

### Settings that move by themselves

Since SDK 0.14.0. Mark a `float` parameter `"flags": ["automatable"]` when it looks right at every value on the way from one to
another. The person who places the element may then let it move between two values while the element plays. A package
declares nothing more: the movements are a host field of the layer's record, `movements`, beside `config`.

```js
import { canMove, cleanMovements } from './packages/validate/index.js';

const offered = settings.parameters.filter(canMove);
const { movements } = cleanMovements(settings, layer.movements, { readCurve }); // null when nothing moves
```

| Movement | What it does |
|---|---|
| `{ from, to, wander: 6 }` | Drifts between the two values, and changes its mind about every 6 seconds |
| `{ from, to, follows: "bass" }` | Goes from the first to the second as the bass grows; or the `mids`, or the `treble` |
| `{ from, to, follows: "bass", within: 4 }` | Since SDK 0.15.0. A loud moment sends it to the second value in 4 seconds and back in 4 more; the next one sends it again |
| `{ from, to, curve }` | Goes round a shape or a drawn line. The forms of a curve are the host's own, and `readCurve` reads one |

- The engine gets the moving values; `config` keeps the steady ones, for when the setting stops.
- A value on its way may lie between two steps, and never outside `min` and `max`.
- `follows` needs an element that hears the music (`inputs.audio`), so a host offers it only there.
- Only an engine whose format has `movesSettings` in `FORMATS` moves them, which is `webgl2-builtin` today. On another format the flag is
  allowed and does nothing yet.
- One layer keeps at most 16 KB of movements (`MOVEMENTS`).

## What contract 0.7 checks

Beyond the schemas, which refuse every field they do not define:

- **Identity.** The `sdk` range accepts `^0.7.0`, `~0.7.0` or an exact `0.7.0`. Contracts 0.3 to 0.7 only add, so it
  still reads a package written for 0.6, 0.5, 0.4, 0.3 or 0.2 (`^0.6.0` to `^0.2.0` and their `~` and exact forms;
  `READS_EARLIER`). A package written for 0.2 may not carry offer text, one written for 0.2 or 0.3 may not use extended
  presets, one written before 0.5 may not hold a double preset, one written before 0.6 may not give its title watermark
  words of its own, and one written before 0.7 may not use `canvas2d-builtin` or bake `butterchurn-eel` on track
  layouts. A range for an older contract gets
  `sdk-older-contract`, and a range asking for a newer contract gets the update message. Package ids are reverse-DNS in lower case, the publisher is the first two segments, and each
  element id is the package id plus one segment. Pre-release versions load in developer mode only.
- **Format and runtime.** Contract 0.7 has three formats. `butterchurn-eel` is Butterchurn 3 preset JSON whose
  equations travel as EEL source, played by the host's `butterchurn@3` engine in WebAssembly only. It serves
  `visualizer` and `preset-pack` elements and needs WebGL 2. `canvas2d-builtin` is one of SavePoint's own renderers,
  drawn on the host's `canvas2d@1` engine: `runtime.renderer` names the renderer, the package carries no code and no
  data file, and only a first-party package shipped inside SavePoint (the `bundled` option) may use it. `webgl2-builtin`
  is the same for renderers with a WebGL 2 canvas of their own, on the host's `webgl2@1` engine. The `engines`
  list must name exactly the engines the elements use. `transition` and `control` are reserved kinds.
- **Surfaces and state.** A preset pack installs into the preset library and is never placed as a layer. A placed
  element declares its settings and its watermark. `FORMATS[format].trackComponents` says how a format is drawn on
  `track-components`. A `chunked` format (`canvas2d-builtin`) is drawn frame by frame in chunks on several threads, so
  sequential state and waveform input are refused. A `baked` format (`butterchurn-eel`, `webgl2-builtin`) is rendered once, in order and
  from the track's own decoded audio, before the track airs, so both are allowed. Audio output is refused on
  `track-components` either way.
- **Watermark marks.** A watermark that applies names its mark: a PNG under `elements/<local>/`, which the host draws
  in the corner `placement` names; `host-standard`, the host's own corner tile; or `element-title`, a periodic title
  the element draws inside its engine and stops drawing while the host's licence flag `watermarkOff` is set.
  `element-title` takes no `placement` (the title is centred) and is for first-party elements only, since a
  third-party element could simply not draw it. From contract 0.6 it may carry a `title`: the words, the seconds on air
  before the first showing and the seconds between showings. Without one the host draws the element's name.
- **Rights.** Terms in English, attribution text when attribution is required, entitlement fields that match their
  source, how the package is sold against its watermarks, vendor fulfilment only on a store sale, and a licence record
  for every preset. A preset marked as not
  redistributable is refused.
- **Settings.** Parameter types `bool`, `int`, `float`, `enum`, `string`, `color`, `asset` and `action`, each with only
  the fields its type takes; defaults inside their range and on their step; groups, conditions that name declared
  parameters and never loop; default keys that avoid the chords the browser, the desktop app, the system and the studio keep;
  data-only migrations one version at a time; and default settings under the studio's 16 KB layer limit. The `media`,
  `font` and `point2d` types arrive with their host sources in a later 0.x contract.
- **Files.** Every file in the package must be `manifest.json`, a strings file, or a file the manifest names; any other
  file is refused. Paths are relative, use forward slashes, hold no `..` or hidden names and stay unique when case is
  ignored the way Windows compares names. Scripts, markup, WebAssembly, executables and archives are refused wherever
  they appear. Each file's content must match its extension, the icon is a 256 by 256 PNG, and file, package and image
  sizes have fixed limits. A JSON file may not repeat a key within one object or nest deeper than 64 levels.
- **Presets.** A preset file must be butterchurn-eel JSON: four shapes, four waves, numeric base values and EEL and
  shader source. Extended presets (contract 0.4) and double presets (contract 0.5) add to that; see below. A preset
  carrying JavaScript equations, or asking for JavaScript, is refused.
- **Strings.** `strings/en.json` is required and holds every key the manifest needs. Other locales (`es`, `de`, `pt`,
  `fr`, `hi`, `he`, `ja`, `ko`, `ar`, `zh`, `zh-Hant`) may hold any subset of the English keys and fall back to English.
  `zh` is simplified Chinese and `zh-Hant` traditional; one does not stand in for the other. Markup and interpolation
  are refused, with the one exception below.
- **Offer text: the host shows it with its own button; a package cannot label or point the button.** An element whose
  watermark applies with `removedBy: "watermark_off"` may carry `element.<local>.offer` in its strings files: a
  `title` (1 to 120 characters) and a `body` (1 to 2000). The host draws the title and the body above a button whose
  label and destination are the host's own; the offer has no other field, so it names no button, link or price. The
  body alone may hold the token `{{minutes}}` (`OFFER_BODY_TOKEN`), written exactly so and any number of times, which
  the host fills with the element's watermark interval in minutes. Any other interpolation is refused in the body, and
  the token is refused everywhere else. When a strings file uses `offer`, `en.json` holds both keys; other locales may
  hold either and fall back to English. An element without such a watermark takes no offer, and neither does a
  package whose `sdk` range is for contract 0.2.

  ```json
  { "element": { "glow": { "offer": {
    "title": "Get Example Pro",
    "body": "Example is free to use with a mark shown every {{minutes}} minutes. Buy Example Pro to remove it."
  } } } }
  ```

## Changes in contract 0.7

- Track layouts. `track-components` was open to no format before; contract 0.7 opens it two ways, named in
  `TRACK_COMPONENT_MODES`:
  - `canvas2d-builtin`, a new format for SavePoint's own renderers on a new engine, `canvas2d@1`. The element names the
    renderer, and the package holds no code:

    ```json
    "runtime": { "tier": 1, "engine": "canvas2d@1", "format": "canvas2d-builtin", "renderer": "title-card" }
    ```

    The format is `chunked`: any frame can be drawn on its own, so the element's state must be `none` or `smoothing`
    and its audio input `levels` or `spectrum`. It is for bundled first-party packages only (`first-party-only`
    otherwise, a signed package included), has no data file (`runtime.main` is refused) and names no preset format
    (`renders` is refused). Every other format refuses `runtime.renderer`.
  - `butterchurn-eel` becomes `baked`: the host renders the layer for the whole track before it airs, so a sequential
    state and waveform audio are allowed there.
- Three settings additions, for SavePoint's own media elements:
  - an asset parameter may draw from the station's media library, `"source": "media"`, and its value is the file's path
    there (up to 1024 characters). It is for first-party elements only (`first-party-only` otherwise).
  - a condition may test the kind of media file picked: `{ "param": "media_url", "mediaKind": ["video"] }`, with the
    kinds in `MEDIA_KINDS` (`image`, `animated-image`, `video`). The host classifies the file: `evaluateCondition` and
    `fieldStates` take a third argument, `{ mediaKind(path) }`, and without it a `mediaKind` test never holds.
  - `int` and `float` parameters may be `nullable`, for a number left blank; the default may then be null.
  - an asset parameter may draw from the host's font library, `"source": "fonts"`, and its value is the family name. Any
    publisher may use it. An asset may take the `stepper` hint, which steps through the source's entries in order.
  - enum values may hold hyphens (`ease-in-out`), as option label keys in strings files may.

  Each needs a package whose `sdk` range reaches 0.7. Visibility also chains more precisely: a parameter shown by an
  `any` is hidden by a hidden parameter only when that parameter sits in a branch that holds. No earlier package used
  `any` in `visibleWhen`, so none changes.
- How a package is sold (since SDK 0.11.0): an optional `sold` beside the entitlement's source, one of `SOLD`.

  ```json
  "entitlement": { "source": "savepoint", "sold": "free-version" }
  ```

  `free` costs nothing. `free-version` is free with a watermark a purchase lifts, so one of its elements needs a
  watermark that applies with `removedBy: "watermark_off"`. `premium-only` has no free version: a host uses its elements
  only under a purchase, and none may carry a watermark, as none of a `free` package's may. The field needs a package
  whose `sdk` range reaches 0.7 (`SOLD_SINCE`). A package without it reads as before: one with a watermark a purchase
  lifts has a free version, and any other is free. A validator from SDK 0.10.0 refuses the field, so a package that
  carries it needs a host and a store on 0.11.0.
- SavePoint's WebGL 2 renderers (since SDK 0.14.0): `webgl2-builtin`, on the new engine `webgl2@1`. As with
  `canvas2d-builtin` the element names its renderer and the package holds no code, no data file and no `renders`, and only a
  bundled first-party package may use it. It is `baked` on `track-components`, so a sequential state and waveform audio are
  allowed there. It needs `"graphics": "webgl2"`, and the layers below may show through its picture.
- A package that comes with the Broadcast Pass (since SDK 0.14.0): `"sold": "broadcast-pass"`, for first-party packages
  only. A host uses its elements only while the install has a pass, a trial included. It carries no watermark.
- An element may have 96 settings instead of 64, its actions counted (since SDK 0.14.0). A `randomize` or `reset` action may
  list as many, and a factory preset may set as many.
- A group may have a `switch` and a `lead` (since SDK 0.14.0): see "A group with a switch".
- What `automatable` means, and the host field `movements` with `canMove` and `cleanMovements` (since SDK 0.14.0): see
  "Settings that move by themselves". `within`, the seconds one that follows the music takes, is there since SDK 0.15.0. `FORMATS` gains `movesSettings`. In a package for contract 0.7 the flag is refused on
  anything but a `float`.

  An earlier validator refuses the first four of these, so a package that uses one needs a host on 0.14.0.
- Presets staged on a track layout (since SDK 0.12.0): `presetTiming`, a host field of a layer's record, with
  `cleanPresetTiming`, `cleanStagedPresets`, `defaultPresetTiming`, `presetTurns`, `stagedParameter`,
  `PRESET_TIMING` and `STAGED_MAX_PRESETS`. See "Presets staged on a track layout, and when they change". No package changes for it, and no
  package can declare it.
- A second deck for staged presets (since SDK 0.13.0): `presetPairs`, a host field of a layer's record, with `cleanPresetPairs`,
  `stagedSeconds`, `stagedMixes`, `secondsByPreset` and `mixesByPreset`.
- Three more languages (since SDK 0.13.0): a strings file and a terms file may be in Arabic (`ar`), simplified Chinese
  (`zh`) and traditional Chinese (`zh-Hant`). An earlier validator refuses such a file, so a package that carries one
  needs a host and a store on 0.13.0.
- `FORMATS` entries gain `presets` (whether an element lists the format in `renders`), `bundledOnly`, and
  `trackComponents` as `'chunked'`, `'baked'` or `false`; `extension` is null for a format with no data file.
  `ENGINES` gains `canvas2d: 1`, and since SDK 0.14.0 `webgl2: 1`. `TRACK_LAYOUTS_SINCE` is `0.7.0`.
- A package written for 0.2 to 0.6 still loads unchanged. A new conformance fixture, `bundled-track-element`, holds two
  `canvas2d-builtin` elements: a title card with a font picker and a hyphenated enum, and a picture that uses the
  media additions.

## Changes in contract 0.6

- A first-party package may arrive signed instead of bundled. The validator's `signed` option says the host checked
  SavePoint's signature on the package's release record, with a key it ships, before opening the archive; such a
  package may use `fm.savepoint`. Every other publisher's rules are unchanged.
- `watermark.title`, for an element whose watermark applies with the mark `element-title`:

  ```json
  { "applies": true, "removedBy": "watermark_off", "mark": "element-title",
    "title": { "text": "Example Title", "firstDelaySeconds": 60, "intervalSeconds": 1800 } }
  ```

  `text` is plain text on one line, 1 to 40 characters. `firstDelaySeconds` (0 to 3600) counts from the moment the layer
  goes on air, and `intervalSeconds` (60 to 86400) is the time between showings after the first. The host counts both.
- `ARCHIVE` names the `.element` archive: a ZIP of the package folder with `manifest.json` and `checksums.json` at its
  root. The checksums file is not a package file, and the validator never sees it. `packages/archive/` packs, reads and
  signs it (see "The archive and the release record").
- Eleven failure kinds for the archive and its record: `archive-invalid`, `archive-too-large`, `archive-encrypted`,
  `archive-method`, `archive-entry-not-file`, `archive-entry-duplicate`, `archive-entry-corrupt`, `archive-checksums`,
  `record-invalid`, `record-signature` and `record-mismatch`.
- A package written for 0.2 to 0.5 still loads unchanged.

## Changes in contract 0.5

- Double presets, for packages whose `sdk` range reaches 0.5: a preset file may hold two whole presets that the host's
  engine mixes for as long as they show.

  ```json
  { "double": { "pattern": "circle", "progress": 0.45, "direction": -1, "random": [0.58, 0.34, 0.94, 0.29, 0.53] },
    "presets": [{ "version": 2, "...": "the first preset" }, { "version": 2, "...": "the second preset" }] }
  ```

  `pattern` says how the two divide the picture and is one of `DOUBLE_PATTERNS`; `uniform` mixes them evenly everywhere.
  `progress` is how far the mix stands, from 0 (the first preset alone) to 1 (the second alone). `direction` is 1 or -1
  and says which side of the pattern the second preset takes. `random` holds five numbers from 0 to 1 that the pattern
  takes its details from, such as an angle or the softness of its edge, so a double looks the same every time.
- Each of the two is a complete preset and follows every rule a lone one does. Neither may be a double itself or carry
  sprites, and the file's size limit covers both together.
- A package written for 0.2, 0.3 or 0.4 still loads unchanged.

## Changes in contract 0.4

- Extended presets, for packages whose `sdk` range reaches 0.4: a `butterchurn-eel` preset may have from 4 to 16
  custom shapes and from 4 to 16 custom waves, and an optional `sprites` list of at most 16. A sprite names an image
  (`image`, a plain name), and carries numeric `baseVals`, `init_eqs_eel` and `frame_eqs_eel` source, an optional
  `colorkey` (an RGB number from 0 to 16777215) and optional `extras`: up to 64 plain numbers or short texts from the
  source format that the host's engine does not interpret.
- Sprite images: a new file role, listed under an element's `provenance.sprites`, PNG or JPEG under `presets/`.
- A package written for 0.2 or 0.3 still loads unchanged and keeps exactly 4 shapes and 4 waves with no sprites.

## Changes in contract 0.3

- Offer text: an optional `offer` (`title` and `body`) per element in the strings files, for an element whose
  watermark the store removes, with `{{minutes}}` allowed in the body alone (see "What contract 0.5 checks").
- Packages declare `^0.3.0` to carry offer text. A package written for contract 0.2 still loads unchanged, since 0.3
  only adds; one written for 0.1 is refused with `sdk-older-contract`.

## Changes in contract 0.2

- The watermark mark `element-title`, for first-party elements (see "What contract 0.5 checks").
- Packages declare `^0.2.0`. A package written for contract 0.1 is refused with `sdk-older-contract`, as a 0.x minor
  may break.
- Since SDK 0.3.1, default keys also avoid the studio's own: Ctrl S (saving the scene), M alone or with Shift, Alt or both, or with Ctrl Shift (talking while held) and the
  digits 1 to 9 (showing a scene). A package that declared one could never have it in the studio.

## The archive and the release record

A package travels as one `.element` file, a ZIP of the package folder. `packages/archive/` (exported as `./archive`)
writes and reads it on Node's own zlib, with no dependency.

```js
import { openSignedArchive, packPackage } from './packages/archive/index.js';

const packed = packPackage(files, { signed: true });   // validates first; the same files give the same bytes
const opened = openSignedArchive(bytes, signedRecord, trustedKeys);
if (!opened.ok) console.log(opened.failures);           // archive-*, record-* and the validator's kinds
```

**The archive.** `manifest.json` comes first, `checksums.json` second, then every other file in path order. Times are
fixed at 1980-01-01 and every file is a plain file readable by all, so packing the same folder twice gives the same
bytes. `checksums.json` lists every other file's SHA-256:

```json
{ "algorithm": "sha256", "files": { "elements/reactive/main.js": "<64 hex characters>" } }
```

**The reader accepts that form and refuses everything else**, before it inflates a byte: entries that escape the
folder or break the package path rules, names that differ only by case, links, folders and devices, encryption,
compression other than deflate, data descriptors, extra fields and comments, ZIP64, stray or shared bytes between
entries, and sizes over the contract's limits. Inflating stops at each entry's declared size, so a compression bomb
never expands, and every entry must match its CRC-32 and then its line in `checksums.json`.

**The release record** names one archive exactly, and a publisher signs it with Ed25519:

```json
{ "record": { "format": "savepoint-element-release/1", "package": "fm.example.visualizer", "version": "1.2.0",
    "sdk": "^0.7.0", "sha256": "<64 hex characters>", "size": 48213 },
  "keyId": "<RFC 7638 thumbprint of the public key>", "signature": "<base64url>" }
```

The signature covers the record's canonical JSON (keys sorted, no white space). `openSignedArchive` checks, in this
order: the record's shape, the signature against a key the host trusts, the archive's size and SHA-256 against the
record, the archive itself and its checksums, the manifest's package, version and sdk range against the record, and
last the validator with `signed` set. The package's signing key is its own, separate from any licence key.

**The command line:**

```bash
node packages/archive/cli.js pack <folder> [--out <file>] [--signed | --bundled]
node packages/archive/cli.js verify <file> [--record <file> --trust <jwks.json>]
node packages/archive/cli.js sign <file> --key-env <NAME>           # the private JWK is read from that variable only
node packages/archive/cli.js keygen --public-out <file> > private.jwk # refuses to print the private key to a terminal
```

## Reviewing a package

Since SDK 0.4.0. Before SavePoint lists or ships a package, a reviewer works through `review/checklist-v0.md` for the
package's runtime tier and keeps the results in a review record (`review/record.schema.json`).

```js
import { checkNames, validatePackage } from './packages/validate/index.js';

const checks = validatePackage(manifest, files, { bundled: false });
const names = checkNames(manifest, files);
// names.blocked: reserved names outside the reserved publisher; the reviewer rejects or asks for changes.
// names.flagged: platform names and claims of standing; a person reads each one in context.
```

`checkNames` is a review-time check, not part of `validatePackage`, so a host never refuses a package on it. It reads
the publisher, each notice's component and holder, each preset's title, authors and attribution, and every text value
in the strings files. It compares whole words, without regard to case, after NFKC normalisation and with zero-width and
other format characters removed. A names list is never edited once released; a change is a new version, and the record
names the version it ran with.

## Tests

```bash
npm test                 # node --test, Node 22 or later
npm run check            # the schema module drift check, then the tests
```

The conformance corpus in `conformance/contract-0/` is the shared yardstick: every valid fixture passes, and every
invalid case fails with the kinds it lists.

## Licence

Apache License 2.0; see `LICENSE` and `NOTICE`. The licence grants no right to use the SavePoint name, logos or other
marks.
