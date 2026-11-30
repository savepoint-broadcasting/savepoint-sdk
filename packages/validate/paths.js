/**
 * @module paths
 * Path rules for every file a package holds or a manifest names (EL-001 M2; EL-014 S10): relative, forward
 * slashes, no `..`, no dot files, no Windows device names, unique when case is ignored, in Unicode NFC.
 */

import { LIMITS, WINDOWS_RESERVED_NAMES } from './contract.js';

const RESERVED = new Set(WINDOWS_RESERVED_NAMES);
// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u001f\u007f]/;
const WINDOWS_FORBIDDEN = /[<>:"|?*]/;

/**
 * Why a package path breaks the path rules, or null when it is fine.
 * @param {string} filePath
 * @returns {string|null} a reason in plain words, to follow "the path ..."
 */
export function pathProblem(filePath) {
  if (typeof filePath !== 'string' || filePath.length === 0) return 'is empty';
  if (filePath.length > LIMITS.maxPathLength) return `is longer than ${LIMITS.maxPathLength} characters`;
  if (filePath.includes('\\')) return 'uses a backslash; use forward slashes';
  if (filePath.startsWith('/') || /^[A-Za-z]:/.test(filePath)) return 'is absolute; use a path relative to the package root';
  if (CONTROL.test(filePath)) return 'holds a control character';
  if (WINDOWS_FORBIDDEN.test(filePath)) return 'holds a character Windows refuses in file names (< > : " | ? *)';
  if (filePath !== filePath.normalize('NFC')) return 'is not in Unicode NFC form';
  if (filePath.endsWith('/')) return 'ends with a slash';
  for (const segment of filePath.split('/')) {
    const problem = segmentProblem(segment);
    if (problem) return problem;
  }
  return null;
}

function segmentProblem(segment) {
  if (segment === '') return 'holds an empty folder name (two slashes in a row)';
  if (segment === '.' || segment === '..') return 'holds a "." or ".." segment';
  if (segment.startsWith('.')) return `holds the hidden name "${segment}"; names may not start with a dot`;
  if (segment.startsWith(' ') || segment.endsWith(' ') || segment.endsWith('.')) {
    return `holds the name "${segment}", which starts or ends with a space or ends with a dot`;
  }
  if (segment.length > LIMITS.maxSegmentLength) return `holds a name longer than ${LIMITS.maxSegmentLength} characters`;
  if (RESERVED.has(segment.split('.')[0].toLowerCase())) return `holds "${segment}", a name Windows reserves for devices`;
  return null;
}

/**
 * The key two paths share when they would collide on a case-insensitive file system. Upper case first, then lower:
 * NTFS compares names by their upper-case form, so the dotless i (U+0131) collides with "i" and the long s (U+017F)
 * with "s", which lower-casing alone keeps apart. Characters that upper-case to two letters (the sharp s) fold
 * further than NTFS does; that refuses a rare legitimate pair, never admits a colliding one.
 * @param {string} filePath
 * @returns {string}
 */
export function caseKey(filePath) {
  return filePath.normalize('NFC').toUpperCase().toLowerCase();
}

/**
 * The lower-case extension of a path's last segment, with its dot, or an empty string.
 * @param {string} filePath
 * @returns {string}
 */
export function extensionOf(filePath) {
  const name = filePath.slice(filePath.lastIndexOf('/') + 1);
  const dot = name.lastIndexOf('.');
  return dot <= 0 ? '' : name.slice(dot).toLowerCase();
}

/**
 * Turn a notice's glob pattern into a regular expression: `**` crosses folders, `*` and `?` stay inside one.
 * @param {string} pattern
 * @returns {RegExp}
 */
export function globToRegExp(pattern) {
  let source = '';
  for (let i = 0; i < pattern.length; i++) {
    const char = pattern[i];
    if (char === '*' && pattern[i + 1] === '*') {
      const slash = pattern[i + 2] === '/';
      source += slash ? '(?:.*/)?' : '.*';
      i += slash ? 2 : 1;
    } else if (char === '*') source += '[^/]*';
    else if (char === '?') source += '[^/]';
    else source += char.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  return new RegExp(`^${source}$`, 'u');
}
