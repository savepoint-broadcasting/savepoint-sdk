/**
 * A ZIP builder for tests only, with every header field open to change, so the tests can build the hostile archives the
 * reader must refuse. The real writer (zip.js) has no such hooks.
 */

import { deflateRawSync } from 'node:zlib';
import { crc32 } from '../zip.js';

/**
 * @typedef {object} RawEntry
 * @property {string} path
 * @property {Uint8Array|string} content
 * @property {Partial<{method: number, flags: number, needed: number, madeBy: number, external: number, crc: number,
 *   compressed: number, size: number, extra: Buffer, comment: Buffer, localName: string, body: Buffer,
 *   offset: number}>} [set] fields to force in place of the honest ones
 */

/**
 * Build a ZIP from raw entries.
 * @param {RawEntry[]} entries
 * @param {{count?: number, comment?: Buffer, before?: Buffer, between?: Buffer, after?: Buffer, directoryAt?: number}} [options]
 * @returns {Buffer}
 */
export function rawZip(entries, options = {}) {
  const parts = [];
  const central = [];
  let offset = 0;
  if (options.before) {
    parts.push(options.before);
    offset += options.before.length;
  }
  for (const entry of entries) {
    const set = entry.set ?? {};
    const data = Buffer.from(entry.content);
    const method = set.method ?? 8;
    const body = set.body ?? (method === 8 ? deflateRawSync(data) : data);
    const name = Buffer.from(entry.path, 'utf8');
    const localName = Buffer.from(set.localName ?? entry.path, 'utf8');
    const extra = set.extra ?? Buffer.alloc(0);
    const fields = {
      needed: set.needed ?? 20,
      flags: set.flags ?? 0x0800,
      method,
      crc: set.crc ?? crc32(data),
      compressed: set.compressed ?? body.length,
      size: set.size ?? data.length,
    };
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(fields.needed, 4);
    local.writeUInt16LE(fields.flags, 6);
    local.writeUInt16LE(fields.method, 8);
    local.writeUInt16LE(0x21, 12);
    local.writeUInt32LE(fields.crc, 14);
    local.writeUInt32LE(fields.compressed, 18);
    local.writeUInt32LE(fields.size, 22);
    local.writeUInt16LE(localName.length, 26);
    local.writeUInt16LE(extra.length, 28);
    const at = set.offset ?? offset;
    if (set.offset === undefined) {
      parts.push(local, localName, extra, body);
      offset += 30 + localName.length + extra.length + body.length;
    }
    const comment = set.comment ?? Buffer.alloc(0);
    const record = Buffer.alloc(46);
    record.writeUInt32LE(0x02014b50, 0);
    record.writeUInt16LE(set.madeBy ?? ((3 << 8) | 20), 4);
    record.writeUInt16LE(fields.needed, 6);
    record.writeUInt16LE(fields.flags, 8);
    record.writeUInt16LE(fields.method, 10);
    record.writeUInt16LE(0x21, 14);
    record.writeUInt32LE(fields.crc, 16);
    record.writeUInt32LE(fields.compressed, 20);
    record.writeUInt32LE(fields.size, 24);
    record.writeUInt16LE(name.length, 28);
    record.writeUInt16LE(extra.length, 30);
    record.writeUInt16LE(comment.length, 32);
    record.writeUInt32LE((set.external ?? (0o100644 << 16)) >>> 0, 38);
    record.writeUInt32LE(at, 42);
    central.push(record, name, extra, comment);
  }
  if (options.between) {
    parts.push(options.between);
    offset += options.between.length;
  }
  const directory = Buffer.concat(central);
  const count = options.count ?? entries.length;
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(count, 8);
  end.writeUInt16LE(count, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(options.directoryAt ?? offset, 16);
  const comment = options.comment ?? Buffer.alloc(0);
  end.writeUInt16LE(comment.length, 20);
  return Buffer.concat([...parts, directory, end, comment, options.after ?? Buffer.alloc(0)]);
}
