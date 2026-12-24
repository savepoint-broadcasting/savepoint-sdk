/**
 * @module preset-timing
 * Presets staged on a track layout, and when they change (SDK 0.12.0; additions only, contract 0.7).
 *
 * A layer that plays presets may have them staged by hand: an ordered list, in which a preset may stand more than once, kept in the element's own list of presets
 * (`stagedParameter`, which the element already declares, so nothing new is asked of a package). When they change
 * is the host's, not the element's: `presetTiming`, a host field of the layer's record beside `config`, as
 * `presetOpacity` is. Every visualizer gets it without a release of its own, and receives nothing for it.
 *
 *   presetTiming: { change, everySeconds, order, transition, blendSeconds, lengths? }
 *
 * - `change`: `spread` gives each staged preset one equal turn, so the number of changes follows from what is staged and is
 *   never stored. `interval` changes every `everySeconds`, and goes round again until the time is up. `custom` gives each
 *   staged preset one turn of a length of its own, from `lengths`.
 * - `lengths`: how long each preset plays against the others, by preset id. They are shares of the time the layer is shown,
 *   so together they always fill it: a host writes the seconds it shows, and on another track they keep their proportions. A
 *   preset without one gets the average of the rest. A preset staged more than once has a list, one length for each time it
 *   stands in the staged order, with null where it has none (`stagedLengths`, `lengthsByPreset`). Present only once a length
 *   has been set, and kept while another `change` is chosen, so choosing `custom` again brings the lengths back.
 * - `order`: `staged` plays the list as it stands; `shuffled` plays the whole list, in an order of the track's own, before
 *   it begins again.
 * - `transition`: `blend` over `blendSeconds`, or `cut`.
 * The time they share is the time the layer is shown: the whole track, or the part of it the host shows the layer for
 * (`presetTurns`). A turn lasts at least PRESET_TIMING.minTurnSeconds, or minLengthSeconds with `custom`. Where more presets
 * are staged than that time has room for, the first ones of the order play.
 *
 * A layer without the field is not staged by hand, and a host plays it by the element's own settings. Pure, like the rest
 * of the validator.
 */

import { PRESET_TIMING, STAGED_MAX_PRESETS } from './contract.js';
import { finding, fitNumber, isPresetId } from './settings.js';

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const thousandths = (seconds) => Math.round(seconds * 1000) / 1000;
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

/** One preset's lengths as they are kept: the number of a preset with one, else the list, without the nulls at its end. */
function packed(list) {
  const last = list.findLastIndex((n) => n !== null);
  if (last < 0) return null;
  return last === 0 ? list[0] : list.slice(0, last + 1);
}

/** The longest length kept, a day. Lengths are weighed against each other, so the limit only keeps numbers sane. */
const LONGEST = 86400;

/**
 * The lengths worth keeping: well-formed preset ids with a time above zero, to a thousandth, or a list of them for a preset
 * staged more than once, STAGED_MAX_PRESETS of them at most. Null when none is left, so a layer that never had one stays as
 * it was.
 */
function cleanLengths(saved, findings) {
  if (!isPlainObject(saved)) {
    findings.push(finding('lengths', 'replaced', saved, null));
    return null;
  }
  const lengths = {};
  let kept = 0;
  const fit = (id, value) => {
    const fitted = typeof value === 'number' && Number.isFinite(value) ? thousandths(Math.min(value, LONGEST)) : 0;
    if (!isPresetId(id) || !(fitted > 0) || kept >= STAGED_MAX_PRESETS) {
      findings.push(finding(`lengths.${id}`, 'replaced', value, null));
      return null;
    }
    if (fitted !== value) findings.push(finding(`lengths.${id}`, 'clamped', value, fitted));
    kept += 1;
    return fitted;
  };
  for (const [id, value] of Object.entries(saved)) {
    const own = Array.isArray(value) ? packed(value.slice(0, STAGED_MAX_PRESETS).map((one) => (one === null ? null : fit(id, one)))) : fit(id, value);
    if (own !== null) lengths[id] = own;
  }
  return kept > 0 ? lengths : null;
}

/**
 * Clean the timing a layer keeps for its staged presets, before a host saves or plays it: every field present and within
 * its limits, any other field left out. A time outside its range is moved into it (`clamped`), a value that fits nothing
 * becomes its default (`replaced`), and a missing field is filled (`filled`). `lengths` is never filled: it is there only
 * when the layer has some, and an entry that fits nothing is left out (`replaced`, `to: null`).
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
  const lengths = Object.hasOwn(saved, 'lengths') ? cleanLengths(saved.lengths, findings) : null;
  if (lengths) presetTiming.lengths = lengths;
  return { presetTiming, findings };
}

/**
 * The length of each staged preset, in the staged order: a preset's nth place in the list has the nth of its lengths, and
 * undefined where it has none.
 * @param {object|undefined} lengths a timing's `lengths`, cleaned
 * @param {string[]} presets the staged presets, or those of them that can be shown
 * @returns {Array<number|undefined>}
 */
export function stagedLengths(lengths, presets) {
  const seen = new Map();
  return presets.map((id) => {
    const nth = seen.get(id) ?? 0;
    seen.set(id, nth + 1);
    const own = lengths && Object.hasOwn(lengths, id) ? lengths[id] : undefined;
    return (Array.isArray(own) ? own[nth] : nth === 0 ? own : undefined) ?? undefined;
  });
}

/**
 * `lengths` for presets staged in this order with these lengths: `stagedLengths` the other way round. A preset staged once
 * has a number, one staged more often a list.
 * @param {string[]} presets
 * @param {Array<number|null|undefined>} own one for each preset, in the same order
 * @returns {object|null} null when none of them has one
 */
export function lengthsByPreset(presets, own) {
  const lists = new Map();
  presets.forEach((id, i) => lists.set(id, [...(lists.get(id) ?? []), own[i] > 0 ? own[i] : null]));
  const kept = [...lists].map(([id, list]) => [id, packed(list)]).filter(([, value]) => value !== null);
  return kept.length > 0 ? Object.fromEntries(kept) : null;
}

/**
 * Clean a layer's staged presets: well-formed preset ids, in order. A preset may stand in the list more than once, each time
 * with a turn of its own. A malformed entry is left out (`replaced`, `to: null`, with the entry's place in the list as
 * `param`). An id no installed pack holds is kept, because the pack may come back; a host skips it while it is away.
 * @param {unknown} saved
 * @returns {{ok: boolean, presets: string[], findings: Array<object>, tooMany: boolean}} `ok` is false only when more
 *   than STAGED_MAX_PRESETS are left; `presets` then holds the first of them
 */
export function cleanStagedPresets(saved) {
  const presets = [];
  const findings = [];
  for (const [index, id] of (Array.isArray(saved) ? saved : []).entries()) {
    if (!isPresetId(id)) {
      findings.push(finding(String(index), 'replaced', id, null));
      continue;
    }
    presets.push(id);
  }
  const tooMany = presets.length > STAGED_MAX_PRESETS;
  return { ok: !tooMany, presets: tooMany ? presets.slice(0, STAGED_MAX_PRESETS) : presets, findings, tooMany };
}

/**
 * `lengths` stretched or squeezed to fill `room` seconds, each keeping its share of it, and none shorter than `least`: a
 * share under that is raised to it and the others give up the difference in proportion. A length that is missing counts as
 * the average of those given.
 */
function fitLengths(lengths, room, least) {
  const given = lengths.filter((n) => n > 0);
  const average = given.length > 0 ? given.reduce((sum, n) => sum + n, 0) / given.length : 1;
  const weights = lengths.map((n) => (n > 0 ? n : average));
  const out = weights.map(() => least);
  let open = weights.map((_, i) => i);
  let left = room;
  for (;;) {
    const total = open.reduce((sum, i) => sum + weights[i], 0);
    const share = (i) => (weights[i] / total) * left;
    const long = open.filter((i) => share(i) >= least);
    if (long.length === open.length || long.length === 0) {
      for (const i of open) out[i] = share(i);
      return out;
    }
    left -= (open.length - long.length) * least;
    open = long;
  }
}

/**
 * When each turn of a layer's staged presets starts, in seconds of the track, to a thousandth: the first as the layer
 * appears, then each change. A layer shown for only part of the track shares out that part: `spread` divides it, and
 * `interval` counts from the moment the layer appears; there, a last turn shorter than PRESET_TIMING.minTurnSeconds is not
 * started, so the one before it runs on. `custom` divides it by the presets' own lengths.
 * @param {{change: 'spread'|'interval'|'custom', everySeconds: number}} timing the layer's timing, cleaned
 * @param {number} count how many staged presets can be shown
 * @param {{from: number, to: number}} shown the seconds of the track the layer is shown from and to
 * @param {Array<number|undefined>} [lengths] for `custom`: the presets' lengths in the order they play
 * @returns {number[]} empty for no presets; one turn for one preset, or for a layer with no time of its own
 */
export function presetTurns({ change, everySeconds }, count, { from, to }, lengths = []) {
  if (!(count > 0)) return [];
  const starts = [thousandths(from)];
  const length = to - from;
  if (count < 2 || !(length > 0)) return starts;
  // A length worked out from percentages can fall a hair short of a whole number of turns.
  const hair = 1e-6;
  if (change === 'interval') {
    for (let turn = 1; length - turn * everySeconds >= PRESET_TIMING.minTurnSeconds - hair; turn += 1) starts.push(thousandths(from + turn * everySeconds));
    return starts;
  }
  const least = change === 'custom' ? PRESET_TIMING.minLengthSeconds : PRESET_TIMING.minTurnSeconds;
  const turns = Math.min(count, Math.max(1, Math.floor(length / least + hair)));
  if (change === 'custom') {
    const own = fitLengths(Array.from({ length: turns }, (_, turn) => lengths[turn]), length, least);
    let at = from;
    for (let turn = 1; turn < turns; turn += 1) starts.push(thousandths(at += own[turn - 1]));
    return starts;
  }
  for (let turn = 1; turn < turns; turn += 1) starts.push(thousandths(from + (length * turn) / turns));
  return starts;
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
