/**
 * @module rules-presets
 * The `butterchurn-eel` preset format (EL-001 M7; EL-014 S10): Butterchurn 3 preset JSON whose equations travel as
 * EEL source, compiled to WebAssembly by SavePoint's WASM-only engine. A preset carrying JavaScript equations, or
 * asking for JavaScript with `useJS`, is refused, because the engine builds those with `new Function`. The shape is
 * the one converted presets have: four shapes, four waves, numeric base values and EEL and shader source strings.
 */

import { LIMITS } from './contract.js';
import { failure } from './failures.js';
import { parseJsonText } from './json-text.js';
import { isPlainObject } from './schema-check.js';

const TOP_FIELDS = ['version', 'baseVals', 'shapes', 'waves', 'init_eqs_eel', 'frame_eqs_eel', 'pixel_eqs_eel', 'warp', 'comp'];
const SOURCE_FIELDS = ['init_eqs_eel', 'frame_eqs_eel', 'pixel_eqs_eel', 'warp', 'comp'];
const SHAPE_FIELDS = ['baseVals', 'init_eqs_eel', 'frame_eqs_eel'];
const WAVE_FIELDS = ['baseVals', 'init_eqs_eel', 'frame_eqs_eel', 'point_eqs_eel'];
const JAVASCRIPT_FIELD = /^useJS$|_eqs_str$|^(init|frame|pixel|point)_eqs$/;
const BASE_VALUE_NAME = /^[a-z_][a-z0-9_]{0,63}$/;
const SHAPE_COUNT = 4;
const WAVE_COUNT = 4;
const MAX_BASE_VALUES = 256;
const MAX_SOURCE_LENGTH = 65536;
const MAX_REPORTED = 10;

/**
 * Check one preset file's content.
 * @param {string|Uint8Array|object} content the file's text or bytes, or an already parsed object
 * @param {string} file the file's path in the package, used in messages
 * @returns {object[]} failures
 */
export function checkPreset(content, file) {
  const parsed = parse(content, file);
  if (parsed.failures) return parsed.failures;
  const preset = parsed.value;
  if (!isPlainObject(preset)) return [bad(file, 'is not a JSON object')];
  const javascript = javascriptFields(preset);
  if (javascript.length) {
    const shown = javascript.slice(0, 4).join(', ');
    return [failure('preset-javascript', '', `${file} carries JavaScript (${shown}). Only presets with EEL equations are accepted; convert it to the butterchurn-eel format.`, file)];
  }
  const out = [];
  for (const key of Object.keys(preset)) {
    if (!TOP_FIELDS.includes(key)) out.push(bad(file, `has the field "${key}", which the butterchurn-eel format does not define`));
  }
  for (const key of TOP_FIELDS) {
    if (!Object.hasOwn(preset, key)) out.push(bad(file, missingWords(key)));
  }
  if (Object.hasOwn(preset, 'version') && preset.version !== 1 && preset.version !== 2) out.push(bad(file, 'has a version other than 1 or 2'));
  out.push(...baseValues(preset.baseVals, 'baseVals', file));
  for (const key of SOURCE_FIELDS) out.push(...sourceText(preset[key], key, file));
  out.push(...parts(preset.shapes, 'shapes', SHAPE_COUNT, SHAPE_FIELDS, file));
  out.push(...parts(preset.waves, 'waves', WAVE_COUNT, WAVE_FIELDS, file));
  return out.slice(0, MAX_REPORTED);
}

function parse(content, file) {
  if (isPlainObject(content)) return { value: content };
  const bytes = typeof content === 'string' ? new TextEncoder().encode(content) : content;
  if (!(bytes instanceof Uint8Array)) return { failures: [bad(file, 'has no readable content')] };
  if (bytes.length > LIMITS.maxPresetBytes) {
    return { failures: [failure('preset-too-large', '', `${file} is ${bytes.length} bytes; a preset may be at most ${LIMITS.maxPresetBytes} bytes.`, file)] };
  }
  let text;
  try {
    text = typeof content === 'string' ? content : new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return { failures: [failure('json-invalid', '', `${file} is not valid UTF-8 JSON.`, file)] };
  }
  const { value, problem } = parseJsonText(text);
  if (problem === 'is not valid JSON') return { failures: [failure('json-invalid', '', `${file} is not valid UTF-8 JSON.`, file)] };
  if (problem) return { failures: [failure('json-invalid', '', `${file} ${problem}.`, file)] };
  return { value };
}

function javascriptFields(preset) {
  const found = [];
  const scan = (object, prefix) => {
    if (!isPlainObject(object)) return;
    for (const key of Object.keys(object)) {
      if (JAVASCRIPT_FIELD.test(key)) found.push(`${prefix}${key}`);
    }
  };
  scan(preset, '');
  for (const list of ['shapes', 'waves']) {
    if (Array.isArray(preset[list])) preset[list].forEach((item, i) => scan(item, `${list}[${i}].`));
  }
  return found;
}

function missingWords(key) {
  if (key === 'init_eqs_eel') return 'has no EEL source (init_eqs_eel), so it could run only as JavaScript';
  return `is missing the field "${key}"`;
}

function baseValues(values, where, file) {
  if (values === undefined) return [];
  if (!isPlainObject(values)) return [bad(file, `has ${where} that is not an object`)];
  const entries = Object.entries(values);
  if (entries.length > MAX_BASE_VALUES) return [bad(file, `has more than ${MAX_BASE_VALUES} values in ${where}`)];
  for (const [name, value] of entries) {
    if (!BASE_VALUE_NAME.test(name)) return [bad(file, `has the base value name "${name}" in ${where}, which is not a plain lower-case name`)];
    if (typeof value !== 'number' || !Number.isFinite(value)) return [bad(file, `has ${where}.${name} that is not a finite number`)];
  }
  return [];
}

function sourceText(value, where, file) {
  if (value === undefined) return [];
  if (typeof value !== 'string') return [bad(file, `has ${where} that is not text`)];
  return value.length > MAX_SOURCE_LENGTH ? [bad(file, `has ${where} longer than ${MAX_SOURCE_LENGTH} characters`)] : [];
}

function parts(list, where, count, fields, file) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length !== count) return [bad(file, `must have exactly ${count} ${where}`)];
  const out = [];
  list.forEach((item, i) => {
    const at = `${where}[${i}]`;
    if (!isPlainObject(item)) {
      out.push(bad(file, `has ${at} that is not an object`));
      return;
    }
    for (const key of Object.keys(item)) {
      if (!fields.includes(key)) out.push(bad(file, `has the field "${key}" in ${at}, which the butterchurn-eel format does not define`));
    }
    for (const key of fields) {
      if (!Object.hasOwn(item, key)) out.push(bad(file, `is missing ${at}.${key}`));
    }
    out.push(...baseValues(item.baseVals, `${at}.baseVals`, file));
    for (const key of fields.slice(1)) out.push(...sourceText(item[key], `${at}.${key}`, file));
  });
  return out;
}

function bad(file, reason) {
  return failure('preset-format-invalid', '', `${file} ${reason}.`, file);
}
