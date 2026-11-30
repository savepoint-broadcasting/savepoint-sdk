/**
 * @module image-info
 * Reads the type and pixel size of a PNG or JPEG from its first bytes, so the validator can check that an image's
 * content matches its extension and stays inside the pixel limit. Pure byte reading: nothing is decoded or drawn.
 */

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_SOF = new Set([0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf]);
const JPEG_STANDALONE = new Set([0x01, 0xd0, 0xd1, 0xd2, 0xd3, 0xd4, 0xd5, 0xd6, 0xd7, 0xd8]);

/**
 * Identify an image and read its size.
 * @param {Uint8Array} bytes
 * @returns {{type: 'png'|'jpeg', width: number, height: number}|null} null when the bytes are neither, or truncated
 */
export function readImageInfo(bytes) {
  if (!(bytes instanceof Uint8Array)) return null;
  if (startsWith(bytes, PNG_SIGNATURE)) return readPng(bytes);
  if (bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return readJpeg(bytes);
  return null;
}

function startsWith(bytes, prefix) {
  return bytes.length >= prefix.length && prefix.every((byte, i) => bytes[i] === byte);
}

function readPng(bytes) {
  if (bytes.length < 24) return null;
  const isIhdr = bytes[12] === 0x49 && bytes[13] === 0x48 && bytes[14] === 0x44 && bytes[15] === 0x52;
  if (!isIhdr) return null;
  const width = uint32(bytes, 16);
  const height = uint32(bytes, 20);
  return width > 0 && height > 0 ? { type: 'png', width, height } : null;
}

function readJpeg(bytes) {
  let pos = 2;
  while (pos + 3 < bytes.length) {
    if (bytes[pos] !== 0xff) return null;
    const marker = bytes[pos + 1];
    if (marker === 0xff) {
      pos += 1;
      continue;
    }
    if (JPEG_STANDALONE.has(marker)) {
      pos += 2;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) return null;
    const length = uint16(bytes, pos + 2);
    if (length < 2) return null;
    if (JPEG_SOF.has(marker)) {
      if (pos + 9 > bytes.length) return null;
      const height = uint16(bytes, pos + 5);
      const width = uint16(bytes, pos + 7);
      return width > 0 && height > 0 ? { type: 'jpeg', width, height } : null;
    }
    pos += 2 + length;
  }
  return null;
}

function uint16(bytes, at) {
  return (bytes[at] << 8) | bytes[at + 1];
}

function uint32(bytes, at) {
  return ((bytes[at] << 24) >>> 0) + (bytes[at + 1] << 16) + (bytes[at + 2] << 8) + bytes[at + 3];
}
