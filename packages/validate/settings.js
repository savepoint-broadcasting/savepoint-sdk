/**
 * @module settings
 * The settings functions a host runs on an element's saved values (EL-003 decisions 5, 7, 8, 10 and 14): migrate an
 * old record, resolve it against the declaration, work out which controls show, and clean a record before it is saved.
 *
 * Pure, like the rest of the validator: no logger, no console, no state. Each function returns what it changed as a
 * list of findings, `{ param, reason, from, to }`, and the calling host decides what to log. The declaration passed in
 * must already be valid (validateDeclaration); these functions do not check it again.
 *
 * Reasons:
 * - `clamped`: a number moved inside its range or onto its step, text cut to its length, a list shortened to its
 *   valid entries;
 * - `replaced`: a value of the wrong type or outside an enum, replaced by the default;
 * - `coerced`: a legacy 0 or 1 turned into false or true for a bool;
 * - `filled`: an id the record did not hold, filled with its default (normal for a parameter added later).
 */

import {
  PRESET_ID_MAX_LENGTH, PRESET_OPACITY_MAX_PRESETS, SETTINGS_RECORD_MAX_BYTES, STRING_VALUE_MAX_LENGTH,
} from './contract.js';
import { valueProblem } from './values.js';

/** Every finding reason, in a fixed order. A reason keeps its meaning once published. */
export const FINDING_REASONS = Object.freeze(['clamped', 'replaced', 'coerced', 'filled']);

const isPlainObject = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const same = (a, b) => (a === b ? true : JSON.stringify(a) === JSON.stringify(b));
const stored = (param) => param.type !== 'action';

/** One entry of a findings list. */
export function finding(param, reason, from, to) {
  return { param, reason, from: from === undefined ? null : from, to: to === undefined ? null : to };
}

// --- conditions ------------------------------------------------------------------------------------------------

/**
 * Whether a condition holds for these values.
 * @param {object} condition a condition from visibleWhen or enabledWhen
 * @param {Record<string, unknown>} values resolved values, keyed by parameter id
 * @param {{mediaKind?: (path: string) => string | null}} [host] what the host knows: `mediaKind` names the kind of a
 *   media library file (one of MEDIA_KINDS), or null when it cannot tell; without it a mediaKind test never holds
 * @returns {boolean}
 */
export function evaluateCondition(condition, values, host) {
  if (!isPlainObject(condition)) return true;
  if (Array.isArray(condition.all)) return condition.all.every((c) => evaluateCondition(c, values, host));
  if (Array.isArray(condition.any)) return condition.any.some((c) => evaluateCondition(c, values, host));
  if (condition.not !== undefined) return !evaluateCondition(condition.not, values, host);
  const value = values?.[condition.param];
  if ('mediaKind' in condition) {
    const kind = typeof value === 'string' && value !== '' && typeof host?.mediaKind === 'function' ? host.mediaKind(value) : null;
    return kind !== null && (condition.mediaKind ?? []).includes(kind);
  }
  if ('eq' in condition) return same(value, condition.eq);
  if ('neq' in condition) return !same(value, condition.neq);
  if ('in' in condition) return (condition.in ?? []).some((v) => same(value, v));
  if ('notIn' in condition) return !(condition.notIn ?? []).some((v) => same(value, v));
  if ('truthy' in condition) return truthy(value);
  if ('falsy' in condition) return !truthy(value);
  return true;
}

function truthy(value) {
  if (Array.isArray(value)) return value.length > 0;
  return Boolean(value);
}

/**
 * The parameter ids a condition that holds depends on (contract 0.7), which visibility chains through: every branch of
 * an all, only the branches of an any that hold, and everything a not names. So an any whose holding branch names
 * shown parameters is not hidden by a parameter its other branches name.
 */
function heldParams(condition, values, host) {
  if (!isPlainObject(condition)) return [];
  if (Array.isArray(condition.all)) return condition.all.flatMap((c) => heldParams(c, values, host));
  if (Array.isArray(condition.any)) {
    return condition.any.filter((c) => evaluateCondition(c, values, host)).flatMap((c) => heldParams(c, values, host));
  }
  return namedParams(condition);
}

/** The parameter ids a condition names. */
function namedParams(condition, out = []) {
  if (!isPlainObject(condition)) return out;
  if (Array.isArray(condition.all)) condition.all.forEach((c) => namedParams(c, out));
  else if (Array.isArray(condition.any)) condition.any.forEach((c) => namedParams(c, out));
  else if (condition.not !== undefined) namedParams(condition.not, out);
  else if (typeof condition.param === 'string') out.push(condition.param);
  return out;
}

/**
 * Which controls a panel shows and which it enables, for these resolved values.
 *
 * Visibility chains through visibleWhen: a parameter whose condition names a parameter hidden by its own condition is
 * hidden too. The `hidden` flag and deprecation hide a control without hiding the ones that test it. A deprecated
 * parameter shows only while its value differs from its default (decision 10). Hiding never changes a value.
 * @param {object} settings a valid settings declaration
 * @param {Record<string, unknown>} values resolved values
 * @returns {Record<string, {visible: boolean, enabled: boolean}>}
 */
export function fieldStates(settings, values, host) {
  const byId = new Map((settings?.parameters ?? []).map((p) => [p.id, p]));
  const shownByCondition = new Map();
  const conditionShows = (id, visiting) => {
    if (shownByCondition.has(id)) return shownByCondition.get(id);
    const param = byId.get(id);
    if (!param) return true;
    if (visiting.has(id)) return false;
    visiting.add(id);
    let shows = param.visibleWhen ? evaluateCondition(param.visibleWhen, values, host) : true;
    if (shows && param.visibleWhen) shows = heldParams(param.visibleWhen, values, host).every((named) => conditionShows(named, visiting));
    visiting.delete(id);
    shownByCondition.set(id, shows);
    return shows;
  };
  const states = {};
  for (const param of byId.values()) {
    const flags = param.flags ?? [];
    let visible = conditionShows(param.id, new Set()) && !flags.includes('hidden');
    if (visible && param.deprecated && stored(param)) visible = !same(values?.[param.id], param.default);
    const enabled = param.enabledWhen ? evaluateCondition(param.enabledWhen, values, host) : true;
    states[param.id] = { visible, enabled };
  }
  return states;
}

// --- migration -------------------------------------------------------------------------------------------------

/**
 * Bring a saved record up to the declaration's settings version with its declared steps. A record newer than the
 * declaration is returned unchanged with `newer: true`: a host draws what it knows and keeps the rest.
 * @param {object} settings a valid settings declaration
 * @param {{settingsVersion?: number, config?: Record<string, unknown>}} record
 * @returns {{config: Record<string, unknown>, settingsVersion: number, newer: boolean, steps: number}}
 */
export function migrateSettings(settings, record) {
  const target = settings?.settingsVersion ?? 1;
  const from = Number.isInteger(record?.settingsVersion) && record.settingsVersion >= 1 ? record.settingsVersion : 1;
  const config = isPlainObject(record?.config) ? { ...record.config } : {};
  if (from > target) return { config, settingsVersion: from, newer: true, steps: 0 };
  let steps = 0;
  const chain = [...(settings?.migrations ?? [])].sort((a, b) => a.from - b.from);
  for (const migration of chain) {
    if (migration.from < from || migration.to > target) continue;
    for (const step of migration.steps ?? []) {
      applyStep(config, step);
      steps += 1;
    }
  }
  return { config, settingsVersion: target, newer: false, steps };
}

function applyStep(config, step) {
  if (step.rename) {
    const { from, to } = step.rename;
    if (Object.hasOwn(config, from)) {
      if (!Object.hasOwn(config, to)) config[to] = config[from];
      delete config[from];
    }
  } else if (step.remove) {
    delete config[step.remove.id];
  } else if (step.mapValues) {
    const { id, map } = step.mapValues;
    const value = config[id];
    if (typeof value === 'string' && Object.hasOwn(map, value)) config[id] = map[value];
  } else if (step.scale) {
    const { id, factor } = step.scale;
    if (typeof config[id] === 'number' && Number.isFinite(config[id])) config[id] = config[id] * factor;
  } else if (step.coerceBool) {
    const coerced = toBool(config[step.coerceBool.id]);
    if (coerced !== undefined) config[step.coerceBool.id] = coerced;
  } else if (step.fill) {
    if (!Object.hasOwn(config, step.fill.id)) config[step.fill.id] = step.fill.value;
  }
}

function toBool(value) {
  if (typeof value === 'boolean') return value;
  if (value === 0 || value === '0' || value === 'false') return false;
  if (value === 1 || value === '1' || value === 'true') return true;
  return undefined;
}

// --- resolution ------------------------------------------------------------------------------------------------

/**
 * The one source of defaults (decision 7): declared defaults overlaid by the saved values, each made to fit its
 * parameter. Unknown ids are kept apart, untouched (decision 8). Actions hold no value and are left out.
 * Run migrateSettings first for a record from an older settings version.
 * @param {object} settings a valid settings declaration
 * @param {Record<string, unknown>} config the saved values
 * @returns {{values: Record<string, unknown>, unknown: Record<string, unknown>, findings: Array<object>}}
 */
export function resolveSettings(settings, config) {
  const saved = isPlainObject(config) ? config : {};
  const values = {};
  const findings = [];
  const declared = new Set();
  for (const param of settings?.parameters ?? []) {
    declared.add(param.id);
    if (!stored(param)) continue;
    if (!Object.hasOwn(saved, param.id)) {
      values[param.id] = clone(param.default);
      findings.push(finding(param.id, 'filled', undefined, param.default));
      continue;
    }
    const { value, reason } = fit(param, saved[param.id]);
    values[param.id] = value;
    if (reason) findings.push(finding(param.id, reason, saved[param.id], value));
  }
  const unknown = {};
  for (const [id, value] of Object.entries(saved)) if (!declared.has(id)) unknown[id] = value;
  return { values, unknown, findings };
}

const clone = (value) => (value !== null && typeof value === 'object' ? JSON.parse(JSON.stringify(value)) : value);

/** A saved value made to fit its parameter, and why it changed (or null when it did not). */
function fit(param, value) {
  if (valueProblem(param, value) === null) return { value: clone(value), reason: null };
  const fallback = { value: clone(param.default), reason: 'replaced' };
  switch (param.type) {
    case 'bool': {
      const coerced = toBool(value);
      return coerced === undefined ? fallback : { value: coerced, reason: 'coerced' };
    }
    case 'int':
    case 'float': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
      const fitted = fitNumber(param, value);
      return valueProblem(param, fitted) === null ? { value: fitted, reason: 'clamped' } : fallback;
    }
    case 'string': {
      if (typeof value !== 'string') return fallback;
      const max = param.maxLength ?? STRING_VALUE_MAX_LENGTH;
      return { value: [...value].slice(0, max).join(''), reason: 'clamped' };
    }
    case 'asset': {
      if (!param.multiple || !Array.isArray(value)) return fallback;
      const kept = value.filter((ref) => valueProblem({ ...param, multiple: false, nullable: false }, ref) === null);
      return { value: kept, reason: 'clamped' };
    }
    default:
      return fallback;
  }
}

/** A number kept within a parameter's range and put on its step. */
export function fitNumber(param, value) {
  let n = Math.min(Math.max(value, param.min), param.max);
  const step = param.type === 'int' ? (param.step ?? 1) : param.step;
  if (step !== undefined) {
    n = param.min + Math.round((n - param.min) / step) * step;
    if (n > param.max) n -= step;
    n = Number(n.toFixed(decimalsOf(step, param.min)));
  }
  if (param.type === 'int') n = Math.round(n);
  return n;
}

/** The decimals a step and its origin need, so 0.1 steps read 1.7, never 1.7000000000000002. */
export function decimalsOf(...numbers) {
  let most = 0;
  for (const n of numbers) {
    if (typeof n !== 'number' || !Number.isFinite(n)) continue;
    const text = String(n);
    const exp = text.match(/e-(\d+)$/);
    const places = exp ? Number(exp[1]) + (text.split('e')[0].split('.')[1]?.length ?? 0) : (text.split('.')[1]?.length ?? 0);
    most = Math.max(most, places);
  }
  return Math.min(most, 12);
}

// --- saving ----------------------------------------------------------------------------------------------------

/**
 * Clean a record before a host saves it (decision 14): every declared value made to fit, unknown ids kept, the size
 * cap checked. Only an oversized record should refuse a save; everything else is fixed and reported.
 * @param {object} settings a valid settings declaration
 * @param {Record<string, unknown>} config the values about to be saved
 * @returns {{ok: boolean, config: Record<string, unknown>, findings: Array<object>, oversized: boolean, bytes: number}}
 */
export function validateValues(settings, config) {
  const { values, unknown, findings } = resolveSettings(settings, config);
  const cleaned = { ...values, ...unknown };
  const bytes = new TextEncoder().encode(JSON.stringify(cleaned)).length;
  const oversized = bytes > SETTINGS_RECORD_MAX_BYTES;
  return { ok: !oversized, config: cleaned, findings, oversized, bytes };
}

// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/;

/** Whether a string is a well-formed preset id. A list of them holds up to STAGED_MAX_PRESETS (preset-timing.js). */
export const isPresetId = (id) => typeof id === 'string' && id.length > 0 && id.length <= PRESET_ID_MAX_LENGTH && !CONTROL_CHARACTERS.test(id);

/**
 * Clean the opacities a layer keeps for single presets, before a host saves them. The map stands beside `config` in the
 * layer's record as `presetOpacity`: a preset's qualified id (`<pack element id>/<preset id>`) to a whole number from 0
 * to 100. While that preset shows, its opacity replaces the layer's own; a preset the map leaves out uses the layer's.
 *
 * Only the shape of an id is checked: presets come from packs, and a layer keeps its values while a pack is away.
 * An opacity is rounded and kept within 0 to 100 (`clamped`). An entry that is not a number, or whose id is malformed,
 * is left out, so that preset uses the layer's opacity again (`replaced`, `to: null`).
 * @param {unknown} saved the map about to be saved, or undefined for a layer without one
 * @returns {{ok: boolean, presetOpacity: Record<string, number>, findings: Array<object>, tooMany: boolean}} `ok` is
 *   false only when the map names more than 500 presets
 */
export function cleanPresetOpacity(saved) {
  const kept = [];
  const findings = [];
  for (const [id, value] of Object.entries(isPlainObject(saved) ? saved : {})) {
    if (!isPresetId(id) || typeof value !== 'number' || !Number.isFinite(value)) {
      findings.push(finding(id, 'replaced', value, null));
      continue;
    }
    const opacity = Math.min(Math.max(Math.round(value), 0), 100);
    if (opacity !== value) findings.push(finding(id, 'clamped', value, opacity));
    kept.push([id, opacity]);
  }
  const tooMany = kept.length > PRESET_OPACITY_MAX_PRESETS;
  return { ok: !tooMany, presetOpacity: Object.fromEntries(kept), findings, tooMany };
}
