/**
 * @module rules-runtime
 * Per-element rules (EL-001 M5 to M8 and M10): kind against format, tier and engine, surfaces and libraries, the
 * state class, inputs and outputs on track-components, compute requirements, the watermark block and first-party
 * fields. The manifest has passed the schema before these run.
 */

import { CONTRACT_VERSION, FIRST_PARTY_NAMESPACE, FORMATS, LIBRARY_KINDS, RESERVED_KINDS, WATERMARK_TITLE_SINCE } from './contract.js';
import { sdkReaches } from './rules-identity.js';

const ELEMENT_TITLE = 'element-title';
import { failure, joinPath, subPath } from './failures.js';

const PLACEABLE_ONLY = ['state', 'inputs', 'outputs', 'watermark', 'layout', 'settings', 'renders'];
const PRESET_PACK_ONLY = ['presetFormat', 'provenance', 'presets'];

/**
 * Run the element rules on every element of a schema-valid manifest.
 * @param {object} manifest
 * @returns {object[]} failures
 */
export function checkElements(manifest) {
  return manifest.elements.flatMap((element, i) => checkElement(manifest, element, joinPath('elements', i)));
}

function checkElement(manifest, element, base) {
  if (RESERVED_KINDS.includes(element.kind)) {
    return [failure('kind-reserved', joinPath(base, 'kind'),
      `${base}.kind "${element.kind}" is reserved for a later contract and refused by contract ${CONTRACT_VERSION}.`)];
  }
  const format = FORMATS[element.runtime.format];
  if (!format.kinds.includes(element.kind)) {
    return [failure('kind-format-mismatch', joinPath(base, 'kind'),
      `${base}.kind "${element.kind}" cannot use the format "${element.runtime.format}"; that format is for ${format.kinds.join(' and ')} elements.`)];
  }
  return [
    ...checkRuntime(element, format, base),
    ...checkSurfaces(element, format, base),
    ...checkTrackComponents(element, base),
    ...checkRequires(element, format, base),
    ...checkWatermark(element, base, manifest),
    ...checkFirstParty(manifest, element, base),
  ];
}

function checkRuntime(element, format, base) {
  const out = [];
  const runtime = element.runtime;
  if (runtime.tier !== format.tier) {
    out.push(failure('runtime-tier-mismatch', subPath(base, 'runtime.tier'),
      `${base}.runtime.tier must be ${format.tier} for the format "${runtime.format}".`));
  }
  const isPack = element.kind === 'preset-pack';
  if (isPack && runtime.engine !== undefined) {
    out.push(failure('runtime-engine-mismatch', subPath(base, 'runtime.engine'),
      `${base}.runtime.engine must be left out: a preset pack names no engine, and the element whose renders lists its format plays it.`));
  }
  if (!isPack && runtime.engine !== format.engine) {
    out.push(failure('runtime-engine-mismatch', subPath(base, 'runtime.engine'),
      `${base}.runtime.engine must be "${format.engine}" for the format "${runtime.format}".`));
  }
  for (const field of isPack ? ['renders'] : PRESET_PACK_ONLY) {
    if (element[field] !== undefined) out.push(notAllowed(base, field, isPack ? 'a preset pack' : `a ${element.kind} element`));
  }
  if (isPack) {
    for (const field of PRESET_PACK_ONLY) {
      if (element[field] === undefined) out.push(failure('field-missing', joinPath(base, field), `${base} needs the field "${field}".`));
    }
  } else if (!element.renders?.includes(runtime.format)) {
    out.push(failure('renders-mismatch', joinPath(base, 'renders'),
      `${base}.renders must list "${runtime.format}", the format this element plays.`));
  }
  return out;
}

function checkSurfaces(element, format, base) {
  const out = [];
  const library = LIBRARY_KINDS[element.kind];
  const placeable = element.surfaces.length > 0;
  if (library && placeable) {
    out.push(failure('surface-not-allowed', joinPath(base, 'surfaces'),
      `${base}.surfaces must be empty: a ${element.kind} element installs into the ${library} rather than being placed as a layer.`));
  }
  if (!library && !placeable) {
    out.push(failure('surfaces-empty', joinPath(base, 'surfaces'),
      `${base}.surfaces is empty. A ${element.kind} element is placed as a layer, so declare studio-source or track-components.`));
  }
  if (library && element.installs !== library) {
    out.push(failure('installs-mismatch', joinPath(base, 'installs'), `${base}.installs must be "${library}" for a ${element.kind} element.`));
  }
  if (!library && element.installs !== undefined) out.push(notAllowed(base, 'installs', 'an element placed as a layer'));
  if (!format.trackComponents && element.surfaces.includes('track-components')) {
    out.push(failure('surface-not-allowed', joinPath(base, 'surfaces'),
      `${base}.surfaces cannot include track-components for the format "${element.runtime.format}"; it runs in the studio only.`));
  }
  if (library) {
    for (const field of PLACEABLE_ONLY) {
      if (element[field] !== undefined && field !== 'renders') out.push(notAllowed(base, field, 'an element that installs into a library'));
    }
    return out;
  }
  if (!placeable) return out;
  if (element.settings === undefined) out.push(failure('settings-missing', joinPath(base, 'settings'), `${base} is placed as a layer, so it needs a settings block.`));
  if (element.watermark === undefined) {
    out.push(failure('field-missing', joinPath(base, 'watermark'), `${base} needs the field "watermark"; use { "applies": false } when none is drawn.`));
  }
  return out;
}

function checkTrackComponents(element, base) {
  if (!element.surfaces.includes('track-components')) return [];
  const out = [];
  if (element.state === 'sequential') {
    out.push(failure('state-not-allowed', joinPath(base, 'state'),
      `${base}.state "sequential" is refused on track-components, where frames are drawn in chunks on several threads. Use none or smoothing.`));
  }
  if (element.inputs?.audio?.includes('waveform')) {
    out.push(failure('input-not-allowed', subPath(base, 'inputs.audio'),
      `${base}.inputs.audio cannot include waveform on track-components; the server has no time-domain audio. Use levels or spectrum.`));
  }
  if (element.outputs?.includes('audio')) {
    out.push(failure('output-not-allowed', joinPath(base, 'outputs'), `${base}.outputs "audio" is accepted on studio-source only.`));
  }
  return out;
}

function checkRequires(element, format, base) {
  const out = [];
  const requires = element.requires;
  if (requires.graphics !== format.graphics) {
    out.push(failure('requires-mismatch', subPath(base, 'requires.graphics'),
      `${base}.requires.graphics must be "${format.graphics}" for the format "${element.runtime.format}".`));
  }
  if (element.runtime.tier < 2 && requires.nativeApi !== undefined) out.push(notAllowed(`${base}.requires`, 'nativeApi', 'a tier 0 or tier 1 element'));
  if (element.runtime.tier < 2 && (requires.platforms.length !== 1 || requires.platforms[0] !== 'any')) {
    out.push(failure('requires-mismatch', subPath(base, 'requires.platforms'),
      `${base}.requires.platforms must be ["any"]: tier 0 and tier 1 packages run on every platform.`));
  }
  return out;
}

function checkWatermark(element, base, manifest) {
  const watermark = element.watermark;
  if (!watermark) return [];
  const path = joinPath(base, 'watermark');
  if (!watermark.applies) {
    return ['removedBy', 'mark', 'placement', 'title']
      .filter((field) => watermark[field] !== undefined)
      .map((field) => notAllowed(path, field, 'a watermark that does not apply'));
  }
  const out = [];
  if (watermark.removedBy === undefined) {
    out.push(failure('watermark-incomplete', joinPath(path, 'removedBy'), `${path} applies, so it needs removedBy, for example "watermark_off".`));
  }
  if (watermark.removedBy === 'vendor-binary' && element.runtime.tier < 2) {
    out.push(failure('watermark-incomplete', joinPath(path, 'removedBy'),
      `${path}.removedBy "vendor-binary" is for tier 2 elements; use "watermark_off".`));
  }
  if (watermark.mark === undefined && element.runtime.tier < 2) {
    out.push(failure('watermark-incomplete', joinPath(path, 'mark'),
      `${path} applies, so it needs a mark: a PNG under elements/<local>/, "host-standard" or, for a first-party element, "element-title".`));
  }
  if (watermark.mark === ELEMENT_TITLE && watermark.placement !== undefined) {
    out.push(notAllowed(path, 'placement', 'a watermark the element draws as a centred title'));
  }
  out.push(...checkWatermarkTitle(watermark, path, manifest));
  return out;
}

/** watermark.title (contract 0.6): only on an element-title mark, in a package whose sdk range reaches 0.6, as plain text. */
function checkWatermarkTitle(watermark, path, manifest) {
  const title = watermark.title;
  if (title === undefined) return [];
  if (watermark.mark !== ELEMENT_TITLE) return [notAllowed(path, 'title', `a watermark whose mark is not "${ELEMENT_TITLE}"`)];
  const at = joinPath(path, 'title');
  if (!sdkReaches(manifest.sdk, WATERMARK_TITLE_SINCE)) {
    return [failure('field-not-allowed', at, `${at} needs a package that declares contract 0.6 or later. Raise sdk, or remove the title.`)];
  }
  const text = title.text;
  if (text.trim() !== text || /[\u0000-\u001f\u007f<>]/.test(text)) {
    return [failure('field-form', joinPath(at, 'text'),
      `${at}.text is drawn as plain text on one line: remove the leading or trailing spaces, control characters and angle brackets.`)];
  }
  return [];
}

function checkFirstParty(manifest, element, base) {
  if (manifest.publisher === FIRST_PARTY_NAMESPACE) return [];
  const out = [];
  if (element.system !== undefined) {
    out.push(failure('first-party-only', joinPath(base, 'system'), `${base}.system is for elements shipped inside SavePoint only. Remove it.`));
  }
  if (element.inputs?.media !== undefined) {
    out.push(failure('first-party-only', subPath(base, 'inputs.media'), `${base}.inputs.media is for elements shipped inside SavePoint only. Remove it.`));
  }
  if (element.watermark?.mark === ELEMENT_TITLE) {
    out.push(failure('first-party-only', subPath(base, 'watermark.mark'),
      `${base}.watermark.mark "${ELEMENT_TITLE}" is for elements shipped inside SavePoint only. Use a PNG mark or "host-standard".`));
  }
  return out;
}

function notAllowed(base, field, context) {
  return failure('field-not-allowed', joinPath(base, field), `${base}.${field} does not apply to ${context}. Remove it.`);
}
