/**
 * @module rules-settings
 * The settings declaration rules (EL-003 decisions 1, 2, 4, 6, 9 and 10; EL-001 M9): per-type fields and hints,
 * defaults inside their range, groups, deprecation, actions, factory presets, data-only migrations and the 16 KB
 * cap on a full settings record. The declaration has passed the parameters schema before these run.
 */

import { RESERVED_FLAGS, SETTINGS_RECORD_MAX_BYTES, TYPE_FIELDS, TYPE_HINTS } from './contract.js';
import { failure, joinPath } from './failures.js';
import { checkAction, checkConditions } from './rules-conditions.js';
import { valueProblem } from './values.js';

const NUMERIC = ['int', 'float'];
const VOWEL_TYPES = ['int', 'enum', 'asset', 'action'];

function aType(type) {
  return `${VOWEL_TYPES.includes(type) ? 'an' : 'a'} ${type}`;
}

/**
 * Run the declaration rules.
 * @param {object} settings a schema-valid settings block
 * @param {string} base the path of the block, such as elements[0].settings
 * @returns {object[]} failures
 */
export function checkSettings(settings, base) {
  const paramsPath = joinPath(base, 'parameters');
  const byId = new Map();
  const out = [];
  settings.parameters.forEach((param, i) => {
    if (byId.has(param.id)) out.push(failure('param-id-duplicate', joinPath(joinPath(paramsPath, i), 'id'), `${paramsPath}[${i}].id repeats "${param.id}".`));
    else byId.set(param.id, param);
  });
  const groupIds = checkGroups(settings, base);
  out.push(...groupIds.failures);
  const chords = new Map();
  settings.parameters.forEach((param, i) => {
    const path = joinPath(paramsPath, i);
    out.push(...checkParameter(param, path, byId, groupIds.ids));
    if (param.type === 'action') out.push(...checkAction(param, path, byId, groupIds.ids, chords));
  });
  out.push(...checkConditions(settings.parameters, paramsPath));
  out.push(...checkFactoryPresets(settings.factoryPresets ?? [], joinPath(base, 'factoryPresets'), byId));
  out.push(...checkMigrations(settings, joinPath(base, 'migrations'), byId));
  out.push(...checkRecordSize(settings.parameters, base));
  return out;
}

function checkGroups(settings, base) {
  const ids = new Set();
  const failures = [];
  const used = new Set(settings.parameters.map((param) => param.group));
  settings.groups.forEach((group, i) => {
    const path = joinPath(joinPath(base, 'groups'), i);
    if (ids.has(group.id)) failures.push(failure('group-id-duplicate', joinPath(path, 'id'), `${path}.id repeats "${group.id}".`));
    ids.add(group.id);
    failures.push(...checkSwitch(group, path, settings.parameters));
    if (!used.has(group.id)) failures.push(failure('group-empty', path, `${path} "${group.id}" holds no parameter. Remove the group or put a parameter in it.`));
  });
  return { ids, failures };
}

/** A group's `switch` is an on-off setting of its own, and its `lead`, which only a switched group has, one of its sliders. */
function checkSwitch(group, path, parameters) {
  const invalid = (field, why) => [failure('group-switch-invalid', joinPath(path, field), `${path}.${field} "${group[field]}" ${why}.`)];
  const own = (id) => parameters.find((param) => param.id === id && param.group === group.id);
  if (group.switch !== undefined && own(group.switch)?.type !== 'bool') return invalid('switch', 'must name a bool parameter of this group');
  if (group.lead === undefined) return [];
  if (group.switch === undefined) return invalid('lead', 'is for a group with a switch. Name the switch or remove it');
  const lead = own(group.lead);
  return NUMERIC.includes(lead?.type) && lead.hint !== 'number' ? [] : invalid('lead', 'must name a slider of this group: an int or a float parameter');
}

function checkParameter(param, path, byId, groupIds) {
  const out = [];
  const allowed = TYPE_FIELDS[param.type];
  for (const field of Object.keys(param)) {
    if (!allowed.includes(field)) {
      out.push(failure('field-not-allowed', joinPath(path, field), `${path}.${field} does not apply to ${aType(param.type)} parameter. Remove it.`));
    }
  }
  if (param.hint !== undefined && !TYPE_HINTS[param.type].includes(param.hint)) {
    const hints = TYPE_HINTS[param.type];
    out.push(failure('field-value', joinPath(path, 'hint'),
      `${path}.hint "${param.hint}" does not apply to ${aType(param.type)} parameter${hints.length ? `; use ${hints.join(' or ')}` : ''}.`));
  }
  if (param.group === undefined) out.push(failure('group-missing', joinPath(path, 'group'), `${path} needs a group: name one of the declared groups.`));
  else if (!groupIds.has(param.group)) out.push(failure('group-unknown', joinPath(path, 'group'), `${path}.group "${param.group}" is not a declared group.`));
  for (const flag of param.flags ?? []) {
    if (RESERVED_FLAGS.includes(flag)) out.push(failure('flag-reserved', joinPath(path, 'flags'), `${path}.flags "${flag}" is reserved for a later contract. Remove it.`));
  }
  const replacedBy = param.deprecated?.replacedBy;
  if (replacedBy !== undefined && (replacedBy === param.id || !byId.has(replacedBy))) {
    out.push(failure('param-replaced-by-unknown', joinPath(joinPath(path, 'deprecated'), 'replacedBy'),
      `${path}.deprecated.replacedBy "${replacedBy}" must name another declared parameter.`));
  }
  out.push(...checkShape(param, path));
  return out;
}

function checkShape(param, path) {
  const out = [];
  const missing = (field, why) => out.push(failure('field-missing', joinPath(path, field), `${path} needs "${field}"${why}.`));
  if (NUMERIC.includes(param.type)) {
    if (param.min === undefined) missing('min', ` for ${aType(param.type)} parameter`);
    if (param.max === undefined) missing('max', ` for ${aType(param.type)} parameter`);
    out.push(...rangeShape(param, path));
  }
  if (param.type === 'enum' && param.values === undefined) missing('values', ', the list of values');
  if (param.type === 'asset' && param.source === undefined) missing('source', ', the host source it draws from');
  if (param.type === 'asset' && param.multiple && param.nullable) {
    out.push(failure('field-not-allowed', joinPath(path, 'nullable'), `${path}.nullable does not apply to a list; an empty list means none. Remove it.`));
  }
  if (param.type === 'action') return out;
  if (!Object.hasOwn(param, 'default')) {
    missing('default', '');
    return out;
  }
  const problem = valueProblem(param, param.default);
  if (problem) out.push(failure('param-default-invalid', joinPath(path, 'default'), `${path}.default ${JSON.stringify(param.default)} ${problem}.`));
  return out;
}

function rangeShape(param, path) {
  const { min, max, step } = param;
  if (typeof min !== 'number' || typeof max !== 'number') return [];
  if (min >= max) return [failure('param-range-invalid', path, `${path} needs min below max; min is ${min} and max is ${max}.`)];
  const wholes = [min, max, step ?? 1].every(Number.isInteger);
  if (param.type === 'int' && !wholes) return [failure('param-range-invalid', path, `${path} is an int parameter, so min, max and step must be whole numbers.`)];
  if (step !== undefined && step > max - min) return [failure('param-range-invalid', joinPath(path, 'step'), `${path}.step ${step} is larger than the range from ${min} to ${max}.`)];
  return [];
}

function checkFactoryPresets(presets, base, byId) {
  const out = [];
  const ids = new Set();
  presets.forEach((preset, i) => {
    const path = joinPath(base, i);
    if (ids.has(preset.id)) out.push(failure('factory-preset-duplicate', joinPath(path, 'id'), `${path}.id repeats "${preset.id}".`));
    ids.add(preset.id);
    for (const [id, value] of Object.entries(preset.values)) {
      const target = byId.get(id);
      const valuePath = joinPath(joinPath(path, 'values'), id);
      if (!target || target.type === 'action') {
        out.push(failure('factory-preset-invalid', valuePath, `${valuePath} names "${id}", which is not a declared parameter that holds a value.`));
        continue;
      }
      const problem = valueProblem(target, value);
      if (problem) out.push(failure('factory-preset-invalid', valuePath, `${valuePath} ${JSON.stringify(value)} ${problem}.`));
    }
  });
  return out;
}

function checkMigrations(settings, base, byId) {
  const migrations = settings.migrations ?? [];
  const out = [];
  migrations.forEach((migration, i) => {
    const path = joinPath(base, i);
    const expectedFrom = i === 0 ? migration.from : migrations[i - 1].to;
    if (migration.to !== migration.from + 1 || migration.from !== expectedFrom) {
      out.push(failure('migration-chain', path, `${path} must go one version at a time, from ${expectedFrom} to ${expectedFrom + 1}.`));
    }
  });
  const last = migrations[migrations.length - 1];
  if (last && last.to !== settings.settingsVersion) {
    out.push(failure('migration-chain', base, `${base} must end at settingsVersion ${settings.settingsVersion}; the last step ends at ${last.to}.`));
  }
  const steps = migrations.flatMap((migration, m) => migration.steps.map((step, s) => ({ step, path: joinPath(joinPath(joinPath(base, m), 'steps'), s) })));
  steps.forEach(({ step, path }, index) => {
    const renamedLater = new Set(steps.slice(index + 1).map((later) => later.step.rename?.from).filter(Boolean));
    out.push(...checkStep(step, path, byId, renamedLater));
  });
  return out;
}

function checkStep(step, path, byId, renamedLater) {
  const [name, body] = Object.entries(step)[0];
  const stepPath = joinPath(path, name);
  if (name === 'remove') {
    return byId.has(body.id) ? [failure('migration-step-invalid', stepPath, `${stepPath} removes "${body.id}", which the declaration still has.`)] : [];
  }
  const out = [];
  if (name === 'rename' && byId.has(body.from) && !renamedLater.has(body.from)) {
    out.push(failure('migration-step-invalid', stepPath, `${stepPath} renames "${body.from}", which the declaration still has.`));
  }
  const target = name === 'rename' ? body.to : body.id;
  const param = byId.get(target);
  if (!param || param.type === 'action') {
    if (!renamedLater.has(target)) out.push(failure('migration-id-unknown', stepPath, `${stepPath} names "${target}", which no declared parameter or later rename uses.`));
    return out;
  }
  out.push(...stepFitsParam(name, body, param, stepPath));
  return out;
}

function stepFitsParam(name, body, param, path) {
  const wrongType = (want) => [failure('migration-step-invalid', path, `${path} needs ${want}, and "${param.id}" is ${aType(param.type)} parameter.`)];
  switch (name) {
    case 'mapValues': {
      if (param.type !== 'enum') return wrongType('an enum parameter');
      const bad = Object.values(body.map).filter((value) => !param.values.includes(value));
      return bad.length ? [failure('migration-value-invalid', path, `${path} maps to ${bad.join(', ')}, which "${param.id}" does not list in values.`)] : [];
    }
    case 'scale':
      if (!NUMERIC.includes(param.type)) return wrongType('an int or float parameter');
      return body.factor === 0 ? [failure('migration-value-invalid', path, `${path} scales by zero; use fill to set a value.`)] : [];
    case 'coerceBool':
      return param.type === 'bool' ? [] : wrongType('a bool parameter');
    case 'fill': {
      const problem = valueProblem(param, body.value);
      return problem ? [failure('migration-value-invalid', path, `${path} fills ${JSON.stringify(body.value)}, which ${problem}.`)] : [];
    }
    default:
      return [];
  }
}

function checkRecordSize(params, base) {
  const record = {};
  for (const param of params) {
    if (param.type !== 'action' && Object.hasOwn(param, 'default')) record[param.id] = param.default;
  }
  const bytes = new TextEncoder().encode(JSON.stringify(record)).length;
  if (bytes <= SETTINGS_RECORD_MAX_BYTES) return [];
  return [failure('settings-too-large', base,
    `${base} defaults take ${bytes} bytes saved, over the studio's ${SETTINGS_RECORD_MAX_BYTES}-byte limit for one layer. Shorten the defaults.`)];
}
