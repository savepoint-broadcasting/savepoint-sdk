/**
 * @module rules-additions
 * Settings features a later contract added, checked against the whole manifest, since a settings declaration on its
 * own knows neither the package's `sdk` range nor its publisher. Contract 0.7 added an asset drawn from the station's
 * media library (`source: "media"`, first-party elements only, with `mediaKind` conditions on it), an asset drawn from
 * the host's font library (`source: "fonts"`), the `stepper` hint on an asset, hyphens in enum values and numbers that
 * may be left blank (`nullable` on int and float), and with SDK 0.14.0 a group's `switch` and `lead`, and what `automatable`
 * is for.
 */

import { FIRST_PARTY_NAMESPACE, TRACK_LAYOUTS_SINCE } from './contract.js';
import { failure, joinPath } from './failures.js';
import { sdkReaches } from './rules-identity.js';

const NUMERIC = ['int', 'float'];

/**
 * Check every element's parameters for the settings features contract 0.7 added.
 * @param {object} manifest a schema-valid manifest
 * @returns {object[]} failures
 */
export function checkSettingsAdditions(manifest) {
  const firstParty = manifest.publisher === FIRST_PARTY_NAMESPACE;
  const reaches = sdkReaches(manifest.sdk, TRACK_LAYOUTS_SINCE);
  const groups = reaches ? [] : manifest.elements.flatMap((element, i) => (element.settings?.groups ?? []).flatMap((group, j) => {
    const path = joinPath(joinPath(joinPath(joinPath('elements', i), 'settings'), 'groups'), j);
    return ['switch', 'lead'].filter((field) => group[field] !== undefined).map((field) => needsSeven(joinPath(path, field), `a group's ${field}`));
  }));
  return groups.concat(manifest.elements.flatMap((element, i) => (element.settings?.parameters ?? []).flatMap((param, j) => {
    const path = joinPath(joinPath(joinPath(joinPath('elements', i), 'settings'), 'parameters'), j);
    const out = [];
    if (param.type === 'asset' && param.source === 'media') {
      if (!firstParty) {
        out.push(failure('first-party-only', joinPath(path, 'source'),
          `${path}.source "media" reads the station's media library, which is for elements shipped inside SavePoint only.`));
      }
      if (!reaches) out.push(needsSeven(joinPath(path, 'source'), 'source "media"'));
    }
    if (!reaches && param.type === 'asset' && param.source === 'fonts') out.push(needsSeven(joinPath(path, 'source'), 'source "fonts"'));
    if (!reaches && param.type === 'asset' && param.hint === 'stepper') out.push(needsSeven(joinPath(path, 'hint'), 'hint "stepper" on an asset'));
    if (!reaches && param.type === 'enum' && (param.values ?? []).some((value) => String(value).includes('-'))) {
      out.push(needsSeven(joinPath(path, 'values'), 'an enum value with a hyphen'));
    }
    if (NUMERIC.includes(param.type) && param.nullable !== undefined && !reaches) {
      out.push(needsSeven(joinPath(path, 'nullable'), 'nullable'));
    }
    if (reaches && param.type !== 'float' && param.flags?.includes('automatable')) {
      out.push(failure('field-value', joinPath(path, 'flags'),
        `${path}.flags "automatable" is for a float parameter, since it moves through every value on its way. Remove it.`));
    }
    return out;
  })));
}

function needsSeven(at, what) {
  return failure('field-not-allowed', at, `${at} (${what}) needs a package that declares contract 0.7 or later. Raise sdk.`);
}
