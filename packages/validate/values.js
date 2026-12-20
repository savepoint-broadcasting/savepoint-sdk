/**
 * @module values
 * Whether a value fits a declared parameter: the one test behind defaults, condition values, factory presets and
 * migration fills, so every place that holds a value agrees on what is valid.
 */

import { MEDIA_REF_MAX_LENGTH, STRING_VALUE_MAX_LENGTH } from './contract.js';

const COLOR = /^#[0-9a-fA-F]{6}$/;
const COLOR_ALPHA = /^#[0-9a-fA-F]{8}$/;
const ASSET_REF_MAX_LENGTH = 200;
const STEP_TOLERANCE = 1e-9;

/**
 * Why a value does not fit a parameter, or null when it does.
 * @param {object} param a schema-valid parameter declaration
 * @param {unknown} value
 * @returns {string|null} a reason that reads after "the value"
 */
export function valueProblem(param, value) {
  switch (param.type) {
    case 'bool':
      return typeof value === 'boolean' ? null : 'must be true or false';
    case 'int':
      if (value === null) return param.nullable ? null : 'must be a whole number; set nullable to allow none';
      if (!Number.isInteger(value)) return 'must be a whole number';
      return rangeProblem(param, value, param.step ?? 1);
    case 'float':
      if (value === null) return param.nullable ? null : 'must be a number; set nullable to allow none';
      if (typeof value !== 'number' || !Number.isFinite(value)) return 'must be a number';
      return rangeProblem(param, value, param.step);
    case 'enum':
      return param.values?.includes(value) ? null : `must be one of: ${(param.values ?? []).join(', ')}`;
    case 'string':
      if (typeof value !== 'string') return 'must be text';
      return [...value].length > (param.maxLength ?? STRING_VALUE_MAX_LENGTH) ? `must be ${param.maxLength ?? STRING_VALUE_MAX_LENGTH} characters or fewer` : null;
    case 'color':
      if (param.alpha) return COLOR.test(value) || COLOR_ALPHA.test(value) ? null : 'must be a color such as #8b5cf6 or #8b5cf680';
      return COLOR.test(value) ? null : 'must be a color such as #8b5cf6';
    case 'asset':
      return assetProblem(param, value);
    case 'action':
      return 'cannot be set: an action holds no value';
    default:
      return `belongs to the unknown type "${param.type}"`;
  }
}

function rangeProblem(param, value, step) {
  if (typeof param.min === 'number' && value < param.min) return `must be at least ${param.min}`;
  if (typeof param.max === 'number' && value > param.max) return `must be at most ${param.max}`;
  if (step === undefined || typeof param.min !== 'number') return null;
  const steps = (value - param.min) / step;
  return Math.abs(steps - Math.round(steps)) <= STEP_TOLERANCE * Math.max(1, Math.abs(steps)) ? null : `must sit on a step of ${step} from ${param.min}`;
}

function assetProblem(param, value) {
  const max = param.source === 'media' ? MEDIA_REF_MAX_LENGTH : ASSET_REF_MAX_LENGTH;
  const refProblem = (ref) => (typeof ref === 'string' && ref.length > 0 && ref.length <= max ? null : `must be a non-empty reference of ${max} characters or fewer`);
  if (param.multiple) {
    if (!Array.isArray(value)) return 'must be a list of references';
    for (const item of value) {
      const problem = refProblem(item);
      if (problem) return `holds an entry that ${problem}`;
    }
    return null;
  }
  if (value === null) return param.nullable ? null : 'must be a reference; set nullable to allow none';
  return refProblem(value);
}
