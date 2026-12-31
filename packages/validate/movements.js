/**
 * @module movements
 * Settings that move by themselves (SDK 0.14.0; additions only, contract 0.7).
 *
 * A package marks a `float` setting `automatable` when it looks right at every value on the way from one to another. A host
 * may then let the person who places the element move it between two values while the element plays. Which settings move, and
 * how, is the host's, not the element's: `movements`, a host field of the layer's record beside `config`, as `presetTiming` and
 * `presetPairs` are, by the id of the setting. The engine gets the moving values, and `config` keeps the steady ones.
 *
 *   movements: { [id]: { from, to, wander } | { from, to, follows, within? } | { from, to, curve } }
 *
 * - `from` and `to`: the two values, in the setting's own units and range. `from` may be the higher one.
 * - `wander`: it drifts between them, and changes its mind about every so many seconds.
 * - `follows`: it goes from the first to the second as the `bass`, the `mids` or the `treble` of what the element hears grows.
 *   An element that declares no audio input hears nothing, so a host offers this only to one that does (`inputs.audio`).
 *   With `within` (since SDK 0.15.0) a loud moment sends it on its way instead: so many seconds to the second value and as many
 *   back, and the next loud moment sends it again. Without it the setting stands wherever the music is.
 * - `curve`: a shape or a drawn line, going round. The forms of a curve are the host's own, as those of a pair's mix are: the
 *   host hands in the function that reads one.
 *
 * Only an engine whose format says `movesSettings` (FORMATS) reads them. The field exists only while a setting moves, so a layer
 * where none ever did is saved exactly as before the field existed. Pure, like the rest of the validator.
 */

import { MOVEMENTS } from './contract.js';
import { finding } from './settings.js';

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const isNumber = (value) => typeof value === 'number' && Number.isFinite(value);
const between = (value, min, max) => Math.min(max, Math.max(min, value));

/**
 * Whether a host may move this setting.
 * @param {{type: string, flags?: string[]}} parameter
 */
export const canMove = (parameter) => parameter.type === 'float' && parameter.flags?.includes('automatable') === true;

/** How one setting moves, or null when that cannot be read. */
function wayOf(saved, readCurve) {
  if (MOVEMENTS.follows.includes(saved.follows)) {
    const slowly = isNumber(saved.within) && saved.within > 0;
    return { follows: saved.follows, ...(slowly ? { within: between(saved.within, MOVEMENTS.within.min, MOVEMENTS.within.max) } : {}) };
  }
  if (isNumber(saved.wander)) return { wander: between(saved.wander, MOVEMENTS.seconds.min, MOVEMENTS.seconds.max) };
  const curve = isPlainObject(saved.curve) ? readCurve(saved.curve) : null;
  return curve ? { curve } : null;
}

/**
 * Clean a layer's movements before a host saves or plays them. Settings and fields come back in the declaration's order, so an
 * untouched layer saves to the same text. Left out (`replaced`): a setting the element does not declare or that may not move, a
 * movement that cannot be read, and any that would take the whole past MOVEMENTS.maxBytes of JSON. A value outside the setting's
 * range is moved into it (`clamped`).
 * @param {{parameters: Array<object>}} settings the element's declaration
 * @param {unknown} saved the layer's `movements`, or undefined for a layer where nothing moves
 * @param {{readCurve?: (curve: object) => object|null}} [host] reads one of the host's curves; without it a curve cannot be read
 * @returns {{movements: object|null, findings: Array<object>}} `movements` is null when no setting moves
 */
export function cleanMovements(settings, saved, { readCurve = () => null } = {}) {
  if (!isPlainObject(saved)) return { movements: null, findings: [] };
  const findings = [];
  const movements = {};
  let bytes = 2;
  const declared = new Map(settings.parameters.map((param) => [param.id, param]));
  for (const id of Object.keys(saved)) {
    if (!declared.has(id) || !canMove(declared.get(id))) findings.push(finding(id, 'replaced', saved[id], null));
  }
  for (const param of settings.parameters) {
    if (!Object.hasOwn(saved, param.id) || !canMove(param)) continue;
    const own = saved[param.id];
    const way = isPlainObject(own) && isNumber(own.from) && isNumber(own.to) ? wayOf(own, readCurve) : null;
    const movement = way && { from: between(own.from, param.min, param.max), to: between(own.to, param.min, param.max), ...way };
    const size = movement ? JSON.stringify({ [param.id]: movement }).length : 0;
    if (!movement || bytes + size > MOVEMENTS.maxBytes) {
      findings.push(finding(param.id, 'replaced', own, null));
      continue;
    }
    if (movement.from !== own.from || movement.to !== own.to) findings.push(finding(param.id, 'clamped', own, movement));
    bytes += size;
    movements[param.id] = movement;
  }
  return { movements: Object.keys(movements).length > 0 ? movements : null, findings };
}
