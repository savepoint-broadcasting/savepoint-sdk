/**
 * @module rules-files
 * Package file rules (EL-001 M2; EL-014 S10, v0 for bundled packages). Every file must be one the manifest names,
 * or `manifest.json`, or a strings file; anything else is refused. Each named file must be present, sit in its
 * folder, carry an extension its role allows, and hold content of the type its extension says. Code, markup,
 * executables and nested archives are refused wherever they appear.
 */

import { BUILT_IN_MARKS, DOUBLE_PRESETS_SINCE, EXTENDED_PRESETS_SINCE, FORMATS, LIMITS, LOCALES, REFUSED_EXTENSIONS, ROLE_EXTENSIONS, ROLE_FOLDERS } from './contract.js';
import { failure, joinPath, subPath } from './failures.js';
import { readImageInfo } from './image-info.js';
import { parseJsonText } from './json-text.js';
import { caseKey, extensionOf, globToRegExp, pathProblem } from './paths.js';
import { sdkReaches } from './rules-identity.js';
import { checkPreset } from './rules-presets.js';
import { canonical, isPlainObject } from './schema-check.js';

const IMAGE_TYPES = { '.png': 'png', '.jpg': 'jpeg', '.jpeg': 'jpeg' };
const TEXT_EXTENSIONS = ['.json', '.md', '.txt'];
const STRINGS_FILE = /^strings\/([^/]+)\.json$/;
const ENTRY_KINDS = ['file', 'directory', 'symlink', 'other'];

/**
 * Every file path the manifest names, with its role, the field that names it and the folder it must sit in.
 * @param {object} manifest a schema-valid manifest
 * @returns {{path: string, role: string, field: string, folder: string}[]}
 */
export function namedFiles(manifest) {
  const named = [];
  const add = (path, role, field, folder = ROLE_FOLDERS[role] ?? '') => {
    if (typeof path === 'string') named.push({ path, role, field, folder });
  };
  add(manifest.icon, 'icon', 'icon');
  manifest.rights.notices.forEach((notice, i) => add(notice.file, 'notice', subPath(joinPath('rights.notices', i), 'file')));
  for (const [locale, file] of Object.entries(manifest.rights.terms.files)) add(file, 'terms', joinPath('rights.terms.files', locale));
  manifest.elements.forEach((element, e) => {
    const base = joinPath('elements', e);
    const own = `elements/${element.id.slice(element.id.lastIndexOf('.') + 1)}/`;
    add(element.runtime.main, 'main', subPath(base, 'runtime.main'), own);
    if (!BUILT_IN_MARKS.includes(element.watermark?.mark)) add(element.watermark?.mark, 'mark', subPath(base, 'watermark.mark'), own);
    add(element.provenance?.packaging?.file, 'notice', subPath(base, 'provenance.packaging.file'));
    (element.provenance?.textures ?? []).forEach((file, i) => add(file, 'texture', joinPath(subPath(base, 'provenance.textures'), i)));
    (element.provenance?.sprites ?? []).forEach((file, i) => add(file, 'sprite', joinPath(subPath(base, 'provenance.sprites'), i)));
    (element.presets ?? []).forEach((preset, i) => {
      const path = joinPath(subPath(base, 'presets'), i);
      add(preset.file, 'preset', joinPath(path, 'file'));
      add(preset.thumbnail, 'thumbnail', joinPath(path, 'thumbnail'));
    });
  });
  return named;
}

/**
 * Path, folder and extension rules for every path the manifest names, reported at the naming field.
 * @param {object} manifest a schema-valid manifest
 * @returns {object[]} failures
 */
export function checkNamedPaths(manifest) {
  const out = [];
  for (const { path, role, field, folder } of namedFiles(manifest)) {
    const problem = pathProblem(path);
    if (problem) {
      out.push(failure('path-invalid', field, `${field} "${path}" ${problem}.`));
      continue;
    }
    const inFolder = folder === '' ? !path.includes('/') : path.startsWith(folder) && path.length > folder.length;
    if (!inFolder) {
      const want = folder === '' ? 'at the package root' : `under ${folder}`;
      out.push(failure('path-wrong-folder', field, `${field} "${path}" must sit ${want}.`));
    }
    const extension = extensionOf(path);
    if (REFUSED_EXTENSIONS.includes(extension)) {
      out.push(failure('file-type-refused', field, `${field} "${path}" is a ${extension} file, a type packages may not carry.`));
    } else if (!ROLE_EXTENSIONS[role].includes(extension)) {
      out.push(failure('file-extension-not-allowed', field, `${field} "${path}" must end in ${ROLE_EXTENSIONS[role].join(' or ')}.`));
    }
  }
  return out;
}

/**
 * Check a package's file listing against its manifest.
 * @param {object} manifest a manifest that has passed every manifest rule
 * @param {unknown} files the listing: [{ path, kind?, size?, links?, content }]
 * @returns {{failures: object[], strings: Record<string, unknown>, stringLocales: string[]}} strings holds each parsed
 *   strings file by locale; stringLocales lists every locale with a strings file, parsed or not
 */
export function checkFiles(manifest, files) {
  const listingProblem = checkListingShape(files);
  if (listingProblem) return { failures: [listingProblem], strings: {}, stringLocales: [] };
  const out = [];
  const entries = files.filter((entry) => (entry.kind ?? 'file') === 'file');
  if (entries.length > LIMITS.maxFiles) {
    out.push(failure('package-too-many-files', '', `The package holds ${entries.length} files; the limit is ${LIMITS.maxFiles}.`));
  }
  out.push(...checkEntries(files));
  const roles = rolesByPath(manifest);
  const strings = {};
  let total = 0;
  for (const entry of entries) {
    if (pathProblem(entry.path)) continue;
    const bytes = toBytes(entry.content);
    total += bytes?.length ?? entry.size ?? 0;
    out.push(...checkOneFile(manifest, entry, bytes, roles.get(entry.path), strings));
  }
  if (total > LIMITS.maxPackageBytes) out.push(failure('package-too-large', '', `The package holds ${total} bytes; the limit is ${LIMITS.maxPackageBytes}.`));
  const listed = new Set(entries.map((entry) => entry.path));
  if (!listed.has('manifest.json')) out.push(failure('manifest-file-missing', '', 'The package needs manifest.json at its root.'));
  for (const { path, field } of namedFiles(manifest)) {
    if (!listed.has(path)) out.push(failure('file-missing', field, `${field} names "${path}", which the package does not hold. Add the file or correct the path.`));
  }
  out.push(...checkNoticeGlobs(manifest, [...listed]));
  const stringLocales = [...listed].map((path) => STRINGS_FILE.exec(path)?.[1]).filter((locale) => LOCALES.includes(locale));
  return { failures: out, strings, stringLocales };
}

/**
 * The listing checks that need no manifest: the listing's shape, path rules, links and refused file types. Used
 * when the manifest itself fails, so one run still reports a stray script or a bad path.
 * @param {unknown} files
 * @returns {object[]} failures
 */
export function checkListingAlone(files) {
  const listingProblem = checkListingShape(files);
  if (listingProblem) return [listingProblem];
  const refused = files
    .filter((entry) => (entry.kind ?? 'file') === 'file' && !pathProblem(entry.path) && REFUSED_EXTENSIONS.includes(extensionOf(entry.path)))
    .map((entry) => failure('file-type-refused', '', `"${entry.path}" is a ${extensionOf(entry.path)} file. Packages carry no code, markup, executables or archives.`, entry.path));
  return [...checkEntries(files), ...refused];
}

function checkListingShape(files) {
  const bad = (message) => failure('listing-invalid', '', message);
  if (!Array.isArray(files)) return bad('The file listing must be a list of { path, content } entries.');
  for (const [i, entry] of files.entries()) {
    if (!isPlainObject(entry) || typeof entry.path !== 'string') return bad(`File listing entry ${i} needs a path.`);
    if (!ENTRY_KINDS.includes(entry.kind ?? 'file')) return bad(`File listing entry "${entry.path}" has the kind "${entry.kind}"; use ${ENTRY_KINDS.join(', ')}.`);
    if (entry.content !== undefined && typeof entry.content !== 'string' && !(entry.content instanceof Uint8Array)) {
      return bad(`File listing entry "${entry.path}" must give content as text or bytes.`);
    }
    if (entry.size !== undefined && !(Number.isInteger(entry.size) && entry.size >= 0)) return bad(`File listing entry "${entry.path}" has a size that is not a whole number of bytes.`);
    if (entry.links !== undefined && !(Number.isInteger(entry.links) && entry.links >= 1)) return bad(`File listing entry "${entry.path}" has a link count that is not a whole number.`);
  }
  return null;
}

function checkEntries(files) {
  const out = [];
  const seen = new Map();
  for (const entry of files) {
    const problem = pathProblem(entry.path);
    if (problem) {
      out.push(failure('path-invalid', '', `The path "${entry.path}" ${problem}.`, entry.path));
      continue;
    }
    const key = caseKey(entry.path);
    if (seen.get(key) === entry.path) {
      out.push(failure('path-case-collision', '', `"${entry.path}" is listed twice. List each file once.`, entry.path));
    } else if (seen.has(key)) {
      out.push(failure('path-case-collision', '', `"${entry.path}" and "${seen.get(key)}" differ only by case, which collides on Windows and macOS.`, entry.path));
    }
    seen.set(key, entry.path);
    const kind = entry.kind ?? 'file';
    if (kind === 'symlink' || kind === 'other' || (entry.links ?? 1) > 1) {
      out.push(failure('file-not-regular', '', `"${entry.path}" is a link or a special file. Packages hold regular files only.`, entry.path));
    }
  }
  return out;
}

function rolesByPath(manifest) {
  const roles = new Map();
  for (const { path, role } of namedFiles(manifest)) {
    if (!roles.has(path)) roles.set(path, new Set());
    roles.get(path).add(role);
  }
  return roles;
}

function checkOneFile(manifest, entry, bytes, roles, strings) {
  const path = entry.path;
  const extension = extensionOf(path);
  if (REFUSED_EXTENSIONS.includes(extension)) {
    return [failure('file-type-refused', '', `"${path}" is a ${extension} file. Packages carry no code, markup, executables or archives.`, path)];
  }
  const layoutRole = layoutRoleOf(path);
  if (layoutRole?.problem) return [layoutRole.problem];
  const allRoles = new Set([...(roles ?? []), ...(layoutRole ? [layoutRole.role] : [])]);
  if (allRoles.size === 0) {
    return [failure('file-not-listed', '', `"${path}" is not named by the manifest. Remove it, or name it in the manifest.`, path)];
  }
  if (bytes === null) return [failure('file-content-missing', '', `"${path}" was listed without its content, so its type cannot be checked.`, path)];
  const out = [];
  if (entry.size !== undefined && entry.size !== bytes.length) {
    out.push(failure('file-size-mismatch', '', `"${path}" is listed as ${entry.size} bytes but its content is ${bytes.length}.`, path));
  }
  if (bytes.length > LIMITS.maxFileBytes) out.push(failure('file-too-large', '', `"${path}" is ${bytes.length} bytes; the limit for one file is ${LIMITS.maxFileBytes}.`, path));
  out.push(...checkContent(path, extension, bytes, allRoles, manifest, strings));
  return out;
}

function layoutRoleOf(path) {
  if (path === 'manifest.json') return { role: 'manifest' };
  const match = STRINGS_FILE.exec(path);
  if (!match) return null;
  if (LOCALES.includes(match[1])) return { role: 'strings', locale: match[1] };
  return { problem: failure('strings-locale-unknown', '', `"${path}" names the locale "${match[1]}". Strings files use ${LOCALES.join(', ')}.`, path) };
}

function checkContent(path, extension, bytes, roles, manifest, strings) {
  const imageType = IMAGE_TYPES[extension];
  if (imageType) return checkImage(path, imageType, bytes, roles.has('icon'));
  if (!TEXT_EXTENSIONS.includes(extension)) return [];
  const decoded = decodeText(bytes);
  if (decoded.problem) return [failure('file-content-mismatch', '', `"${path}" ${decoded.problem}.`, path)];
  if (roles.has('preset') || (roles.has('main') && isPresetMain(manifest, path))) {
    return checkPreset(decoded.text, path, {
      extended: sdkReaches(manifest.sdk, EXTENDED_PRESETS_SINCE),
      doubles: sdkReaches(manifest.sdk, DOUBLE_PRESETS_SINCE),
    });
  }
  if (extension !== '.json') return [];
  const { value, problem } = parseJsonText(decoded.text);
  if (problem) return [failure('json-invalid', '', `"${path}" ${problem}.`, path)];
  if (roles.has('manifest') && canonical(value) !== canonical(manifest)) {
    return [failure('file-content-mismatch', '', '"manifest.json" differs from the manifest given to the validator.', path)];
  }
  const locale = STRINGS_FILE.exec(path)?.[1];
  if (roles.has('strings')) strings[locale] = value;
  return [];
}

function isPresetMain(manifest, path) {
  return manifest.elements.some((element) => element.runtime.main === path && FORMATS[element.runtime.format]?.extension === '.json');
}

function checkImage(path, expected, bytes, isIcon) {
  const info = readImageInfo(bytes);
  if (!info || info.type !== expected) {
    return [failure('file-content-mismatch', '', `"${path}" does not hold ${expected === 'png' ? 'PNG' : 'JPEG'} data, as its extension says it should.`, path)];
  }
  const out = [];
  if (info.width * info.height > LIMITS.maxImagePixels) {
    out.push(failure('image-too-large', '', `"${path}" is ${info.width} by ${info.height} pixels, over the limit of ${LIMITS.maxImagePixels} pixels.`, path));
  }
  if (isIcon && (info.width !== LIMITS.iconSize || info.height !== LIMITS.iconSize)) {
    out.push(failure('icon-size', 'icon', `The icon "${path}" is ${info.width} by ${info.height} pixels; it must be ${LIMITS.iconSize} by ${LIMITS.iconSize}.`, path));
  }
  return out;
}

function decodeText(bytes) {
  if (bytes.length >= 3 && bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) return { problem: 'starts with a byte order mark; save it as UTF-8 without one' };
  if (bytes.includes(0)) return { problem: 'holds binary data where text is expected' };
  try {
    return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) };
  } catch {
    return { problem: 'is not valid UTF-8 text' };
  }
}

function toBytes(content) {
  if (content instanceof Uint8Array) return content;
  if (typeof content === 'string') return new TextEncoder().encode(content);
  return null;
}

function checkNoticeGlobs(manifest, paths) {
  const out = [];
  manifest.rights.notices.forEach((notice, i) => {
    (notice.appliesTo ?? []).forEach((pattern, p) => {
      const matcher = globToRegExp(pattern);
      if (paths.some((path) => matcher.test(path))) return;
      const field = joinPath(subPath(joinPath('rights.notices', i), 'appliesTo'), p);
      out.push(failure('notice-applies-unmatched', field, `${field} "${pattern}" matches no file in the package. Correct the pattern or remove it.`));
    });
  });
  return out;
}
