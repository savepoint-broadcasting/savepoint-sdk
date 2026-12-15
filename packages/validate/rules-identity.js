/**
 * @module rules-identity
 * Identity and contract rules (EL-001 M3 and M4; EL-012 decision 9): the `sdk` range against this contract, the
 * package version, the reserved first-party namespace, the publisher, element id prefixes and the engines list.
 */

import { CONTRACT_SEMVER, CONTRACT_VERSION, ENGINES, FIRST_PARTY_NAMESPACE, READS_EARLIER } from './contract.js';
import { failure, joinPath } from './failures.js';
import { compareVersions, parseRange, parseVersion, placeInRange } from './semver.js';

const UPDATE_MESSAGE = 'This element needs a newer SavePoint. Update SavePoint to install it.';

/**
 * Run the identity rules on a manifest that has passed the schema.
 * @param {object} manifest
 * @param {{bundled?: boolean, developerMode?: boolean, hostEngines?: string[]}} options
 * @returns {object[]} failures
 */
export function checkIdentity(manifest, options) {
  return [
    ...checkSdkRange(manifest.sdk),
    ...checkVersion(manifest.version, options),
    ...checkNamespace(manifest, options),
    ...checkElementIds(manifest),
    ...checkEngines(manifest, options),
  ];
}

function checkSdkRange(sdk) {
  const range = parseRange(sdk);
  if (!range) {
    return [failure('sdk-range-invalid', 'sdk', `sdk "${sdk}" is not a range this contract reads. Use ^${CONTRACT_SEMVER}, ~${CONTRACT_SEMVER} or an exact ${CONTRACT_SEMVER}.`)];
  }
  const out = [];
  const place = placeInRange(parseVersion(CONTRACT_SEMVER), range);
  if (place === 'below') out.push(failure('sdk-newer-contract', 'sdk', `sdk "${sdk}" asks for a contract newer than ${CONTRACT_VERSION}. ${UPDATE_MESSAGE}`));
  // A range for an earlier contract this one still reads loads unchanged (READS_EARLIER).
  const readable = READS_EARLIER.some((version) => placeInRange(parseVersion(version), range) === 'inside');
  if (place === 'above' && !readable) {
    out.push(failure('sdk-older-contract', 'sdk',
      `sdk "${sdk}" was written for an older contract than ${CONTRACT_VERSION}. Ask the publisher for an update built for contract ${CONTRACT_VERSION}.`));
  }
  return out;
}

/**
 * Whether a manifest's `sdk` range reaches the contract `since`, so the package may use what that contract added. An
 * unreadable range answers true, since checkSdkRange already refuses it.
 * @param {string} sdk
 * @param {string} since a contract as a semver version, such as OFFER_SINCE
 * @returns {boolean}
 */
export function sdkReaches(sdk, since) {
  const range = parseRange(sdk);
  return !range || compareVersions(range.upper, parseVersion(since)) > 0;
}

function checkVersion(version, { developerMode }) {
  const parsed = parseVersion(version);
  if (parsed?.prerelease && !developerMode) {
    return [failure('version-prerelease', 'version',
      `version "${version}" is a pre-release, which loads in developer mode only. Use a release version such as ${parsed.major}.${parsed.minor}.${parsed.patch}.`)];
  }
  return [];
}

function checkNamespace(manifest, { bundled, signed }) {
  const out = [];
  const segments = manifest.id.split('.');
  const namespace = segments.slice(0, 2).join('.');
  if (manifest.publisher !== namespace) {
    out.push(failure('publisher-mismatch', 'publisher',
      `publisher "${manifest.publisher}" must be the first two segments of the package id, "${namespace}".`));
  }
  if (namespace === FIRST_PARTY_NAMESPACE && !bundled && !signed) {
    out.push(failure('namespace-reserved', 'id',
      `The package id "${manifest.id}" uses ${FIRST_PARTY_NAMESPACE}, which is reserved for packages SavePoint ships or signs. Use your own publisher namespace.`));
  }
  return out;
}

function checkElementIds(manifest) {
  const out = [];
  const seen = new Set();
  manifest.elements.forEach((element, i) => {
    const path = joinPath(joinPath('elements', i), 'id');
    const prefix = `${manifest.id}.`;
    const local = element.id.startsWith(prefix) ? element.id.slice(prefix.length) : '';
    if (!local || local.includes('.')) {
      out.push(failure('element-id-prefix', path,
        `${path} "${element.id}" must be the package id "${manifest.id}", a dot, and one more segment, for example ${manifest.id}.main.`));
    }
    if (seen.has(element.id)) out.push(failure('element-id-duplicate', path, `${path} repeats the element id "${element.id}". Give each element its own id.`));
    seen.add(element.id);
  });
  return out;
}

function checkEngines(manifest, { hostEngines }) {
  const out = [];
  const declared = new Set(manifest.engines);
  const used = new Set(manifest.elements.map((element) => element.runtime.engine).filter(Boolean));
  manifest.engines.forEach((engine, i) => {
    const problem = engineProblem(engine, hostEngines);
    if (problem) out.push(failure(problem.kind, joinPath('engines', i), problem.message));
  });
  const missing = [...used].filter((engine) => !declared.has(engine));
  const extra = [...declared].filter((engine) => !used.has(engine));
  if (missing.length || extra.length) {
    const parts = [];
    if (missing.length) parts.push(`add ${missing.join(', ')}`);
    if (extra.length) parts.push(`remove ${extra.join(', ')}`);
    out.push(failure('engines-mismatch', 'engines',
      `engines must list exactly the engines the elements name: ${parts.join(' and ')}.`));
  }
  return out;
}

function engineProblem(engine, hostEngines) {
  const [name, majorText] = engine.split('@');
  const major = Number(majorText);
  const known = ENGINES[name];
  if (known === undefined) {
    return { kind: 'engine-unknown', message: `The engine "${engine}" is not part of contract ${CONTRACT_VERSION}. Engines in ${CONTRACT_VERSION}: ${engineList()}.` };
  }
  if (major > known) return { kind: 'engine-newer', message: `The engine "${engine}" is newer than this SavePoint ships. ${UPDATE_MESSAGE}` };
  if (major < known) {
    return { kind: 'engine-retired', message: `The engine "${engine}" has been retired; contract ${CONTRACT_VERSION} runs ${name}@${known}. Ask the publisher for an update.` };
  }
  if (Array.isArray(hostEngines) && !hostEngines.includes(engine)) {
    return { kind: 'engine-unavailable', message: `This SavePoint does not ship the engine "${engine}". ${UPDATE_MESSAGE}` };
  }
  return null;
}

function engineList() {
  return Object.entries(ENGINES).map(([name, major]) => `${name}@${major}`).join(', ');
}
