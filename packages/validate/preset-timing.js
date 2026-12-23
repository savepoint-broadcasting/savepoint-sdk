/**
 * @module preset-timing
 * Presets staged on a track layout, and when they change (SDK 0.12.0; additions only, contract 0.7).
 *
 * A layer that plays presets may have them staged by hand: an ordered list, kept in the element's own list of presets
 * (`stagedParameter`, which the element already declares, so nothing new is asked of a package). When they change
 * is the host's, not the element's: `presetTiming`, a host field of the layer's record beside `config`, as
 * `presetOpacity` is. Every visualizer gets it without a release of its own, and receives nothing for it.
 *
 *   presetTiming: { change, everySeconds, order, transition, blendSeconds }
 *
 * - `change`: `spread` gives each staged preset one equal turn over the track, so the number of changes follows from what
 *   is staged and is never stored. `interval` changes every `everySeconds`, and goes round again until the track ends.
 * - `order`: `staged` plays the list as it stands; `shuffled` plays each preset once, in an order of the track's own,
 *   before any repeats.
 * - `transition`: `blend` over `blendSeconds`, or `cut`.
 * A turn lasts at least PRESET_TIMING.minTurnSeconds. Where more presets are staged than the track has room for, the first
 * ones of the order play.
 *
 * A layer without the field is not staged by hand, and a host plays it by the element's own settings. Pure, like the rest
 * of the validator.
 */

import { PRESET_TIMING, STAGED_MAX_PRESETS } from './contract.js';
import { finding, fitNumber, isPresetId } from './settings.js';

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const CHOICES = ['change', 'order', 'transition'];
const TIMES = ['everySeconds', 'blendSeconds'];

/** The timing a newly staged layer starts with: spread over the track, in the staged order, blending. */
export function defaultPresetTiming() {
  return {
    change: PRESET_TIMING.change[0],
    everySeconds: PRESET_TIMING.everySeconds.default,
    order: PRESET_TIMING.order[0],
    transition: PRESET_TIMING.transition[0],
    blendSeconds: PRESET_TIMING.blendSeconds.default,
  };
}

/**
 * Clean the timing a layer keeps for its staged presets, before a host saves or plays it: every field present and within
 * its limits, any other field left out. A time outside its range is moved into it (`clamped`), a value that fits nothing
 * becomes its default (`replaced`), and a missing field is filled (`filled`).
 * @param {unknown} saved the layer's `presetTiming`, or undefined for a layer without one
 * @returns {{presetTiming: object|null, findings: Array<object>}} `presetTiming` is null for a layer without one, or
 *   with something else in its place
 */
export function cleanPresetTiming(saved) {
  if (!isPlainObject(saved)) return { presetTiming: null, findings: [] };
  const presetTiming = defaultPresetTiming();
  const findings = [];
  const read = (field, fit) => {
    if (!Object.hasOwn(saved, field)) {
      findings.push(finding(field, 'filled', undefined, presetTiming[field]));
      return;
    }
    const fitted = fit(saved[field]);
    if (fitted === null) findings.push(finding(field, 'replaced', saved[field], presetTiming[field]));
    else {
      if (fitted !== saved[field]) findings.push(finding(field, 'clamped', saved[field], fitted));
      presetTiming[field] = fitted;
    }
  };
  for (const field of CHOICES) read(field, (value) => (PRESET_TIMING[field].includes(value) ? value : null));
  for (const field of TIMES) {
    read(field, (value) => (typeof value === 'number' && Number.isFinite(value) ? fitNumber({ type: 'float', ...PRESET_TIMING[field] }, value) : null));
  }
  return { presetTiming, findings };
}

/**
 * Clean a layer's staged presets: well-formed preset ids, each once, in order. A malformed entry or a repeat is left out
 * (`replaced`, `to: null`, with the entry's place in the list as `param`). An id no installed pack holds is kept, because
 * the pack may come back; a host skips it while it is away.
 * @param {unknown} saved
 * @returns {{ok: boolean, presets: string[], findings: Array<object>, tooMany: boolean}} `ok` is false only when more
 *   than STAGED_MAX_PRESETS are left; `presets` then holds the first of them
 */
export function cleanStagedPresets(saved) {
  const presets = [];
  const seen = new Set();
  const findings = [];
  for (const [index, id] of (Array.isArray(saved) ? saved : []).entries()) {
    if (!isPresetId(id) || seen.has(id)) {
      findings.push(finding(String(index), 'replaced', id, null));
      continue;
    }
    seen.add(id);
    presets.push(id);
  }
  const tooMany = presets.length > STAGED_MAX_PRESETS;
  return { ok: !tooMany, presets: tooMany ? presets.slice(0, STAGED_MAX_PRESETS) : presets, findings, tooMany };
}

/**
 * The parameter an element keeps its staged presets in: the first one that holds a list of presets (`asset`, source
 * `presets`, `multiple`), or null for an element that declares none, which cannot be staged.
 * @param {object|null|undefined} settings a valid settings declaration
 * @returns {string|null}
 */
export function stagedParameter(settings) {
  return (settings?.parameters ?? []).find((p) => p.type === 'asset' && p.source === 'presets' && p.multiple === true)?.id ?? null;
}
