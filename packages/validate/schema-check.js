/**
 * @module schema-check
 * A small JSON Schema 2020-12 interpreter for the contract's own schemas, written for the SDK with no dependency.
 *
 * It supports only the keywords the contract's schemas use (SUPPORTED_KEYWORDS) and refuses to load a schema that
 * uses any other, so a schema can never rely on a keyword this checker would silently skip. References are local
 * (`#/$defs/name`) or name another registered schema by its `$id`. Failures use the codes in failures.js.
 */

import { CONTRACT_VERSION } from './contract.js';
import { failure, joinPath, where } from './failures.js';

/** The keywords this interpreter implements. A schema using any other keyword fails to load. */
export const SUPPORTED_KEYWORDS = Object.freeze([
  '$schema', '$id', '$defs', '$ref', '$comment', 'title', 'description',
  'type', 'enum', 'const',
  'properties', 'required', 'additionalProperties', 'propertyNames', 'minProperties', 'maxProperties',
  'items', 'minItems', 'maxItems', 'uniqueItems',
  'minimum', 'maximum', 'exclusiveMinimum',
  'minLength', 'maxLength', 'pattern',
]);

const KEYWORDS = new Set(SUPPORTED_KEYWORDS);
const SCHEMA_MAPS = ['properties', '$defs'];
const SCHEMA_VALUES = ['additionalProperties', 'propertyNames', 'items'];
const MAX_DEPTH = 64;

/**
 * List every keyword a schema uses that this interpreter does not implement, with where it sits.
 * @param {object} schema
 * @returns {string[]}
 */
export function auditSchema(schema) {
  const problems = [];
  walkSchema(schema, '#', (node, pointer) => {
    for (const key of Object.keys(node)) {
      if (!KEYWORDS.has(key)) problems.push(`${pointer}/${key}`);
    }
  });
  return problems;
}

function walkSchema(node, pointer, visit) {
  if (typeof node === 'boolean') return;
  if (!isPlainObject(node)) throw new Error(`Schema node at ${pointer} is not an object`);
  visit(node, pointer);
  for (const key of SCHEMA_MAPS) {
    for (const [name, child] of Object.entries(node[key] ?? {})) walkSchema(child, `${pointer}/${key}/${name}`, visit);
  }
  for (const key of SCHEMA_VALUES) {
    if (key in node) walkSchema(node[key], `${pointer}/${key}`, visit);
  }
}

/**
 * Find the first place a value is not plain JSON data: a cycle, a function, undefined, a non-finite number, a class
 * instance, or nesting deeper than 64 levels.
 * @param {unknown} value
 * @returns {{path: string, reason: string}|null}
 */
export function findNonJson(value) {
  const seen = new Set();
  const visit = (node, path, depth) => {
    if (depth > MAX_DEPTH) return { path, reason: `nests deeper than ${MAX_DEPTH} levels` };
    if (node === null || typeof node === 'string' || typeof node === 'boolean') return null;
    if (typeof node === 'number') return Number.isFinite(node) ? null : { path, reason: 'is not a finite number' };
    if (typeof node !== 'object') return { path, reason: `is ${typeof node}, which JSON cannot hold` };
    if (seen.has(node)) return { path, reason: 'refers back to itself' };
    if (!Array.isArray(node) && !isPlainObject(node)) return { path, reason: 'is not a plain object' };
    seen.add(node);
    const entries = Array.isArray(node) ? node.map((item, i) => [i, item]) : Object.entries(node);
    for (const [key, child] of entries) {
      const problem = visit(child, joinPath(path, key), depth + 1);
      if (problem) return problem;
    }
    seen.delete(node);
    return null;
  };
  return visit(value, '', 0);
}

/**
 * Build a checker over a set of schemas, each registered under its `$id`.
 * @param {object[]} schemas
 * @returns {(schemaId: string, value: unknown, rootLabel: string) => object[]}
 */
export function createSchemaChecker(schemas) {
  const registry = new Map();
  for (const schema of schemas) {
    const problems = auditSchema(schema);
    if (problems.length) throw new Error(`Schema ${schema.$id} uses unsupported keywords: ${problems.join(', ')}`);
    registry.set(schema.$id, schema);
  }
  const patterns = new Map();
  const ctx = { registry, patterns };
  for (const schema of schemas) {
    walkSchema(schema, '#', (node) => {
      if (node.$ref) resolveRef(ctx, node.$ref, schema);
      if (node.pattern) compilePattern(ctx, node.pattern);
    });
  }
  return function check(schemaId, value, rootLabel) {
    const root = registry.get(schemaId);
    if (!root) throw new Error(`Unknown schema ${schemaId}`);
    const out = [];
    visit(ctx, root, root, value, '', rootLabel, out);
    return out;
  };
}

function compilePattern(ctx, source) {
  let compiled = ctx.patterns.get(source);
  if (!compiled) {
    compiled = new RegExp(source, 'u');
    ctx.patterns.set(source, compiled);
  }
  return compiled;
}

function resolveRef(ctx, ref, doc) {
  const hash = ref.indexOf('#');
  const base = hash === -1 ? ref : ref.slice(0, hash);
  const fragment = hash === -1 ? '' : ref.slice(hash + 1);
  const target = base ? ctx.registry.get(base) : doc;
  if (!target) throw new Error(`Unresolved $ref ${ref}`);
  let node = target;
  for (const part of fragment.split('/').slice(1)) {
    node = node?.[part.replace(/~1/g, '/').replace(/~0/g, '~')];
    if (node === undefined) throw new Error(`Unresolved $ref ${ref}`);
  }
  return { schema: node, doc: target };
}

function visit(ctx, schema, doc, value, path, rootLabel, out) {
  if (schema === true) return;
  if (schema === false) {
    out.push(failure('field-unknown', path, `${where(path, rootLabel)} is not allowed here.`));
    return;
  }
  if (schema.$ref) {
    const target = resolveRef(ctx, schema.$ref, doc);
    visit(ctx, target.schema, target.doc, value, path, rootLabel, out);
  }
  const label = where(path, rootLabel);
  if (schema.type !== undefined && !matchesType(schema.type, value)) {
    out.push(failure('field-type', path, `${label} must be ${typeWords(schema.type)}; it is ${describe(value)}.`));
    return;
  }
  if (schema.enum && !schema.enum.some((option) => sameJson(option, value))) {
    out.push(failure('field-value', path, `${label} must be one of: ${listValues(schema.enum)}.`));
    return;
  }
  if ('const' in schema && !sameJson(schema.const, value)) {
    out.push(failure('field-value', path, `${label} must be ${JSON.stringify(schema.const)}.`));
    return;
  }
  if (isPlainObject(value)) visitObject(ctx, schema, doc, value, path, rootLabel, out);
  else if (Array.isArray(value)) visitArray(ctx, schema, doc, value, path, rootLabel, out);
  else if (typeof value === 'string') visitString(ctx, schema, value, path, label, out);
  else if (typeof value === 'number') visitNumber(schema, value, path, label, out);
}

function visitObject(ctx, schema, doc, value, path, rootLabel, out) {
  const label = where(path, rootLabel);
  const keys = Object.keys(value);
  for (const key of schema.required ?? []) {
    if (!Object.hasOwn(value, key)) out.push(failure('field-missing', joinPath(path, key), `${label} needs the field "${key}".`));
  }
  countCheck(schema.minProperties, schema.maxProperties, keys.length, 'fields', path, label, out);
  for (const key of keys) {
    const childPath = joinPath(path, key);
    if (schema.propertyNames && !nameMatches(ctx, schema.propertyNames, doc, key)) {
      out.push(failure('field-name', childPath, `${label} has the key "${key}", ${nameRule(ctx, schema.propertyNames, doc)}.`));
      continue;
    }
    if (schema.properties && Object.hasOwn(schema.properties, key)) {
      visit(ctx, schema.properties[key], doc, value[key], childPath, rootLabel, out);
    } else if (schema.additionalProperties === false) {
      out.push(failure('field-unknown', childPath,
        `${label} has the field "${key}", which contract ${CONTRACT_VERSION} does not define. Remove it, or declare the contract that defines it.`));
    } else if (schema.additionalProperties !== undefined) {
      visit(ctx, schema.additionalProperties, doc, value[key], childPath, rootLabel, out);
    }
  }
}

function visitArray(ctx, schema, doc, value, path, rootLabel, out) {
  const label = where(path, rootLabel);
  countCheck(schema.minItems, schema.maxItems, value.length, 'entries', path, label, out);
  if (schema.uniqueItems) {
    const seen = new Set();
    for (const item of value) {
      const key = canonical(item);
      if (seen.has(key)) {
        out.push(failure('field-duplicate', path, `${label} lists ${JSON.stringify(item)} more than once.`));
        break;
      }
      seen.add(key);
    }
  }
  if (schema.items !== undefined) {
    value.forEach((item, i) => visit(ctx, schema.items, doc, item, joinPath(path, i), rootLabel, out));
  }
}

function visitString(ctx, schema, value, path, label, out) {
  const length = [...value].length;
  if (schema.minLength !== undefined && length < schema.minLength) {
    const words = schema.minLength === 1 ? 'must not be empty' : `must be at least ${schema.minLength} characters long`;
    out.push(failure('field-length', path, `${label} ${words}.`));
  }
  if (schema.maxLength !== undefined && length > schema.maxLength) {
    out.push(failure('field-length', path, `${label} must be ${schema.maxLength} characters or fewer; it is ${length}.`));
  }
  if (schema.pattern && !compilePattern(ctx, schema.pattern).test(value)) {
    const hint = schema.description ? `: ${schema.description}` : '.';
    out.push(failure('field-form', path, `${label} has the wrong form${hint}`));
  }
}

function visitNumber(schema, value, path, label, out) {
  if (schema.minimum !== undefined && value < schema.minimum) {
    out.push(failure('field-range', path, `${label} must be at least ${schema.minimum}; it is ${value}.`));
  }
  if (schema.maximum !== undefined && value > schema.maximum) {
    out.push(failure('field-range', path, `${label} must be at most ${schema.maximum}; it is ${value}.`));
  }
  if (schema.exclusiveMinimum !== undefined && value <= schema.exclusiveMinimum) {
    out.push(failure('field-range', path, `${label} must be greater than ${schema.exclusiveMinimum}; it is ${value}.`));
  }
}

function countCheck(min, max, count, noun, path, label, out) {
  if (min !== undefined && count < min) out.push(failure('field-count', path, `${label} must hold at least ${min} ${noun}.`));
  if (max !== undefined && count > max) out.push(failure('field-count', path, `${label} must hold at most ${max} ${noun}; it holds ${count}.`));
}

function nameMatches(ctx, schema, doc, key) {
  const scratch = [];
  visit(ctx, schema, doc, key, '', 'key', scratch);
  return scratch.length === 0;
}

function nameRule(ctx, schema, doc) {
  const target = schema.$ref ? resolveRef(ctx, schema.$ref, doc).schema : schema;
  if (target.enum) return `which must be one of: ${listValues(target.enum)}`;
  return target.description ? `which has the wrong form: ${target.description}` : 'which has the wrong form';
}

function matchesType(type, value) {
  const types = Array.isArray(type) ? type : [type];
  return types.some((name) => {
    switch (name) {
      case 'object': return isPlainObject(value);
      case 'array': return Array.isArray(value);
      case 'string': return typeof value === 'string';
      case 'number': return typeof value === 'number' && Number.isFinite(value);
      case 'integer': return Number.isInteger(value);
      case 'boolean': return typeof value === 'boolean';
      case 'null': return value === null;
      default: throw new Error(`Unknown schema type ${name}`);
    }
  });
}

function typeWords(type) {
  const words = { object: 'an object', array: 'a list', string: 'text', number: 'a number', integer: 'a whole number', boolean: 'true or false', null: 'null' };
  return (Array.isArray(type) ? type : [type]).map((name) => words[name]).join(' or ');
}

/**
 * Describe a value's JSON type in words.
 * @param {unknown} value
 * @returns {string}
 */
export function describe(value) {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'a list';
  if (typeof value === 'string') return 'text';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isInteger(value) ? 'a whole number' : 'a number';
  if (typeof value === 'object') return 'an object';
  return typeof value;
}

function listValues(values) {
  const shown = values.slice(0, 12).map((item) => JSON.stringify(item)).join(', ');
  return values.length > 12 ? `${shown} and ${values.length - 12} more` : shown;
}

/**
 * True for an object made by a literal or JSON.parse.
 * @param {unknown} value
 * @returns {boolean}
 */
export function isPlainObject(value) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return false;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/**
 * JSON text with object keys sorted, so equal data gives equal text.
 * @param {unknown} value
 * @returns {string}
 */
export function canonical(value) {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (isPlainObject(value)) {
    return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonical(value[key])}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

function sameJson(a, b) {
  return canonical(a) === canonical(b);
}
