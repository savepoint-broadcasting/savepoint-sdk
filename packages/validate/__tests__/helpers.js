/**
 * Test helpers: load a conformance package folder as a manifest plus a file listing, apply a case's operations to
 * it, and make small PNG and JPEG files. Test code only; the validator itself reads no file.
 */

import { readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync } from 'node:zlib';

export const SDK_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const CORPUS = path.join(SDK_ROOT, 'conformance', 'contract-0');

/**
 * Read a package folder into { manifest, files }, with every file's bytes as content.
 * @param {string} name a folder under conformance/contract-0/valid/
 */
export function loadFixture(name) {
  const root = path.join(CORPUS, 'valid', name);
  const files = [];
  const walk = (dir) => {
    for (const entry of readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = dir ? `${dir}/${entry.name}` : entry.name;
      if (entry.isDirectory()) walk(rel);
      else files.push({ path: rel, content: new Uint8Array(readFileSync(path.join(root, rel))) });
    }
  };
  walk('');
  files.sort((a, b) => a.path.localeCompare(b.path));
  const manifest = JSON.parse(text(files.find((file) => file.path === 'manifest.json').content));
  const options = JSON.parse(readFileSync(path.join(CORPUS, 'valid', `${name}.options.json`), 'utf8'));
  return { manifest, files, options };
}

/** Decode bytes as UTF-8 text. */
export function text(bytes) {
  return new TextDecoder().decode(bytes);
}

/** Encode text as UTF-8 bytes. */
export function bytes(value) {
  return new TextEncoder().encode(value);
}

function setAt(target, keys, value, remove) {
  let node = target;
  for (const key of keys.slice(0, -1)) {
    if (node[key] === undefined) node[key] = typeof key === 'number' ? [] : {};
    node = node[key];
  }
  const last = keys[keys.length - 1];
  if (remove && Array.isArray(node)) node.splice(last, 1);
  else if (remove) delete node[last];
  else node[last] = value;
}

/**
 * Apply a case's operations to a loaded fixture and return the changed copy. manifest.json is rewritten from the
 * changed manifest unless an operation sets it directly.
 * @param {{manifest: object, files: object[]}} fixture
 * @param {object[]} ops
 */
export function applyOps(fixture, ops) {
  const manifest = structuredClone(fixture.manifest);
  let files = fixture.files.map((file) => ({ ...file }));
  let manifestTouched = false;
  const find = (name) => files.find((file) => file.path === name);
  for (const op of ops) {
    switch (op.op) {
      case 'set': setAt(manifest, op.path, op.value, false); break;
      case 'delete': setAt(manifest, op.path, undefined, true); break;
      case 'addFile': files.push(fileFrom(op)); break;
      case 'removeFile':
        if (op.file === 'manifest.json') manifestTouched = true;
        files = files.filter((file) => file.path !== op.file);
        break;
      case 'setFile':
        if (op.file === 'manifest.json') manifestTouched = true;
        files = files.filter((file) => file.path !== op.file).concat(fileFrom(op));
        break;
      case 'setJson':
      case 'deleteJson': {
        const file = find(op.file);
        const data = JSON.parse(text(file.content));
        setAt(data, op.path, op.value, op.op === 'deleteJson');
        file.content = bytes(JSON.stringify(data, null, 2));
        break;
      }
      default: throw new Error(`Unknown op ${op.op}`);
    }
  }
  if (!manifestTouched) find('manifest.json').content = bytes(JSON.stringify(manifest, null, 2));
  return { manifest, files };
}

function fileFrom(op) {
  const entry = { path: op.file };
  if (op.kind) entry.kind = op.kind;
  if (op.text !== undefined) entry.content = bytes(op.text);
  if (op.base64 !== undefined) entry.content = new Uint8Array(Buffer.from(op.base64, 'base64'));
  if (op.png) entry.content = makePng(op.png[0], op.png[1]);
  if (op.json !== undefined) entry.content = bytes(JSON.stringify(op.json));
  return entry;
}

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(data) {
  let c = 0xffffffff;
  for (const byte of data) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  Buffer.from(data).copy(out, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/**
 * A solid-color RGBA PNG of the given size.
 * @param {number} width
 * @param {number} height
 * @param {number[]} [rgba]
 * @returns {Uint8Array}
 */
export function makePng(width, height, rgba = [40, 48, 72, 255]) {
  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header.set([8, 6, 0, 0, 0], 8);
  const row = Buffer.alloc(1 + width * 4);
  for (let x = 0; x < width; x++) row.set(rgba, 1 + x * 4);
  const raw = Buffer.concat(Array.from({ length: height }, () => row));
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  return new Uint8Array(Buffer.concat([signature, chunk('IHDR', header), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
}

/**
 * The first bytes of a baseline JPEG of the given size: enough for the size reader, not a decodable picture.
 * @param {number} width
 * @param {number} height
 * @returns {Uint8Array}
 */
export function makeJpegHeader(width, height) {
  return new Uint8Array([
    0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x00, 0x00, 0x01, 0x00, 0x01, 0x00, 0x00,
    0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 0xff, width >> 8, width & 0xff, 0x03,
    0x01, 0x22, 0x00, 0x02, 0x11, 0x01, 0x03, 0x11, 0x01, 0xff, 0xd9,
  ]);
}

/**
 * The kinds in a result's failures.
 * @param {{failures: ReadonlyArray<{kind: string}>}} result
 * @returns {string[]}
 */
export function kinds(result) {
  return result.failures.map((item) => item.kind);
}
