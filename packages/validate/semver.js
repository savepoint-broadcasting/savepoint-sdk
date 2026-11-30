/**
 * @module semver
 * The little of semver the manifest needs: strict versions, and the three range forms the `sdk` field accepts.
 *
 * Range forms: `^X.Y.Z`, `~X.Y.Z` and an exact `X.Y.Z`, with npm's meaning. A caret below 1.0.0 locks the first
 * non-zero part, so `^0.1.0` means at least 0.1.0 and below 0.2.0. Pre-release tags are not accepted in a range.
 */

/** Strict semver 2.0.0, from semver.org. The manifest schema's version pattern is the same expression. */
export const SEMVER_PATTERN =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

const RANGE_PATTERN = /^([~^]?)(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})\.(0|[1-9]\d{0,5})$/;

/**
 * Parse a strict semver version.
 * @param {string} text
 * @returns {{major: number, minor: number, patch: number, prerelease: string|null}|null}
 */
export function parseVersion(text) {
  if (typeof text !== 'string') return null;
  const match = SEMVER_PATTERN.exec(text);
  if (!match) return null;
  return { major: Number(match[1]), minor: Number(match[2]), patch: Number(match[3]), prerelease: match[4] ?? null };
}

/**
 * Compare two release triples.
 * @param {{major: number, minor: number, patch: number}} a
 * @param {{major: number, minor: number, patch: number}} b
 * @returns {number} negative, zero or positive
 */
export function compareVersions(a, b) {
  return a.major - b.major || a.minor - b.minor || a.patch - b.patch;
}

/**
 * Parse an `sdk` range into its lower bound (inclusive) and upper bound (exclusive).
 * @param {string} text
 * @returns {{lower: {major: number, minor: number, patch: number}, upper: {major: number, minor: number, patch: number}}|null}
 */
export function parseRange(text) {
  if (typeof text !== 'string') return null;
  const match = RANGE_PATTERN.exec(text);
  if (!match) return null;
  const lower = { major: Number(match[2]), minor: Number(match[3]), patch: Number(match[4]) };
  return { lower, upper: upperBound(match[1], lower) };
}

function upperBound(operator, { major, minor, patch }) {
  switch (operator) {
    case '^':
      if (major > 0) return { major: major + 1, minor: 0, patch: 0 };
      if (minor > 0) return { major: 0, minor: minor + 1, patch: 0 };
      return { major: 0, minor: 0, patch: patch + 1 };
    case '~':
      return { major, minor: minor + 1, patch: 0 };
    default:
      return { major, minor, patch: patch + 1 };
  }
}

/**
 * Where a version sits against a parsed range.
 * @param {{major: number, minor: number, patch: number}} version
 * @param {{lower: object, upper: object}} range
 * @returns {'below'|'inside'|'above'} below: the range wants something newer than the version
 */
export function placeInRange(version, range) {
  if (compareVersions(version, range.lower) < 0) return 'below';
  if (compareVersions(version, range.upper) >= 0) return 'above';
  return 'inside';
}
