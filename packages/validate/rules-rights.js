/**
 * @module rules-rights
 * Rights and provenance rules (EL-001 M10 and M12): attribution text, the entitlement source and its fields, how the
 * package is sold against its watermarks, the vendor fulfilment block, each preset's licence record, and the plain-text
 * rule for texts a host shows.
 */

import { FIRST_PARTY_NAMESPACE, SOLD_SINCE } from './contract.js';
import { sdkReaches } from './rules-identity.js';
import { failure, joinPath, subPath } from './failures.js';
import { caseKey } from './paths.js';
import { plainTextProblem } from './text.js';

/**
 * Run the rights rules on a schema-valid manifest.
 * @param {object} manifest
 * @returns {object[]} failures
 */
export function checkRights(manifest) {
  const rights = manifest.rights;
  const out = [];
  if (rights.terms.attribution.required && rights.terms.attribution.text === undefined) {
    out.push(failure('attribution-text-missing', 'rights.terms.attribution.text',
      'rights.terms.attribution requires attribution, so add the exact text to show as attribution.text.'));
  }
  out.push(...checkEntitlement(rights.entitlement));
  out.push(...checkSold(manifest));
  if (rights.vendorFulfilment && rights.entitlement.source !== 'savepoint') {
    out.push(failure('fulfilment-source', 'rights.vendorFulfilment',
      'rights.vendorFulfilment is accepted only with the entitlement source "savepoint", where the store makes the sale.'));
  }
  out.push(...plainTexts(manifest).flatMap(([path, text]) => {
    const problem = plainTextProblem(text);
    return problem ? [failure('text-markup', path, `${path} ${problem}.`)] : [];
  }));
  manifest.elements.forEach((element, i) => {
    if (element.presets) out.push(...checkPresetRecords(element.presets, subPath(joinPath('elements', i), 'presets')));
  });
  return out;
}

function checkEntitlement(entitlement) {
  const path = 'rights.entitlement';
  const wants = { savepoint: [], 'vendor-signed': ['keyId'], external: ['display'] }[entitlement.source];
  const out = [];
  for (const field of ['keyId', 'display']) {
    const present = entitlement[field] !== undefined;
    if (wants.includes(field) && !present) {
      out.push(failure('entitlement-fields', joinPath(path, field), `${path} with source "${entitlement.source}" needs ${field}.`));
    }
    if (!wants.includes(field) && present) {
      out.push(failure('entitlement-fields', joinPath(path, field), `${path}.${field} does not apply to the source "${entitlement.source}". Remove it.`));
    }
  }
  return out;
}

/**
 * rights.entitlement.sold (contract 0.7) must agree with the watermarks: a free version is a watermark the store lifts,
 * and a package that is free, premium only, or comes with the Broadcast Pass draws none, since a purchase would have nothing
 * to lift or no free version to mark. Only SavePoint can give a package with its own pass.
 */
function checkSold(manifest) {
  const sold = manifest.rights.entitlement.sold;
  if (sold === undefined) return [];
  const path = 'rights.entitlement.sold';
  if (!sdkReaches(manifest.sdk, SOLD_SINCE)) {
    return [failure('field-not-allowed', path, `${path} needs a package that declares contract 0.7 or later. Raise sdk, or remove the field.`)];
  }
  if (sold === 'broadcast-pass' && manifest.publisher !== FIRST_PARTY_NAMESPACE) {
    return [failure('first-party-only', path, `${path} "broadcast-pass" is for SavePoint's own packages, since it comes with SavePoint's Broadcast Pass.`)];
  }
  const applies = manifest.elements.flatMap((element, i) => (element.watermark?.applies === true ? [{ i, removedBy: element.watermark.removedBy }] : []));
  if (sold === 'free-version') {
    return applies.some((mark) => mark.removedBy === 'watermark_off') ? [] : [failure('entitlement-fields', path,
      `${path} is "free-version", so one of the elements needs a watermark that applies with removedBy "watermark_off".`)];
  }
  return applies.map(({ i }) => failure('entitlement-fields', path,
    `${path} is "${sold}", so elements[${i}].watermark must be { "applies": false }. A package free with a watermark is "free-version".`));
}

function checkPresetRecords(presets, base) {
  const out = [];
  const ids = new Set();
  const files = new Set();
  presets.forEach((preset, i) => {
    const path = joinPath(base, i);
    if (ids.has(preset.id)) out.push(failure('preset-id-duplicate', joinPath(path, 'id'), `${path}.id repeats "${preset.id}". Preset ids must be unique in a pack.`));
    ids.add(preset.id);
    if (files.has(caseKey(preset.file))) out.push(failure('preset-file-duplicate', joinPath(path, 'file'), `${path}.file repeats "${preset.file}". Each preset needs its own file.`));
    files.add(caseKey(preset.file));
    if (!preset.redistributable) {
      out.push(failure('preset-not-redistributable', joinPath(path, 'redistributable'),
        `${path} is marked as not redistributable, so it cannot ship in a pack. Remove the preset from the pack.`));
    }
    out.push(...licenceFields(preset, path));
  });
  return out;
}

function licenceFields(preset, path) {
  const out = [];
  const needs = { licensed: 'licence', 'partner-granted': 'grantRef' }[preset.licenceStatus];
  for (const field of ['licence', 'grantRef']) {
    const present = preset[field] !== undefined;
    if (field === needs && !present) {
      out.push(failure('preset-licence-fields', joinPath(path, field), `${path} has licenceStatus "${preset.licenceStatus}", so it needs ${field}.`));
    }
    if (field !== needs && present) {
      out.push(failure('preset-licence-fields', joinPath(path, field),
        `${path}.${field} does not apply to licenceStatus "${preset.licenceStatus}". Remove it, or correct the status.`));
    }
  }
  return out;
}

function plainTexts(manifest) {
  const texts = [];
  const add = (path, text) => {
    if (typeof text === 'string') texts.push([path, text]);
  };
  add('rights.terms.attribution.text', manifest.rights.terms.attribution.text);
  manifest.rights.notices.forEach((notice, i) => {
    add(subPath(joinPath('rights.notices', i), 'component'), notice.component);
    add(subPath(joinPath('rights.notices', i), 'holder'), notice.holder);
  });
  manifest.elements.forEach((element, e) => {
    const base = joinPath('elements', e);
    add(subPath(base, 'provenance.takedownContact'), element.provenance?.takedownContact);
    (element.presets ?? []).forEach((preset, i) => {
      const path = joinPath(subPath(base, 'presets'), i);
      add(joinPath(path, 'title'), preset.title);
      add(joinPath(path, 'attribution'), preset.attribution);
      add(joinPath(path, 'takedownContact'), preset.takedownContact);
      preset.authors.forEach((author, a) => add(joinPath(joinPath(path, 'authors'), a), author));
    });
  });
  return texts;
}
