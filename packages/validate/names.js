/**
 * @module names
 * The review-time names check (checklist v0 line C4). It is not part of validatePackage, so a host never refuses a
 * package on it: the store's intake and a reviewer's tool run it, and a person reads what it finds.
 *
 * - `blocked`: a reserved name in a package outside the reserved publisher. The reviewer rejects or asks for changes.
 * - `flagged`: a name a person must look at in context.
 *
 * Text is compared after NFKC normalisation (so full-width and other compatibility forms match), with format
 * characters such as zero-width spaces removed, without regard to case, and on whole words: a name inside a longer
 * word does not match, and the spaces inside a name match any run of white space. Lookalike letters from other
 * scripts wait for a later list version.
 *
 * Fields read: the manifest's publisher, each notice's component and holder, each preset's title, authors and
 * attribution, and every text value in the strings files. Pure, like the validator: it reads no file and logs nothing.
 */

import { parseJsonText } from './json-text.js';
import { NAMES_V0 } from './names-v0.js';

const FORMAT_CHARACTERS = /[\p{Cf}͏ᅟᅠㅤﾠ︀-️]/gu;
const STRINGS_FILE = /^strings\/[A-Za-z-]+\.json$/;
const SNIPPET = 120;

/** @param {string} text */
function normalise(text) {
  return text.normalize('NFKC').replace(FORMAT_CHARACTERS, '').toLowerCase();
}

/** @param {string} name */
function matcher(name) {
  const body = normalise(name).split(/\s+/).map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('\\s+');
  return new RegExp(`(?<![\\p{L}\\p{N}])${body}(?![\\p{L}\\p{N}])`, 'u');
}

/** @param {string|Uint8Array|undefined} content */
function textOf(content) {
  if (typeof content === 'string') return content;
  if (content instanceof Uint8Array) return new TextDecoder('utf-8', { fatal: false }).decode(content);
  return null;
}

/** Every text value in a parsed strings file, with its key path. */
function leaves(value, at, out) {
  if (typeof value === 'string') out.push({ at, text: value });
  else if (Array.isArray(value)) value.forEach((item, i) => leaves(item, `${at}[${i}]`, out));
  else if (value && typeof value === 'object') for (const [key, item] of Object.entries(value)) leaves(item, at ? `${at}.${key}` : key, out);
  return out;
}

/** The fields the check reads, each as { where, text }. */
function fieldsOf(manifest, files) {
  const out = [];
  const add = (where, text) => { if (typeof text === 'string' && text) out.push({ where, text }); };
  add('publisher', manifest?.publisher);
  (manifest?.rights?.notices ?? []).forEach((notice, i) => {
    add(`rights.notices[${i}].component`, notice?.component);
    add(`rights.notices[${i}].holder`, notice?.holder);
  });
  (manifest?.elements ?? []).forEach((element, e) => (element?.presets ?? []).forEach((preset, p) => {
    const at = `elements[${e}].presets[${p}]`;
    add(`${at}.title`, preset?.title);
    add(`${at}.attribution`, preset?.attribution);
    (preset?.authors ?? []).forEach((author, a) => add(`${at}.authors[${a}]`, author));
  }));
  for (const file of files ?? []) {
    if (!STRINGS_FILE.test(file?.path ?? '')) continue;
    const text = textOf(file.content);
    const parsed = text === null ? null : parseJsonText(text);
    if (!parsed || parsed.problem) continue; // the validator reports a strings file it cannot read
    for (const leaf of leaves(parsed.value, '', [])) add(`${file.path}#${leaf.at}`, leaf.text);
  }
  return out;
}

/**
 * Check a package's text for blocked and flagged names.
 * @param {object} manifest the package's manifest
 * @param {Array<{path: string, content?: string|Uint8Array}>} [files] the package's files; only strings files are read
 * @param {typeof NAMES_V0} [list] the names list (NAMES_V0 unless given)
 * @returns {{list: number, blocked: object[], flagged: object[]}}
 */
export function checkNames(manifest, files = [], list = NAMES_V0) {
  const namespace = typeof manifest?.id === 'string' ? manifest.id.split('.').slice(0, 2).join('.') : '';
  const ownsReserved = namespace === list.reserved.publisher;
  const groups = [
    ...(ownsReserved ? [] : [{ kind: 'blocked', group: 'reserved', why: list.reserved.why, names: list.reserved.names }]),
    ...list.flagged.map((group) => ({ kind: 'flagged', ...group })),
  ].map((group) => ({ ...group, tests: group.names.map((name) => ({ name, test: matcher(name) })) }));
  const found = { list: list.version, blocked: [], flagged: [] };
  for (const field of fieldsOf(manifest, files)) {
    const text = normalise(field.text);
    for (const group of groups) {
      for (const { name, test } of group.tests) {
        if (!test.test(text)) continue;
        found[group.kind].push({
          name, group: group.group, where: field.where, text: field.text.slice(0, SNIPPET), why: group.why,
        });
      }
    }
  }
  return found;
}

export { NAMES_V0 };
