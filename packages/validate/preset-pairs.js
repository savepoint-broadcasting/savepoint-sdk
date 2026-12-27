/**
 * @module preset-pairs
 * A second deck for staged presets (SDK 0.13.0; additions only, contract 0.7).
 *
 * A staged preset may have a partner, and the two then show together for that preset's whole turn: each is drawn by itself,
 * and the host mixes the two finished pictures. The staged list stays what it is, the first deck alone (preset-timing.js);
 * the partners are the host's, not the element's: `presetPairs`, a host field of the layer's record beside `config`, as
 * `presetTiming` and `presetOpacity` are.
 *
 *   presetPairs: { second, mix?, moves? }
 *
 * - `second`: each preset's partner, by preset id. A preset staged more than once has a list, one for each time it stands in
 *   the staged order, with null where it has none (`stagedSeconds`, `secondsByPreset`), as `presetTiming.lengths` has.
 * - `mix`: how much of the partner shows, from 0 to 1, kept the same way (`stagedMixes`, `mixesByPreset`). A pair that is not
 *   named shows half of each, and the field is absent when every pair does.
 * - `moves`: what moves the mix while the layer plays live: the person (`hand`), the bass, or a slow sway. Absent for `hand`.
 *
 * The field exists only while a preset has a partner, so a layer that never had one is saved exactly as before the field
 * existed. A partner no installed pack holds is kept, because the pack may come back; until then the staged preset plays
 * alone. Both of a pair come from the element's own packs, and neither may be a double preset or carry sprites
 * (rules-presets.js): a host offers only those that qualify. Pure, like the rest of the validator.
 */

import { PRESET_PAIRS, STAGED_MAX_PRESETS } from './contract.js';
import { finding, fitNumber, isPresetId } from './settings.js';

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const { default: EVEN } = PRESET_PAIRS.mix;

/** One preset's values as they are kept: the value of a preset with one, else the list, without the nulls at its end. */
function packed(list) {
  const last = list.findLastIndex((value) => value !== null);
  if (last < 0) return null;
  return last === 0 ? list[0] : list.slice(0, last + 1);
}

/** The value of each staged preset in a record by preset id: a preset's nth place in the list has the nth of its values. */
function byPlace(record, presets) {
  const seen = new Map();
  return presets.map((id) => {
    const nth = seen.get(id) ?? 0;
    seen.set(id, nth + 1);
    const own = isPlainObject(record) && Object.hasOwn(record, id) ? record[id] : undefined;
    return (Array.isArray(own) ? own[nth] : nth === 0 ? own : undefined) ?? undefined;
  });
}

/** `byPlace` the other way round, or null when no preset has a value. */
function byPreset(presets, values) {
  const lists = new Map();
  presets.forEach((id, i) => lists.set(id, [...(lists.get(id) ?? []), values[i] ?? null]));
  const kept = [...lists].map(([id, list]) => [id, packed(list)]).filter(([, value]) => value !== null);
  return kept.length > 0 ? Object.fromEntries(kept) : null;
}

/** Well-formed partners of well-formed presets, STAGED_MAX_PRESETS of them at most; null when none is left. */
function cleanSeconds(saved, findings) {
  if (!isPlainObject(saved)) {
    findings.push(finding('second', 'replaced', saved, null));
    return null;
  }
  const second = [];
  let kept = 0;
  const fit = (id, value) => {
    if (!isPresetId(id) || !isPresetId(value) || kept >= STAGED_MAX_PRESETS) {
      findings.push(finding(`second.${id}`, 'replaced', value, null));
      return null;
    }
    kept += 1;
    return value;
  };
  for (const [id, value] of Object.entries(saved)) {
    const own = Array.isArray(value) ? packed(value.slice(0, STAGED_MAX_PRESETS).map((one) => (one === null ? null : fit(id, one)))) : fit(id, value);
    if (own !== null) second.push([id, own]);
  }
  return kept > 0 ? Object.fromEntries(second) : null;
}

/** The mixes of these partners that are not half and half, within their range; null when there is none. */
function cleanMixes(saved, second, findings) {
  if (saved === undefined) return null;
  if (!isPlainObject(saved)) {
    findings.push(finding('mix', 'replaced', saved, null));
    return null;
  }
  const mixes = [];
  for (const [id, value] of Object.entries(saved)) {
    const partners = Object.hasOwn(second, id) ? [second[id]].flat() : [];
    const own = [value].flat().slice(0, STAGED_MAX_PRESETS).map((mix, nth) => {
      if (mix === null) return null;
      const fitted = partners[nth] && typeof mix === 'number' && Number.isFinite(mix) ? fitNumber({ type: 'float', ...PRESET_PAIRS.mix }, mix) : null;
      if (fitted !== mix) findings.push(finding(`mix.${id}`, fitted === null ? 'replaced' : 'clamped', mix, fitted));
      return fitted === EVEN ? null : fitted;
    });
    const kept = packed(own);
    if (kept !== null) mixes.push([id, kept]);
  }
  return mixes.length > 0 ? Object.fromEntries(mixes) : null;
}

/**
 * Clean a layer's pairs before a host saves or plays them. A value that fits nothing is left out or becomes its default
 * (`replaced`), and a mix outside its range is moved into it (`clamped`).
 * @param {unknown} saved the layer's `presetPairs`, or undefined for a layer without any
 * @returns {{presetPairs: object|null, findings: Array<object>}} `presetPairs` is null when no preset has a partner
 */
export function cleanPresetPairs(saved) {
  if (!isPlainObject(saved)) return { presetPairs: null, findings: [] };
  const findings = [];
  const second = cleanSeconds(saved.second, findings);
  if (!second) return { presetPairs: null, findings };
  const presetPairs = { second };
  const mix = cleanMixes(saved.mix, second, findings);
  if (mix) presetPairs.mix = mix;
  if (Object.hasOwn(saved, 'moves')) {
    if (!PRESET_PAIRS.moves.includes(saved.moves)) findings.push(finding('moves', 'replaced', saved.moves, PRESET_PAIRS.moves[0]));
    else if (saved.moves !== PRESET_PAIRS.moves[0]) presetPairs.moves = saved.moves;
  }
  return { presetPairs, findings };
}

/**
 * The partner of each staged preset, in the staged order: a preset's nth place in the list has the nth of its partners, and
 * undefined where it has none.
 * @param {object|undefined} second a layer's `presetPairs.second`, cleaned
 * @param {string[]} presets the staged presets, all of them: a place counts whether or not its preset can be shown
 * @returns {Array<string|undefined>}
 */
export function stagedSeconds(second, presets) {
  return byPlace(second, presets);
}

/**
 * How much of its partner each staged preset shows, in the staged order; undefined where it has none.
 * @param {object|null|undefined} pairs a layer's `presetPairs`, cleaned
 * @param {string[]} presets as for `stagedSeconds`
 * @returns {Array<number|undefined>}
 */
export function stagedMixes(pairs, presets) {
  const mixes = byPlace(pairs?.mix, presets);
  return byPlace(pairs?.second, presets).map((partner, i) => (partner === undefined ? undefined : mixes[i] ?? EVEN));
}

/**
 * `second` for presets staged in this order with these partners: `stagedSeconds` the other way round.
 * @param {string[]} presets
 * @param {Array<string|null|undefined>} own one for each preset, in the same order
 * @returns {object|null} null when none of them has one
 */
export function secondsByPreset(presets, own) {
  return byPreset(presets, own.map((id) => id || null));
}

/**
 * `mix` for presets staged in this order with these mixes: `stagedMixes` the other way round.
 * @param {string[]} presets
 * @param {Array<number|null|undefined>} own one for each preset, in the same order
 * @returns {object|null} null when every pair shows half of each, and the field is left out
 */
export function mixesByPreset(presets, own) {
  return byPreset(presets, own.map((mix) => (mix === EVEN ? null : mix)));
}
