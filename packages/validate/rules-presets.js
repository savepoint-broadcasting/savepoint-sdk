/**
 * @module rules-presets
 * The `butterchurn-eel` preset format (EL-001 M7; EL-014 S10): Butterchurn 3 preset JSON whose equations travel as
 * EEL source, compiled to WebAssembly by SavePoint's WASM-only engine. A preset carrying JavaScript equations, or
 * asking for JavaScript with `useJS`, is refused, because the engine builds those with `new Function`. The shape is
 * the one converted presets have: four shapes, four waves, numeric base values and EEL and shader source strings.
 *
 * Contract 0.4 adds extended presets, for packages whose `sdk` range reaches it: up to 16 shapes and 16 waves, and an
 * optional `sprites` list. A sprite names an image the package lists under `provenance.sprites`, and carries base
 * values, init and per-frame EEL code, an optional colour key, and optional `extras`: plain values from the source
 * format that the engine does not interpret.
 *
 * Contract 0.5 adds double presets, for packages whose `sdk` range reaches it: `{ double, presets }`, where `presets` holds
 * two whole presets and `double` says how the engine mixes them for as long as they show: a pattern, how far the mix stands
 * from the first preset (0) to the second (1), which side of the pattern the second takes, and five numbers the pattern
 * draws its details from. Neither of the two may itself be a double or carry sprites.
 */

import { DOUBLE_PATTERNS, LIMITS } from './contract.js';
import { failure } from './failures.js';
import { parseJsonText } from './json-text.js';
import { isPlainObject } from './schema-check.js';

const TOP_FIELDS = ['version', 'baseVals', 'shapes', 'waves', 'init_eqs_eel', 'frame_eqs_eel', 'pixel_eqs_eel', 'warp', 'comp'];
const SOURCE_FIELDS = ['init_eqs_eel', 'frame_eqs_eel', 'pixel_eqs_eel', 'warp', 'comp'];
const SHAPE_FIELDS = ['baseVals', 'init_eqs_eel', 'frame_eqs_eel'];
const WAVE_FIELDS = ['baseVals', 'init_eqs_eel', 'frame_eqs_eel', 'point_eqs_eel'];
const JAVASCRIPT_FIELD = /^useJS$|_eqs_str$|^(init|frame|pixel|point)_eqs$/;
const BASE_VALUE_NAME = /^[a-z_][a-z0-9_]{0,63}$/;
const OPTIONAL_TOP_FIELDS = ['sprites'];
const SPRITE_FIELDS = ['image', 'baseVals', 'init_eqs_eel', 'frame_eqs_eel'];
const OPTIONAL_SPRITE_FIELDS = ['colorkey', 'extras'];
const SPRITE_IMAGE_NAME = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,63}$/;
const EXTRA_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;
const DOUBLE_FIELDS = ['double', 'presets'];
const MIX_FIELDS = ['pattern', 'progress', 'direction', 'random'];
const RANDOM_COUNT = 5;
const BASE_COUNT = 4;
const EXTENDED_COUNT = 16;
const MAX_SPRITES = 16;
const MAX_EXTRAS = 64;
const MAX_EXTRA_TEXT = 256;
const MAX_BASE_VALUES = 256;
const MAX_SOURCE_LENGTH = 65536;
const MAX_REPORTED = 10;

/**
 * Check one preset file's content.
 * @param {string|Uint8Array|object} content the file's text or bytes, or an already parsed object
 * @param {string} file the file's path in the package, used in messages
 * @param {{ extended?: boolean, doubles?: boolean }} [options] `extended`: the package's sdk range reaches contract 0.4,
 *   so its presets may have up to 16 shapes and waves and carry sprites; `doubles`: it reaches contract 0.5, so a file may
 *   hold a double preset (both default to true: a lone preset is checked against this contract)
 * @returns {object[]} failures
 */
export function checkPreset(content, file, { extended = true, doubles = true } = {}) {
  const parsed = parse(content, file);
  if (parsed.failures) return parsed.failures;
  const preset = parsed.value;
  if (!isPlainObject(preset)) return [bad(file, 'is not a JSON object')];
  return Object.hasOwn(preset, 'double') ? checkDouble(preset, file, { extended, doubles }) : checkSingle(preset, file, { extended });
}

function checkDouble(preset, file, { extended, doubles }) {
  if (!doubles) return [bad(file, 'is a double preset, which needs a package that declares contract 0.5 or later')];
  const out = [];
  for (const key of Object.keys(preset)) {
    if (!DOUBLE_FIELDS.includes(key)) out.push(bad(file, `has the field "${key}", which a double preset does not define`));
  }
  out.push(...mix(preset.double, file));
  if (!Array.isArray(preset.presets) || preset.presets.length !== 2) return [...out, bad(file, 'is a double preset that does not hold exactly two presets')];
  preset.presets.forEach((half, i) => {
    const at = `${file}, preset ${i + 1},`;
    if (!isPlainObject(half)) out.push(bad(at, 'is not an object', file));
    else if (Object.hasOwn(half, 'double')) out.push(bad(at, 'is itself a double preset', file));
    else if (Object.hasOwn(half, 'sprites')) out.push(bad(at, 'has sprites, which a double preset may not carry', file));
    else out.push(...checkSingle(half, at, { extended }).map((f) => ({ ...f, file })));
  });
  return out.slice(0, MAX_REPORTED);
}

function mix(double, file) {
  if (!isPlainObject(double)) return [bad(file, 'has a "double" that is not an object')];
  const out = [];
  for (const key of Object.keys(double)) {
    if (!MIX_FIELDS.includes(key)) out.push(bad(file, `has the field "double.${key}", which a double preset does not define`));
  }
  const share = (n) => typeof n === 'number' && n >= 0 && n <= 1;
  if (!DOUBLE_PATTERNS.includes(double.pattern)) out.push(bad(file, `has a double.pattern that is not one of ${DOUBLE_PATTERNS.join(', ')}`));
  if (!share(double.progress)) out.push(bad(file, 'has a double.progress that is not a number from 0 to 1'));
  if (double.direction !== 1 && double.direction !== -1) out.push(bad(file, 'has a double.direction other than 1 or -1'));
  if (!Array.isArray(double.random) || double.random.length !== RANDOM_COUNT || !double.random.every(share)) {
    out.push(bad(file, `has a double.random that is not a list of ${RANDOM_COUNT} numbers from 0 to 1`));
  }
  return out;
}

function checkSingle(preset, file, { extended }) {
  const javascript = javascriptFields(preset);
  if (javascript.length) {
    const shown = javascript.slice(0, 4).join(', ');
    return [failure('preset-javascript', '', `${file} carries JavaScript (${shown}). Only presets with EEL equations are accepted; convert it to the butterchurn-eel format.`, file)];
  }
  const out = [];
  for (const key of Object.keys(preset)) {
    if (OPTIONAL_TOP_FIELDS.includes(key) && !extended) out.push(bad(file, `has "${key}", which needs a package that declares contract 0.4 or later`));
    else if (!TOP_FIELDS.includes(key) && !OPTIONAL_TOP_FIELDS.includes(key)) out.push(bad(file, `has the field "${key}", which the butterchurn-eel format does not define`));
  }
  for (const key of TOP_FIELDS) {
    if (!Object.hasOwn(preset, key)) out.push(bad(file, missingWords(key)));
  }
  if (Object.hasOwn(preset, 'version') && preset.version !== 1 && preset.version !== 2) out.push(bad(file, 'has a version other than 1 or 2'));
  out.push(...baseValues(preset.baseVals, 'baseVals', file));
  for (const key of SOURCE_FIELDS) out.push(...sourceText(preset[key], key, file));
  const most = extended ? EXTENDED_COUNT : BASE_COUNT;
  out.push(...parts(preset.shapes, 'shapes', most, SHAPE_FIELDS, file));
  out.push(...parts(preset.waves, 'waves', most, WAVE_FIELDS, file));
  if (extended && Object.hasOwn(preset, 'sprites')) out.push(...sprites(preset.sprites, file));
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
  for (const list of ['shapes', 'waves', 'sprites']) {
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

function parts(list, where, most, fields, file) {
  if (list === undefined) return [];
  if (!Array.isArray(list) || list.length < BASE_COUNT || list.length > most) {
    return [bad(file, most === BASE_COUNT ? `must have exactly ${BASE_COUNT} ${where}` : `must have from ${BASE_COUNT} to ${most} ${where}`)];
  }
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

function sprites(list, file) {
  if (!Array.isArray(list) || list.length > MAX_SPRITES) return [bad(file, `has sprites that are not a list of at most ${MAX_SPRITES}`)];
  const out = [];
  list.forEach((sprite, i) => {
    const at = `sprites[${i}]`;
    if (!isPlainObject(sprite)) {
      out.push(bad(file, `has ${at} that is not an object`));
      return;
    }
    for (const key of Object.keys(sprite)) {
      if (!SPRITE_FIELDS.includes(key) && !OPTIONAL_SPRITE_FIELDS.includes(key)) out.push(bad(file, `has the field "${key}" in ${at}, which the butterchurn-eel format does not define`));
    }
    for (const key of SPRITE_FIELDS) {
      if (!Object.hasOwn(sprite, key)) out.push(bad(file, `is missing ${at}.${key}`));
    }
    if (Object.hasOwn(sprite, 'image') && (typeof sprite.image !== 'string' || !SPRITE_IMAGE_NAME.test(sprite.image))) {
      out.push(bad(file, `has ${at}.image that is not a plain image name`));
    }
    if (Object.hasOwn(sprite, 'colorkey') && !(Number.isInteger(sprite.colorkey) && sprite.colorkey >= 0 && sprite.colorkey <= 0xffffff)) {
      out.push(bad(file, `has ${at}.colorkey that is not an RGB colour number from 0 to 16777215`));
    }
    out.push(...baseValues(sprite.baseVals, `${at}.baseVals`, file));
    out.push(...sourceText(sprite.init_eqs_eel, `${at}.init_eqs_eel`, file));
    out.push(...sourceText(sprite.frame_eqs_eel, `${at}.frame_eqs_eel`, file));
    if (Object.hasOwn(sprite, 'extras')) out.push(...extras(sprite.extras, `${at}.extras`, file));
  });
  return out;
}

function extras(values, where, file) {
  if (!isPlainObject(values)) return [bad(file, `has ${where} that is not an object`)];
  const entries = Object.entries(values);
  if (entries.length > MAX_EXTRAS) return [bad(file, `has more than ${MAX_EXTRAS} values in ${where}`)];
  for (const [name, value] of entries) {
    if (!EXTRA_NAME.test(name)) return [bad(file, `has the name "${name}" in ${where}, which is not a plain name`)];
    const ok = (typeof value === 'number' && Number.isFinite(value)) || (typeof value === 'string' && value.length <= MAX_EXTRA_TEXT);
    if (!ok) return [bad(file, `has ${where}.${name} that is neither a finite number nor text of at most ${MAX_EXTRA_TEXT} characters`)];
  }
  return [];
}

function bad(named, reason, file = named) {
  return failure('preset-format-invalid', '', `${named} ${reason}.`, file);
}
