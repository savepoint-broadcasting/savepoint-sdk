/**
 * @module json-text
 * Read a package's JSON text the way every parser agrees on (EL-014 S10). JSON.parse keeps the last of two equal
 * keys, while other parsers keep the first or refuse the text, so a file with a repeated key could mean one thing to
 * this validator and another to the code that loads it; such text is refused. Nesting is capped before parsing, so a
 * deeply nested file is a failure rather than a stack overflow in the rules that walk the parsed value.
 */

/** The most objects and arrays a package's JSON text may nest inside one another. */
export const MAX_JSON_DEPTH = 64;

/**
 * Parse JSON text, refusing a key repeated in one object and nesting deeper than MAX_JSON_DEPTH.
 * @param {string} text
 * @returns {{value: unknown, problem?: undefined}|{problem: string}} problem completes a sentence about the file
 */
export function parseJsonText(text) {
  const problem = scanJsonText(text);
  if (problem) return { problem };
  try {
    return { value: JSON.parse(text) };
  } catch {
    return { problem: 'is not valid JSON' };
  }
}

/**
 * A token scan ahead of JSON.parse: tracks each open object's keys and the nesting depth, with no recursion. Text
 * that is not JSON at all is left for JSON.parse to refuse.
 * @param {string} text
 * @returns {string|null}
 */
function scanJsonText(text) {
  const stack = []; // one entry per open object ({ keys, expectKey }) or array ({ keys: null })
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '"') {
      let end = i + 1;
      while (end < text.length && text[end] !== '"') end += text[end] === '\\' ? 2 : 1;
      if (end >= text.length) return 'is not valid JSON';
      const top = stack[stack.length - 1];
      if (top?.keys && top.expectKey) {
        let key;
        try {
          key = JSON.parse(text.slice(i, end + 1)); // escapes decoded, so "a" and "a" are the same key
        } catch {
          return 'is not valid JSON';
        }
        if (top.keys.has(key)) return `repeats the key ${JSON.stringify(key)} in one object`;
        top.keys.add(key);
        top.expectKey = false;
      }
      i = end;
    } else if (char === '{' || char === '[') {
      if (stack.length >= MAX_JSON_DEPTH) return `nests objects and lists deeper than ${MAX_JSON_DEPTH} levels`;
      stack.push(char === '{' ? { keys: new Set(), expectKey: true } : { keys: null });
    } else if (char === '}' || char === ']') {
      stack.pop();
    } else if (char === ',') {
      const top = stack[stack.length - 1];
      if (top?.keys) top.expectKey = true;
    }
  }
  return null;
}
