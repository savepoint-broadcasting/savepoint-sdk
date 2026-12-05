/**
 * @module rules-strings
 * Strings file rules (EL-001 M14; EL-003 decision 11). English is required and must hold every key the manifest
 * needs. Another locale may hold any subset of the English keys and falls back to English for the rest. A key the
 * manifest does not need is refused, and so is markup or interpolation in any text, with one exception: an element's
 * offer.body may hold the token {{minutes}} (contract 0.3).
 *
 * Keys, all nested under the package's namespace: package.name, package.description, package.fulfilment.name and
 * package.fulfilment.instructions (with rights.vendorFulfilment), and per element under element.<local>: name,
 * description, params.<id>.label, params.<id>.help (optional), params.<id>.options.<value> (each enum value),
 * params.<id>.deprecated (each deprecated parameter), groups.<id>, actions.<id> (an action's label),
 * presets.<id> (each factory settings preset), and offer.title and offer.body (optional, as a pair in English, for
 * an element whose watermark applies with removedBy watermark_off: the text a host shows with its own button). An
 * offer needs a manifest whose sdk range reaches contract 0.3 (OFFER_SINCE); a package written for 0.2 still loads,
 * without one.
 */

import { CONTRACT_SEMVER, LOCALES, OFFER_BODY_TOKEN, OFFER_SINCE } from './contract.js';
import { failure } from './failures.js';
import { sdkReaches } from './rules-identity.js';
import { findNonJson, isPlainObject } from './schema-check.js';
import { plainTextProblem } from './text.js';

/** The `$id` of the strings schema. */
export const STRINGS_SCHEMA_ID = 'urn:savepoint:elements:contract-0:strings';

/**
 * Every strings key a manifest needs in English, and every key a strings file may hold. `held` lists the offer keys
 * an element would take but its manifest's sdk range does not reach the contract that added them.
 * @param {object} manifest a schema-valid manifest
 * @returns {{required: Set<string>, allowed: Set<string>, held: Set<string>}}
 */
export function expectedKeys(manifest) {
  const required = new Set(['package.name', 'package.description']);
  const optional = new Set();
  const held = new Set();
  const offers = sdkReaches(manifest.sdk, OFFER_SINCE) ? optional : held;
  if (manifest.rights.vendorFulfilment) {
    required.add('package.fulfilment.name');
    required.add('package.fulfilment.instructions');
  }
  for (const element of manifest.elements) {
    const base = `element.${element.id.slice(element.id.lastIndexOf('.') + 1)}`;
    required.add(`${base}.name`);
    required.add(`${base}.description`);
    if (hasOffer(element)) {
      offers.add(`${base}.offer.title`);
      offers.add(`${base}.offer.body`);
    }
    const settings = element.settings;
    if (!settings) continue;
    for (const group of settings.groups) required.add(`${base}.groups.${group.id}`);
    for (const preset of settings.factoryPresets ?? []) required.add(`${base}.presets.${preset.id}`);
    for (const param of settings.parameters) {
      if (param.type === 'action') {
        required.add(`${base}.actions.${param.id}`);
        continue;
      }
      required.add(`${base}.params.${param.id}.label`);
      optional.add(`${base}.params.${param.id}.help`);
      if (param.deprecated) required.add(`${base}.params.${param.id}.deprecated`);
      if (param.type === 'enum') for (const value of param.values ?? []) required.add(`${base}.params.${param.id}.options.${value}`);
    }
  }
  return { required, allowed: new Set([...required, ...optional]), held };
}

/**
 * Whether an element may carry offer text: its watermark applies and the store removes it, which is when a host
 * shows the offer with its own button.
 * @param {object} element
 * @returns {boolean}
 */
function hasOffer(element) {
  return element.watermark?.applies === true && element.watermark.removedBy === 'watermark_off';
}

const OFFER_BODY = /^element\.[a-z][a-z0-9-]*\.offer\.body$/;
const OFFER_PAIR = /^(element\.[a-z][a-z0-9-]*\.offer)\.(title|body)$/;

/**
 * Check every strings file of a package.
 * @param {object} manifest a manifest that has passed every manifest rule
 * @param {Record<string, unknown>} byLocale each parsed strings file, keyed by locale code
 * @param {(schemaId: string, value: unknown, rootLabel: string) => object[]} checkSchema
 * @param {string[]} [presentLocales] locales whose file exists even if it could not be parsed
 * @returns {object[]} failures
 */
export function checkStrings(manifest, byLocale, checkSchema, presentLocales = Object.keys(byLocale)) {
  const out = [];
  if (!presentLocales.includes('en') && !Object.hasOwn(byLocale, 'en')) {
    out.push(failure('strings-english-missing', '', 'The package needs strings/en.json: English text is required.', 'strings/en.json'));
  }
  const { required, allowed, held } = expectedKeys(manifest);
  const english = isPlainObject(byLocale.en) && !findNonJson(byLocale.en) ? flatten(byLocale.en) : null;
  for (const [locale, data] of Object.entries(byLocale)) {
    const file = `strings/${locale}.json`;
    if (!LOCALES.includes(locale)) {
      out.push(failure('strings-locale-unknown', '', `${file} names the locale "${locale}". Strings files use ${LOCALES.join(', ')}.`, file));
      continue;
    }
    const nonJson = findNonJson(data);
    if (nonJson) {
      out.push(failure('field-type', nonJson.path, `${file}: ${nonJson.path || 'the file'} ${nonJson.reason}; a strings file holds JSON data only.`, file));
      continue;
    }
    const schemaFailures = checkSchema(STRINGS_SCHEMA_ID, data, file);
    if (schemaFailures.length) {
      out.push(...schemaFailures.map((item) => failure(item.kind, item.path, item.path ? `${file}: ${item.message}` : item.message, file)));
      continue;
    }
    const leaves = flatten(data);
    for (const [key, text] of leaves) {
      out.push(...(held.has(key) ? heldLeaf(key, file, manifest.sdk) : checkLeaf(key, text, file, locale, allowed, english)));
    }
    if (locale !== 'en') continue;
    for (const key of required) {
      if (!leaves.has(key)) out.push(failure('strings-key-missing', key, `${file} needs the key ${key}.`, file));
    }
    out.push(...checkOfferPairs(leaves, file, allowed));
  }
  return out;
}

// English carries offer.title and offer.body together, so every locale can fall back to a whole offer. A translated
// offer key that English lacks is already refused by checkLeaf.
function checkOfferPairs(leaves, file, allowed) {
  const out = [];
  for (const key of leaves.keys()) {
    const match = OFFER_PAIR.exec(key);
    if (!match || !allowed.has(key)) continue;
    const other = `${match[1]}.${match[2] === 'title' ? 'body' : 'title'}`;
    if (!leaves.has(other)) {
      out.push(failure('strings-key-missing', other, `${file} has ${key} without ${other}. An offer in English needs both its title and its body.`, file));
    }
  }
  return out;
}

// An offer key in a package whose sdk range is for a contract before offer text: the package may declare the newer one.
function heldLeaf(key, file, sdk) {
  return [failure('strings-key-unknown', key,
    `${file} has the key ${key}, but sdk "${sdk}" is for a contract before offer text. Set sdk to ^${CONTRACT_SEMVER} to use it, or remove the key.`, file)];
}

function checkLeaf(key, text, file, locale, allowed, english) {
  if (!allowed.has(key)) {
    return [failure('strings-key-unknown', key, `${file} has the key ${key}, which the manifest does not use. Remove it, or correct the key.`, file)];
  }
  if (locale !== 'en' && english && !english.has(key)) {
    return [failure('strings-key-unknown', key, `${file} has the key ${key}, which en.json lacks. Add it to en.json first.`, file)];
  }
  if (text.trim() === '') return [failure('strings-empty', key, `${file} holds only spaces at ${key}. Write the text, or remove the key.`, file)];
  if (OFFER_BODY.test(key)) return checkOfferBody(key, text, file);
  const problem = plainTextProblem(text);
  return problem ? [failure('strings-markup', key, `${file} at ${key} ${problem}.`, file)] : [];
}

// offer.body may hold the token exactly as written, any number of times; what is left must be plain text.
function checkOfferBody(key, text, file) {
  const problem = plainTextProblem(text.split(OFFER_BODY_TOKEN).join(''));
  if (!problem) return [];
  const message = problem.startsWith('holds interpolation')
    ? `holds interpolation other than ${OFFER_BODY_TOKEN}, the one token an offer body may hold, written exactly so`
    : problem;
  return [failure('strings-markup', key, `${file} at ${key} ${message}.`, file)];
}

function flatten(data) {
  const leaves = new Map();
  const walk = (node, prefix) => {
    for (const [key, value] of Object.entries(node)) {
      const path = prefix ? `${prefix}.${key}` : key;
      if (isPlainObject(value)) walk(value, path);
      else if (typeof value === 'string') leaves.set(path, value);
    }
  };
  walk(data, '');
  return leaves;
}
