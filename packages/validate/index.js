/**
 * @module savepoint-sdk/validate
 * The SavePoint element package validator for SDK contract 0.7.
 *
 * Pure: it reads no file, opens no connection, logs nothing and keeps no state between calls. The caller hands it
 * a manifest object and, for a whole package, a listing of the package's files with their content; it returns
 * `{ ok, failures }`, and the caller decides what to log and do. The same release runs in the SDK, in a host's
 * vendored copy and in the store's intake, so a package that passes on a vendor's machine passes everywhere.
 *
 * Unknown fields are refused, a package file the manifest does not name is refused, and a preset outside the
 * butterchurn-eel format is refused (EL-001 M16; EL-014 S10).
 *
 * It also carries the settings functions a host runs on saved values (settings.js, EL-003): migrate, resolve, the
 * condition evaluator and the save-time check.
 *
 * And the review-time names check (names.js, since SDK 0.4.0), which a reviewer and the store's intake run; a host
 * never refuses a package on it.
 */

import {
  ARCHIVE, CONTRACT_SEMVER, CONTRACT_VERSION, ENGINES, FORMATS, LIMITS, LOCALES, MEDIA_KINDS, MOVEMENTS, OFFER_BODY_TOKEN, PRESET_PAIRS, PRESET_TIMING, READS_EARLIER, SOLD,
  SOLD_SINCE, STAGED_MAX_PRESETS, TRACK_COMPONENT_MODES, TRACK_LAYOUTS_SINCE, WATERMARK_TITLE_LIMITS,
} from './contract.js';
import { ERROR_KINDS, failure, result, where } from './failures.js';
import { checkIdentity } from './rules-identity.js';
import { checkElements } from './rules-runtime.js';
import { checkSettingsAdditions } from './rules-additions.js';
import { checkRights } from './rules-rights.js';
import { checkSettings } from './rules-settings.js';
import { checkFiles, checkListingAlone, checkNamedPaths } from './rules-files.js';
import { checkPreset } from './rules-presets.js';
import { checkStrings, expectedKeys, STRINGS_SCHEMA_ID } from './rules-strings.js';
import { createSchemaChecker, findNonJson } from './schema-check.js';
import { MANIFEST_SCHEMA, PARAMETERS_SCHEMA, STRINGS_SCHEMA } from './schemas.generated.js';

export {
  cleanPresetOpacity, decimalsOf, evaluateCondition, fieldStates, FINDING_REASONS, migrateSettings, resolveSettings, validateValues,
} from './settings.js';
export {
  cleanPresetTiming, cleanStagedPresets, defaultPresetTiming, lengthsByPreset, presetTurns, stagedLengths, stagedParameter,
} from './preset-timing.js';
export { cleanPresetPairs, mixesByPreset, secondsByPreset, stagedMixes, stagedSeconds } from './preset-pairs.js';
export { canMove, cleanMovements } from './movements.js';
export { checkNames, NAMES_V0 } from './names.js';

export {
  ARCHIVE, CONTRACT_SEMVER, CONTRACT_VERSION, ENGINES, ERROR_KINDS, FORMATS, LIMITS, LOCALES, MEDIA_KINDS, MOVEMENTS, OFFER_BODY_TOKEN, PRESET_PAIRS, PRESET_TIMING,
  READS_EARLIER, SOLD, SOLD_SINCE, STAGED_MAX_PRESETS, TRACK_COMPONENT_MODES, TRACK_LAYOUTS_SINCE, WATERMARK_TITLE_LIMITS,
};
export { MANIFEST_SCHEMA, PARAMETERS_SCHEMA, STRINGS_SCHEMA, STRINGS_SCHEMA_ID };

/** The `$id` of the manifest schema. */
export const MANIFEST_SCHEMA_ID = 'urn:savepoint:elements:contract-0:manifest';

/** The `$id` of the settings declaration schema. */
export const PARAMETERS_SCHEMA_ID = 'urn:savepoint:elements:contract-0:parameters';

const checkSchema = createSchemaChecker([MANIFEST_SCHEMA, PARAMETERS_SCHEMA, STRINGS_SCHEMA]);
const OPTION_NAMES = ['bundled', 'signed', 'developerMode', 'hostEngines'];

/**
 * @typedef {object} ValidateOptions
 * @property {boolean} [bundled] the package ships inside the SavePoint client (the bundled root)
 * @property {boolean} [signed] the package came in an archive whose release record carries SavePoint's signature, which
 *   the host checked with a key it ships before opening the archive (contract 0.6). Only a bundled or signed package
 *   may use the fm.savepoint namespace.
 * @property {boolean} [developerMode] accept pre-release package versions
 * @property {string[]} [hostEngines] the engines the calling host ships, as name@major; when given, a package
 *   naming another engine is refused with the update message
 */

function readOptions(options) {
  if (options === undefined) return { bundled: false, signed: false, developerMode: false, hostEngines: undefined };
  if (options === null || typeof options !== 'object') throw new TypeError('Validator options must be an object.');
  const unknown = Object.keys(options).filter((key) => !OPTION_NAMES.includes(key));
  if (unknown.length) throw new TypeError(`Unknown validator option: ${unknown.join(', ')}`);
  if (options.hostEngines !== undefined && !Array.isArray(options.hostEngines)) throw new TypeError('hostEngines must be a list.');
  return {
    bundled: options.bundled === true,
    signed: options.signed === true,
    developerMode: options.developerMode === true,
    hostEngines: options.hostEngines ? [...options.hostEngines] : undefined,
  };
}

function manifestFailures(manifest, options) {
  const nonJson = findNonJson(manifest);
  if (nonJson) {
    return [failure('field-type', nonJson.path, `${where(nonJson.path, 'The manifest')} ${nonJson.reason}; a manifest holds JSON data only.`)];
  }
  const schemaFailures = checkSchema(MANIFEST_SCHEMA_ID, manifest, 'The manifest');
  if (schemaFailures.length) return schemaFailures;
  return [
    ...checkIdentity(manifest, options),
    ...checkElements(manifest, options),
    ...manifest.elements.flatMap((element, i) => (element.settings ? checkSettings(element.settings, `elements[${i}].settings`) : [])),
    ...checkSettingsAdditions(manifest),
    ...checkRights(manifest),
    ...checkNamedPaths(manifest),
  ];
}

/**
 * Validate a manifest object on its own: the schema, then every manifest rule. File content is not checked.
 * @param {unknown} manifest the parsed manifest.json
 * @param {ValidateOptions} [options]
 * @returns {{ok: boolean, failures: ReadonlyArray<{kind: string, path: string, message: string, file?: string}>}}
 */
export function validateManifest(manifest, options) {
  return result(manifestFailures(manifest, readOptions(options)));
}

/**
 * Validate a whole package: the manifest, then every file in the listing, the presets and the strings files.
 * @param {unknown} manifest the parsed manifest.json
 * @param {ReadonlyArray<{path: string, kind?: string, size?: number, links?: number, content?: string|Uint8Array}>} files
 *   every entry under the package folder, paths relative to it with forward slashes; content is required for files
 * @param {ValidateOptions} [options]
 * @returns {{ok: boolean, failures: ReadonlyArray<{kind: string, path: string, message: string, file?: string}>}}
 */
export function validatePackage(manifest, files, options) {
  const fromManifest = manifestFailures(manifest, readOptions(options));
  if (fromManifest.length) return result([...fromManifest, ...checkListingAlone(files)]);
  const checked = checkFiles(manifest, files);
  return result([...checked.failures, ...checkStrings(manifest, checked.strings, checkSchema, checked.stringLocales)]);
}

/**
 * Validate a package's strings files against its manifest.
 * @param {unknown} manifest the parsed manifest.json
 * @param {Record<string, unknown>} stringsByLocale each parsed strings/<locale>.json, keyed by locale code
 * @param {ValidateOptions} [options]
 * @returns {{ok: boolean, failures: ReadonlyArray<object>}}
 */
export function validateStrings(manifest, stringsByLocale, options) {
  const fromManifest = manifestFailures(manifest, readOptions(options));
  if (fromManifest.length) return result(fromManifest);
  return result(checkStrings(manifest, stringsByLocale ?? {}, checkSchema));
}

/**
 * Validate one element's settings declaration on its own (EL-003's validateDeclaration).
 * @param {unknown} settings the element's settings block
 * @returns {{ok: boolean, failures: ReadonlyArray<object>}}
 */
export function validateDeclaration(settings) {
  const nonJson = findNonJson(settings);
  if (nonJson) return result([failure('field-type', nonJson.path, `${where(nonJson.path, 'The settings block')} ${nonJson.reason}.`)]);
  const schemaFailures = checkSchema(PARAMETERS_SCHEMA_ID, settings, 'The settings block');
  if (schemaFailures.length) return result(schemaFailures);
  return result(checkSettings(settings, 'settings'));
}

/**
 * Validate one preset file in the butterchurn-eel format.
 * @param {string|Uint8Array|object} content the file's text or bytes, or a parsed object
 * @param {string} [name] the file's name, for messages
 * @returns {{ok: boolean, failures: ReadonlyArray<object>}}
 */
export function validatePresetFile(content, name = 'The preset') {
  return result(checkPreset(content, name));
}

/**
 * Every strings key a manifest needs in English, and every key a strings file may hold. The manifest must be valid.
 * @param {object} manifest
 * @returns {{required: string[], allowed: string[]}}
 */
export function stringKeys(manifest) {
  const { required, allowed } = expectedKeys(manifest);
  return { required: [...required].sort(), allowed: [...allowed].sort() };
}
