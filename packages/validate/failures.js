/**
 * @module failures
 * The validator's stable failure codes and the one shape every failure takes.
 *
 * A failure is `{ kind, path, message }`, plus `file` when it concerns a file in the package. `kind` is one value
 * from ERROR_KINDS and never changes meaning once published; callers branch on it and log it. `path` names the
 * manifest field (`elements[0].runtime.format`), or the key inside a strings file, and is empty for the whole
 * document. `message` is plain English for a person: it names the field and says what to change.
 *
 * Codes only grow: a later contract may add a kind, never rename or reuse one.
 */

/** Every failure kind, grouped by the rule family that reports it. */
export const ERROR_KINDS = Object.freeze([
  // Schema: the shape the JSON Schema files describe
  'field-missing',
  'field-unknown',
  'field-type',
  'field-value',
  'field-form',
  'field-length',
  'field-range',
  'field-count',
  'field-duplicate',
  'field-name',
  'field-not-allowed',
  // Identity and contract
  'sdk-range-invalid',
  'sdk-newer-contract',
  'sdk-older-contract',
  'version-prerelease',
  'namespace-reserved',
  'publisher-mismatch',
  'element-id-prefix',
  'element-id-duplicate',
  'engine-unknown',
  'engine-newer',
  'engine-retired',
  'engine-unavailable',
  'engines-mismatch',
  // Kind, runtime, surfaces and requirements
  'kind-reserved',
  'kind-format-mismatch',
  'runtime-tier-mismatch',
  'runtime-engine-mismatch',
  'renders-mismatch',
  'surface-not-allowed',
  'surfaces-empty',
  'installs-mismatch',
  'state-not-allowed',
  'input-not-allowed',
  'output-not-allowed',
  'requires-mismatch',
  'first-party-only',
  'watermark-incomplete',
  'settings-missing',
  // Rights and provenance
  'attribution-text-missing',
  'entitlement-fields',
  'fulfilment-source',
  'path-wrong-folder',
  'preset-licence-fields',
  'preset-not-redistributable',
  'preset-id-duplicate',
  'preset-file-duplicate',
  'text-markup',
  // Settings declaration
  'param-id-duplicate',
  'group-id-duplicate',
  'group-unknown',
  'group-missing',
  'group-empty',
  'group-switch-invalid',
  'param-default-invalid',
  'param-range-invalid',
  'param-replaced-by-unknown',
  'flag-reserved',
  'condition-shape',
  'condition-param-unknown',
  'condition-value-invalid',
  'condition-cycle',
  'condition-too-deep',
  'key-modifier-only',
  'key-altgr',
  'key-reserved',
  'key-duplicate',
  'effect-invalid',
  'migration-chain',
  'migration-id-unknown',
  'migration-step-invalid',
  'migration-value-invalid',
  'factory-preset-duplicate',
  'factory-preset-invalid',
  'settings-too-large',
  // Package files (EL-014 S10)
  'listing-invalid',
  'manifest-file-missing',
  'path-invalid',
  'path-case-collision',
  'file-not-regular',
  'file-not-listed',
  'file-missing',
  'file-type-refused',
  'file-extension-not-allowed',
  'file-content-missing',
  'file-content-mismatch',
  'file-size-mismatch',
  'file-too-large',
  'package-too-large',
  'package-too-many-files',
  'json-invalid',
  'image-too-large',
  'icon-size',
  'notice-applies-unmatched',
  // Preset files in the butterchurn-eel format
  'preset-javascript',
  'preset-format-invalid',
  'preset-too-large',
  // Strings files
  'strings-english-missing',
  'strings-locale-unknown',
  'strings-key-missing',
  'strings-key-unknown',
  'strings-markup',
  'strings-empty',
  // The .element archive and its release record (contract 0.6, packages/archive)
  'archive-invalid',
  'archive-too-large',
  'archive-encrypted',
  'archive-method',
  'archive-entry-not-file',
  'archive-entry-duplicate',
  'archive-entry-corrupt',
  'archive-checksums',
  'record-invalid',
  'record-signature',
  'record-mismatch',
]);

const KIND_SET = new Set(ERROR_KINDS);

/**
 * Build one failure. Throws on an unknown kind, which is a bug in the validator, never in the input.
 * @param {string} kind
 * @param {string} path
 * @param {string} message
 * @param {string} [file]
 * @returns {Readonly<{kind: string, path: string, message: string, file?: string}>}
 */
export function failure(kind, path, message, file) {
  if (!KIND_SET.has(kind)) throw new Error(`Unknown failure kind: ${kind}`);
  const result = { kind, path, message };
  if (file !== undefined) result.file = file;
  return Object.freeze(result);
}

const PLAIN_KEY = /^[A-Za-z_$][A-Za-z0-9_$-]*$/;

/**
 * Append a property name or an array index to a field path.
 * @param {string} base
 * @param {string|number} key
 * @returns {string}
 */
export function joinPath(base, key) {
  if (typeof key === 'number') return `${base}[${key}]`;
  if (!PLAIN_KEY.test(key)) return `${base}[${JSON.stringify(key)}]`;
  return base ? `${base}.${key}` : key;
}

/**
 * Append a dotted sub-path written in the validator's own code, such as "runtime.tier".
 * @param {string} base
 * @param {string} dotted
 * @returns {string}
 */
export function subPath(base, dotted) {
  return dotted.split('.').reduce(joinPath, base);
}

/**
 * The words a message uses for a path: the path itself, or a label for the whole document.
 * @param {string} path
 * @param {string} rootLabel
 * @returns {string}
 */
export function where(path, rootLabel) {
  return path || rootLabel;
}

/**
 * Wrap a list of failures as a result.
 * @param {ReadonlyArray<object>} failures
 * @returns {{ok: boolean, failures: ReadonlyArray<object>}}
 */
export function result(failures) {
  return Object.freeze({ ok: failures.length === 0, failures: Object.freeze([...failures]) });
}
