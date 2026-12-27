/**
 * @module preset-pairs
 * A second deck for staged presets (SDK 0.13.0; additions only, contract 0.7).
 *
 * A staged preset may have a partner, and the host's engine then blends the two into one picture for that preset's whole
 * turn. The staged list stays what it is, the first deck alone (preset-timing.js); the partners are the host's, not the
 * element's: `presetPairs`, a host field of the layer's record beside `config`, as `presetTiming` and `presetOpacity` are.
 *
 *   presetPairs: { second, pattern, mix, moves? }
 *
 * - `second`: each preset's partner, by preset id. A preset staged more than once has a list, one for each time it stands in
 *   the staged order, with null where it has none (`stagedSeconds`, `secondsByPreset`), as `presetTiming.lengths` has.
 * - `pattern`: how the picture is divided between the two, one of DOUBLE_PATTERNS, the same for every pair of the layer.
 * - `mix`: how much of the partner shows, from 0 to 1.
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

/** One preset's partners as they are kept: the id of a preset with one, else the list, without the nulls at its end. */
function packed(list) {
  const last = list.findLastIndex((id) => id !== null);
  if (last < 0) return null;
  return last === 0 ? list[0] : list.slice(0, last + 1);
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

/**
 * Clean a layer's pairs before a host saves or plays them. A value that fits nothing becomes its default (`replaced`), a
 * missing one is filled (`filled`), a mix outside its range is moved into it (`clamped`).
 * @param {unknown} saved the layer's `presetPairs`, or undefined for a layer without any
 * @returns {{presetPairs: object|null, findings: Array<object>}} `presetPairs` is null when no preset has a partner
 */
export function cleanPresetPairs(saved) {
  if (!isPlainObject(saved)) return { presetPairs: null, findings: [] };
  const findings = [];
  const second = cleanSeconds(saved.second, findings);
  if (!second) return { presetPairs: null, findings };
  const presetPairs = { second, pattern: PRESET_PAIRS.pattern[0], mix: PRESET_PAIRS.mix.default };
  const read = (field, fit) => {
    if (!Object.hasOwn(saved, field)) {
      findings.push(finding(field, 'filled', undefined, presetPairs[field]));
      return;
    }
    const fitted = fit(saved[field]);
    if (fitted === null) findings.push(finding(field, 'replaced', saved[field], presetPairs[field]));
    else {
      if (fitted !== saved[field]) findings.push(finding(field, 'clamped', saved[field], fitted));
      presetPairs[field] = fitted;
    }
  };
  read('pattern', (value) => (PRESET_PAIRS.pattern.includes(value) ? value : null));
  read('mix', (value) => (typeof value === 'number' && Number.isFinite(value) ? fitNumber({ type: 'float', ...PRESET_PAIRS.mix }, value) : null));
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
  const seen = new Map();
  return presets.map((id) => {
    const nth = seen.get(id) ?? 0;
    seen.set(id, nth + 1);
    const own = second && Object.hasOwn(second, id) ? second[id] : undefined;
    return (Array.isArray(own) ? own[nth] : nth === 0 ? own : undefined) ?? undefined;
  });
}

/**
 * `second` for presets staged in this order with these partners: `stagedSeconds` the other way round.
 * @param {string[]} presets
 * @param {Array<string|null|undefined>} own one for each preset, in the same order
 * @returns {object|null} null when none of them has one
 */
export function secondsByPreset(presets, own) {
  const lists = new Map();
  presets.forEach((id, i) => lists.set(id, [...(lists.get(id) ?? []), own[i] || null]));
  const kept = [...lists].map(([id, list]) => [id, packed(list)]).filter(([, value]) => value !== null);
  return kept.length > 0 ? Object.fromEntries(kept) : null;
}
