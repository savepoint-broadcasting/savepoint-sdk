/**
 * @module rules-conditions
 * Conditions, action keys and host action effects in a settings declaration (EL-003 decisions 5, 6 and 17).
 *
 * A condition is a test (a parameter and one operator) or one combinator (all, any, not). Tests compare typed
 * values, so a value must fit the parameter it names. Visibility may chain, but never in a loop.
 */

import { CONDITION_MAX_DEPTH, MODIFIER_CODES, RESERVED_CHORDS } from './contract.js';
import { failure, joinPath } from './failures.js';
import { valueProblem } from './values.js';

const OPERATORS = ['eq', 'neq', 'in', 'notIn', 'truthy', 'falsy', 'mediaKind'];
const COMBINATORS = ['all', 'any', 'not'];
const CONDITION_FIELDS = ['visibleWhen', 'enabledWhen'];
const RANDOMIZABLE = ['color', 'int', 'float'];

/**
 * Check every parameter's conditions, and refuse a loop of conditions.
 * @param {object[]} params
 * @param {string} base the path of the parameters list
 * @returns {object[]} failures
 */
export function checkConditions(params, base) {
  const byId = new Map(params.map((param) => [param.id, param]));
  const out = [];
  const edges = new Map();
  params.forEach((param, i) => {
    const names = new Set();
    for (const field of CONDITION_FIELDS) {
      if (param[field] === undefined) continue;
      const path = joinPath(joinPath(base, i), field);
      out.push(...checkCondition(param[field], path, param, byId, 1, names));
    }
    edges.set(param.id, names);
  });
  out.push(...findCycles(params, edges, base));
  return out;
}

function checkCondition(condition, path, owner, byId, depth, names) {
  if (depth > CONDITION_MAX_DEPTH) {
    return [failure('condition-too-deep', path, `${path} nests conditions deeper than ${CONDITION_MAX_DEPTH} levels. Flatten it with all or any.`)];
  }
  const keys = Object.keys(condition);
  const operators = keys.filter((key) => OPERATORS.includes(key));
  const combinators = keys.filter((key) => COMBINATORS.includes(key));
  const hasParam = keys.includes('param');
  if (hasParam && operators.length === 1 && combinators.length === 0) return checkTest(condition, operators[0], path, owner, byId, names);
  if (!hasParam && operators.length === 0 && combinators.length === 1) {
    const combinator = combinators[0];
    const children = combinator === 'not' ? [[joinPath(path, 'not'), condition.not]]
      : condition[combinator].map((child, i) => [joinPath(joinPath(path, combinator), i), child]);
    return children.flatMap(([childPath, child]) => checkCondition(child, childPath, owner, byId, depth + 1, names));
  }
  return [failure('condition-shape', path,
    `${path} must be either a test (param with exactly one of ${OPERATORS.join(', ')}) or exactly one of ${COMBINATORS.join(', ')}.`)];
}

function checkTest(condition, operator, path, owner, byId, names) {
  const target = byId.get(condition.param);
  if (!target || target.type === 'action' || target.id === owner.id) {
    const why = target?.id === owner.id ? 'its own parameter' : 'a parameter that holds no value or is not declared';
    return [failure('condition-param-unknown', joinPath(path, 'param'), `${path}.param "${condition.param}" names ${why}. Name another declared parameter.`)];
  }
  names.add(target.id);
  if (operator === 'mediaKind' && (target.type !== 'asset' || target.source !== 'media' || target.multiple)) {
    return [failure('condition-value-invalid', joinPath(path, 'mediaKind'),
      `${path}.mediaKind tests "${target.id}", which is not a single asset from the media library. Name an asset parameter whose source is media.`)];
  }
  const values = { eq: [condition.eq], neq: [condition.neq], in: condition.in, notIn: condition.notIn }[operator] ?? [];
  const out = [];
  for (const value of values) {
    const problem = value === null && target.nullable ? null : valueProblem(target, value);
    if (problem) {
      out.push(failure('condition-value-invalid', joinPath(path, operator),
        `${path}.${operator} compares "${target.id}" with ${JSON.stringify(value)}, which ${problem}.`));
    }
  }
  return out;
}

function findCycles(params, edges, base) {
  const out = [];
  const state = new Map();
  const visit = (id, trail) => {
    if (state.get(id) === 'done') return;
    if (state.get(id) === 'open') {
      const loop = [...trail.slice(trail.indexOf(id)), id];
      const index = params.findIndex((param) => param.id === id);
      out.push(failure('condition-cycle', joinPath(base, index), `Conditions loop through ${loop.join(' -> ')}. Break the loop.`));
      return;
    }
    state.set(id, 'open');
    for (const next of edges.get(id) ?? []) visit(next, [...trail, id]);
    state.set(id, 'done');
  };
  for (const param of params) visit(param.id, []);
  return out;
}

/**
 * Check one action's default keys and effect.
 * @param {object} param an action parameter
 * @param {string} path
 * @param {Map<string, object>} byId
 * @param {Set<string>} groupIds
 * @param {Map<string, string>} chords chord text to the path that declared it, shared across the element
 * @returns {object[]} failures
 */
export function checkAction(param, path, byId, groupIds, chords) {
  const out = [];
  if (param.effect && param.defaultKeys) {
    out.push(failure('field-not-allowed', joinPath(path, 'defaultKeys'),
      `${path}.defaultKeys apply to engine actions only; a host action with an effect takes none. Remove them.`));
  }
  (param.defaultKeys ?? []).forEach((chord, i) => out.push(...checkChord(chord, joinPath(joinPath(path, 'defaultKeys'), i), chords)));
  if (param.effect) out.push(...checkEffect(param.effect, joinPath(path, 'effect'), byId, groupIds));
  return out;
}

function checkChord(chord, path, chords) {
  const flags = { ctrl: Boolean(chord.ctrl), shift: Boolean(chord.shift), alt: Boolean(chord.alt), meta: Boolean(chord.meta) };
  const words = chordWords(chord.code, flags);
  if (MODIFIER_CODES.includes(chord.code)) {
    return [failure('key-modifier-only', joinPath(path, 'code'), `${path} is a modifier key on its own (${chord.code}). Name the key the modifiers go with.`)];
  }
  if (flags.ctrl && flags.alt) {
    return [failure('key-altgr', path, `${path} (${words}) uses Ctrl and Alt together, which is AltGr on Windows keyboards. Use another chord.`)];
  }
  if (flags.meta) {
    return [failure('key-reserved', path, `${path} (${words}) uses Meta, which the system and the browser keep for their own commands. Use Ctrl instead.`)];
  }
  const reserved = RESERVED_CHORDS.find((item) => item.code === chord.code
    && Boolean(item.ctrl) === flags.ctrl && Boolean(item.shift) === flags.shift && Boolean(item.alt) === flags.alt);
  if (reserved) return [failure('key-reserved', path, `${path} (${words}) is refused because ${reserved.why}. Use another chord.`)];
  const key = words.toLowerCase();
  if (chords.has(key)) return [failure('key-duplicate', path, `${path} (${words}) is already the default key of ${chords.get(key)}. Give each action its own chord.`)];
  chords.set(key, path);
  return [];
}

function chordWords(code, flags) {
  return [flags.ctrl && 'Ctrl', flags.alt && 'Alt', flags.shift && 'Shift', flags.meta && 'Meta', code].filter(Boolean).join(' ');
}

function checkEffect(effect, path, byId, groupIds) {
  const out = [];
  const hasParams = effect.params !== undefined;
  const hasGroup = effect.group !== undefined;
  if (effect.kind === 'randomize' && (!hasParams || hasGroup)) {
    out.push(failure('effect-invalid', path, `${path} randomizes a list of parameters: give params and leave out group.`));
  }
  if (effect.kind === 'reset' && hasParams === hasGroup) {
    out.push(failure('effect-invalid', path, `${path} resets either listed params or one group: give exactly one of them.`));
  }
  (effect.params ?? []).forEach((id, i) => {
    const target = byId.get(id);
    const allowed = effect.kind === 'randomize' ? target && RANDOMIZABLE.includes(target.type) : target && target.type !== 'action';
    if (!allowed) {
      const want = effect.kind === 'randomize' ? 'a declared color, int or float parameter' : 'a declared parameter that holds a value';
      out.push(failure('effect-invalid', joinPath(joinPath(path, 'params'), i), `${path}.params names "${id}", which is not ${want}.`));
    }
  });
  if (hasGroup && !groupIds.has(effect.group)) {
    out.push(failure('effect-invalid', joinPath(path, 'group'), `${path}.group names "${effect.group}", which is not a declared group.`));
  }
  return out;
}
