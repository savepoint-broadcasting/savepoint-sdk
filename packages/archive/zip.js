/**
 * @module zip
 * The small, strict ZIP writer and reader behind the `.element` archive (contract 0.6), on Node's own zlib.
 *
 * The writer produces one form only: entries in the order given, each stored or deflated, with no folders, no links,
 * no extra fields, no comments, no data descriptors and no ZIP64, every time stamped 1980-01-01 and every file marked
 * as a plain file readable by all. The same entries give the same bytes on the same zlib build.
 *
 * The reader accepts that form and nothing else, because a package arrives from the network and is unpacked on a
 * station's machine. It refuses archives that are cut short or carry trailing bytes, entries that are encrypted, use
 * another compression, carry extra fields, name folders or links, or whose names break the package path rules; entries
 * whose data overlaps another's or leaves gaps; sizes over the contract's limits; and data that does not inflate to
 * exactly the size and checksum its headers give. Inflating stops at the declared size, so a bomb never expands.
 */

import { deflateRawSync, inflateRawSync } from 'node:zlib';
import { failure } from '../validate/failures.js';
import { caseKey, pathProblem } from '../validate/paths.js';

const LOCAL_SIGNATURE = 0x04034b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const END_SIGNATURE = 0x06054b50;
const LOCAL_SIZE = 30;
const CENTRAL_SIZE = 46;
const END_SIZE = 22;
const UTF8_FLAG = 0x0800;
const ENCRYPTED_FLAG = 0x0001;
const ZIP_VERSION = 20;
const MADE_BY_UNIX = 3;
const MADE_BY_DOS = 0;
const DOS_TIME = 0;
const DOS_DATE = (0 << 9) | (1 << 5) | 1; // 1980-01-01, the earliest date a ZIP can hold
const FILE_ATTRIBUTES = (0o100644 << 16) >>> 0;
const TYPE_MASK = 0o170000;
const TYPE_FILE = 0o100000;
const TYPE_FOLDER = 0o040000;
const TYPE_LINK = 0o120000;
const DOS_FOLDER = 0x10;
const STORE = 0;
const DEFLATE = 8;
const NAME_DECODER = new TextDecoder('utf-8', { fatal: true });

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

/**
 * The CRC-32 a ZIP header carries for these bytes.
 * @param {Uint8Array} bytes
 * @returns {number}
 */
export function crc32(bytes) {
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i += 1) crc = CRC_TABLE[(crc ^ bytes[i]) & 0xff] ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

const toBuffer = (content) => (Buffer.isBuffer(content) ? content : Buffer.from(content));

/**
 * Write entries as a ZIP in the order given. Each is deflated when that makes it smaller, and stored otherwise.
 * @param {ReadonlyArray<{path: string, content: Uint8Array|string}>} entries paths already checked by the caller
 * @returns {Buffer}
 */
export function writeZip(entries) {
  const parts = [];
  const central = [];
  let offset = 0;
  for (const entry of entries) {
    const name = Buffer.from(entry.path, 'utf8');
    const data = toBuffer(entry.content);
    const deflated = deflateRawSync(data, { level: 9 });
    const method = deflated.length < data.length ? DEFLATE : STORE;
    const body = method === DEFLATE ? deflated : data;
    const crc = crc32(data);
    const local = Buffer.alloc(LOCAL_SIZE);
    local.writeUInt32LE(LOCAL_SIGNATURE, 0);
    local.writeUInt16LE(ZIP_VERSION, 4);
    local.writeUInt16LE(UTF8_FLAG, 6);
    local.writeUInt16LE(method, 8);
    local.writeUInt16LE(DOS_TIME, 10);
    local.writeUInt16LE(DOS_DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(name.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, name, body);
    const record = Buffer.alloc(CENTRAL_SIZE);
    record.writeUInt32LE(CENTRAL_SIGNATURE, 0);
    record.writeUInt16LE((MADE_BY_UNIX << 8) | ZIP_VERSION, 4);
    record.writeUInt16LE(ZIP_VERSION, 6);
    record.writeUInt16LE(UTF8_FLAG, 8);
    record.writeUInt16LE(method, 10);
    record.writeUInt16LE(DOS_TIME, 12);
    record.writeUInt16LE(DOS_DATE, 14);
    record.writeUInt32LE(crc, 16);
    record.writeUInt32LE(body.length, 20);
    record.writeUInt32LE(data.length, 24);
    record.writeUInt16LE(name.length, 28);
    record.writeUInt32LE(FILE_ATTRIBUTES, 38);
    record.writeUInt32LE(offset, 42);
    central.push(record, name);
    offset += LOCAL_SIZE + name.length + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(END_SIZE);
  end.writeUInt32LE(END_SIGNATURE, 0);
  end.writeUInt16LE(entries.length, 8);
  end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, directory, end]);
}

/**
 * @typedef {object} ZipLimits
 * @property {number} maxEntries the most entries the archive may hold
 * @property {number} maxFileBytes the largest one entry may unpack to
 * @property {number} maxTotalBytes the most all entries together may unpack to
 * @property {number} maxArchiveBytes the largest the archive itself may be
 */

/**
 * Read a ZIP the writer could have written, or say why not. Nothing is inflated until every header has passed.
 * @param {Uint8Array} input the archive's bytes
 * @param {ZipLimits} limits
 * @returns {{failures: ReadonlyArray<object>, entries: Array<{path: string, content: Buffer}>}}
 */
export function readZip(input, limits) {
  const bytes = toBuffer(input);
  const refuse = (kind, message, file) => ({ failures: [failure(kind, '', message, file)], entries: [] });
  if (bytes.length > limits.maxArchiveBytes) {
    return refuse('archive-too-large', `The archive is ${bytes.length} bytes, over the limit of ${limits.maxArchiveBytes}.`);
  }
  if (bytes.length < END_SIZE) return refuse('archive-invalid', 'The archive is too short to be a ZIP file.');
  const endAt = bytes.length - END_SIZE;
  if (bytes.readUInt32LE(endAt) !== END_SIGNATURE || bytes.readUInt16LE(endAt + 20) !== 0) {
    return refuse('archive-invalid', 'The archive does not end with a ZIP end record: it is cut short, or carries a comment or bytes after its end.');
  }
  const count = bytes.readUInt16LE(endAt + 10);
  const directorySize = bytes.readUInt32LE(endAt + 12);
  const directoryAt = bytes.readUInt32LE(endAt + 16);
  if (bytes.readUInt16LE(endAt + 4) !== 0 || bytes.readUInt16LE(endAt + 6) !== 0 || bytes.readUInt16LE(endAt + 8) !== count) {
    return refuse('archive-invalid', 'The archive spans several disks, which a package archive never does.');
  }
  if (count === 0xffff || directorySize === 0xffffffff || directoryAt === 0xffffffff) {
    return refuse('archive-invalid', 'The archive uses ZIP64, which a package archive never needs.');
  }
  if (count > limits.maxEntries) return refuse('archive-too-large', `The archive holds ${count} entries, over the limit of ${limits.maxEntries}.`);
  if (directoryAt + directorySize !== endAt) {
    return refuse('archive-invalid', 'The archive\'s directory does not end where its end record begins: it holds stray bytes or is cut short.');
  }
  const read = readDirectory(bytes, directoryAt, endAt, count, limits);
  if (read.failures.length) return { failures: read.failures, entries: [] };
  const layout = checkLayout(bytes, read.entries, directoryAt);
  if (layout.length) return { failures: layout, entries: [] };
  return inflateAll(bytes, read.entries);
}

function readDirectory(bytes, start, endAt, count, limits) {
  const failures = [];
  const entries = [];
  const seen = new Set();
  const seenCase = new Set();
  let at = start;
  let total = 0;
  for (let i = 0; i < count; i += 1) {
    if (at + CENTRAL_SIZE > endAt || bytes.readUInt32LE(at) !== CENTRAL_SIGNATURE) {
      return { failures: [failure('archive-invalid', '', `The archive's directory entry ${i + 1} is damaged or missing.`)], entries };
    }
    const entry = {
      madeBy: bytes.readUInt16LE(at + 4),
      needed: bytes.readUInt16LE(at + 6),
      flags: bytes.readUInt16LE(at + 8),
      method: bytes.readUInt16LE(at + 10),
      time: bytes.readUInt16LE(at + 12),
      date: bytes.readUInt16LE(at + 14),
      crc: bytes.readUInt32LE(at + 16),
      compressed: bytes.readUInt32LE(at + 20),
      size: bytes.readUInt32LE(at + 24),
      nameLength: bytes.readUInt16LE(at + 28),
      extraLength: bytes.readUInt16LE(at + 30),
      commentLength: bytes.readUInt16LE(at + 32),
      external: bytes.readUInt32LE(at + 38),
      offset: bytes.readUInt32LE(at + 42),
    };
    const nameEnd = at + CENTRAL_SIZE + entry.nameLength;
    const next = nameEnd + entry.extraLength + entry.commentLength;
    if (next > endAt) return { failures: [failure('archive-invalid', '', `The archive's directory entry ${i + 1} runs past the directory.`)], entries };
    entry.nameBytes = bytes.subarray(at + CENTRAL_SIZE, nameEnd);
    at = next;
    const problem = entryProblem(entry, limits);
    if (problem) {
      failures.push(problem);
      continue;
    }
    if (seen.has(entry.path)) failures.push(failure('archive-entry-duplicate', '', `The archive holds "${entry.path}" twice.`, entry.path));
    else if (seenCase.has(caseKey(entry.path))) {
      failures.push(failure('path-case-collision', '', `The archive holds "${entry.path}" and another file whose name differs only by case.`, entry.path));
    }
    seen.add(entry.path);
    seenCase.add(caseKey(entry.path));
    total += entry.size;
    if (total > limits.maxTotalBytes) {
      return { failures: [...failures, failure('archive-too-large', '', `The archive unpacks to more than ${limits.maxTotalBytes} bytes.`)], entries };
    }
    entries.push(entry);
  }
  if (at !== endAt) failures.push(failure('archive-invalid', '', 'The archive\'s directory holds more than its end record counts.'));
  return { failures, entries };
}

function entryProblem(entry, limits) {
  let path;
  try {
    path = NAME_DECODER.decode(entry.nameBytes);
  } catch {
    return failure('archive-invalid', '', 'An entry\'s name is not valid UTF-8.');
  }
  if (!(entry.flags & UTF8_FLAG) && /[^\x20-\x7e]/.test(path)) {
    return failure('archive-invalid', '', `The entry "${path}" has a name outside plain ASCII without the UTF-8 flag.`, path);
  }
  entry.path = path;
  if (entry.flags & ENCRYPTED_FLAG) return failure('archive-encrypted', '', `The entry "${path}" is encrypted.`, path);
  if (entry.flags & ~UTF8_FLAG) {
    return failure('archive-invalid', '', `The entry "${path}" uses ZIP features a package archive never needs (flags 0x${entry.flags.toString(16)}).`, path);
  }
  if (entry.method !== STORE && entry.method !== DEFLATE) {
    return failure('archive-method', '', `The entry "${path}" uses compression method ${entry.method}; only stored and deflated entries are read.`, path);
  }
  if (entry.needed > ZIP_VERSION || entry.extraLength || entry.commentLength) {
    return failure('archive-invalid', '', `The entry "${path}" carries extra fields, a comment or a newer ZIP version. Pack the package with the SDK's pack tool.`, path);
  }
  const kindProblem = entryTypeProblem(entry, path);
  if (kindProblem) return kindProblem;
  const bad = pathProblem(path);
  if (bad) return failure('path-invalid', '', `The archive entry "${path}" ${bad}.`, path);
  if (entry.size > limits.maxFileBytes) {
    return failure('archive-too-large', '', `The entry "${path}" unpacks to ${entry.size} bytes, over the limit of ${limits.maxFileBytes}.`, path);
  }
  if (entry.method === STORE && entry.compressed !== entry.size) {
    return failure('archive-entry-corrupt', '', `The stored entry "${path}" gives two different sizes.`, path);
  }
  return null;
}

function entryTypeProblem(entry, path) {
  const host = entry.madeBy >> 8;
  const type = host === MADE_BY_UNIX ? (entry.external >>> 16) & TYPE_MASK : 0;
  const folder = path.endsWith('/') || type === TYPE_FOLDER || (host === MADE_BY_DOS && entry.external & DOS_FOLDER);
  if (folder) return failure('archive-entry-not-file', '', `The entry "${path}" is a folder; a package archive lists files only.`, path);
  if (type === TYPE_LINK) return failure('archive-entry-not-file', '', `The entry "${path}" is a link; a package archive holds plain files only.`, path);
  if (type !== 0 && type !== TYPE_FILE) return failure('archive-entry-not-file', '', `The entry "${path}" is not a plain file.`, path);
  return null;
}

/** Every entry's local header matches its directory entry, and the entries' data fills the space before the directory exactly. */
function checkLayout(bytes, entries, directoryAt) {
  let expected = 0;
  for (const entry of [...entries].sort((a, b) => a.offset - b.offset)) {
    const name = entry.path;
    if (entry.offset !== expected) {
      return [failure('archive-invalid', '', `The entry "${name}" does not start where the one before it ends: the archive holds stray or shared data.`, name)];
    }
    const at = entry.offset;
    if (at + LOCAL_SIZE > directoryAt || bytes.readUInt32LE(at) !== LOCAL_SIGNATURE) {
      return [failure('archive-invalid', '', `The entry "${name}" has no file header where its directory entry points.`, name)];
    }
    const same = bytes.readUInt16LE(at + 4) === entry.needed && bytes.readUInt16LE(at + 6) === entry.flags
      && bytes.readUInt16LE(at + 8) === entry.method && bytes.readUInt16LE(at + 10) === entry.time
      && bytes.readUInt16LE(at + 12) === entry.date && bytes.readUInt32LE(at + 14) === entry.crc
      && bytes.readUInt32LE(at + 18) === entry.compressed && bytes.readUInt32LE(at + 22) === entry.size
      && bytes.readUInt16LE(at + 26) === entry.nameLength && bytes.readUInt16LE(at + 28) === 0;
    const nameAt = at + LOCAL_SIZE;
    if (!same || nameAt + entry.nameLength > directoryAt || !bytes.subarray(nameAt, nameAt + entry.nameLength).equals(entry.nameBytes)) {
      return [failure('archive-invalid', '', `The entry "${name}" has a file header that differs from its directory entry.`, name)];
    }
    entry.dataAt = nameAt + entry.nameLength;
    expected = entry.dataAt + entry.compressed;
    if (expected > directoryAt) return [failure('archive-invalid', '', `The entry "${name}" runs into the archive's directory.`, name)];
  }
  if (expected !== directoryAt) return [failure('archive-invalid', '', 'The archive holds bytes between its last file and its directory.')];
  return [];
}

function inflateAll(bytes, entries) {
  const out = [];
  for (const entry of entries) {
    const data = bytes.subarray(entry.dataAt, entry.dataAt + entry.compressed);
    let content;
    if (entry.method === STORE) content = Buffer.from(data);
    else {
      try {
        content = inflateRawSync(data, { maxOutputLength: Math.max(entry.size, 1) });
      } catch {
        return { failures: [corrupt(entry, 'does not inflate to the size its header gives')], entries: [] };
      }
    }
    if (content.length !== entry.size) return { failures: [corrupt(entry, 'unpacks to a different size than its header gives')], entries: [] };
    if (crc32(content) !== entry.crc) return { failures: [corrupt(entry, 'fails its CRC-32 check')], entries: [] };
    out.push({ path: entry.path, content });
  }
  return { failures: [], entries: out };
}

function corrupt(entry, reason) {
  return failure('archive-entry-corrupt', '', `The entry "${entry.path}" ${reason}.`, entry.path);
}
