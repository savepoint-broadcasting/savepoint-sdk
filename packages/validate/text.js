/**
 * @module text
 * The plain-text rule for anything a host shows: strings files, preset titles, attribution and terms text. Hosts
 * draw these as text only, never as HTML, and i18next interpolation is off, so markup and interpolation syntax are
 * refused rather than escaped (EL-003 decision 11).
 */

// eslint-disable-next-line no-control-regex
const CONTROL = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;
const MARKUP = /<[A-Za-z!/?]/;
const INTERPOLATION = /\{\{|\$t\(/;

/**
 * Why a display text breaks the plain-text rule, or null when it is fine.
 * @param {string} text
 * @returns {string|null}
 */
export function plainTextProblem(text) {
  if (MARKUP.test(text)) return 'holds markup such as a tag; use plain text';
  if (INTERPOLATION.test(text)) return 'holds interpolation syntax ({{ or $t(); use plain text';
  if (CONTROL.test(text)) return 'holds a control character';
  return null;
}
