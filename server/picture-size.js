// How large a picture is and of what kind, from its first bytes, before anything unpacks it: a file of a few hundred KB can say it is 30,000 by 30,000, and would take the memory of the
// whole server. Only the kinds that are pixels: an SVG is a document of its own and is none of them.

const ascii = (bytes, from, to) => bytes.toString('latin1', from, to);

function jpeg(bytes) {
  let at = 2;
  while (at + 9 < bytes.length) {
    if (bytes[at] !== 0xff) { at += 1; continue; }
    const mark = bytes[at + 1];
    if (mark === 0xff) { at += 1; continue; }
    if (mark >= 0xc0 && mark <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(mark)) return { height: bytes.readUInt16BE(at + 5), width: bytes.readUInt16BE(at + 7) };
    at += mark >= 0xd0 && mark <= 0xd9 ? 2 : 2 + bytes.readUInt16BE(at + 2);
  }
  return null;
}

function webp(bytes) {
  const kind = ascii(bytes, 12, 16);
  if (kind === 'VP8X') return { width: bytes.readUIntLE(24, 3) + 1, height: bytes.readUIntLE(27, 3) + 1 };
  if (kind === 'VP8 ') return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
  if (kind === 'VP8L') { const bits = bytes.readUInt32LE(21); return { width: (bits & 0x3fff) + 1, height: ((bits >>> 14) & 0x3fff) + 1 }; }
  return null;
}

// Every size an AVIF names (the picture, its clear places, a small copy): the largest counts.
function avif(bytes) {
  let found = null;
  for (let at = bytes.indexOf('ispe', 0, 'latin1'); at > 0 && at + 16 <= bytes.length; at = bytes.indexOf('ispe', at + 4, 'latin1')) {
    const [width, height] = [bytes.readUInt32BE(at + 8), bytes.readUInt32BE(at + 12)];
    if (!found || width * height > found.width * found.height) found = { width, height };
  }
  return found;
}

/** `{ type, width, height }` of the bytes of a png, jpeg, gif, webp or avif; null for anything else or when it cannot be read. */
export function pictureSize(input) {
  const bytes = Buffer.from(input.buffer, input.byteOffset, input.byteLength);
  if (bytes.length < 32) return null;
  let type = '';
  let size = null;
  try {
    if (bytes.readUInt32BE(0) === 0x89504e47) { type = 'image/png'; size = { width: bytes.readUInt32BE(16), height: bytes.readUInt32BE(20) }; }
    else if (bytes.readUInt16BE(0) === 0xffd8) { type = 'image/jpeg'; size = jpeg(bytes); }
    else if (ascii(bytes, 0, 4) === 'GIF8') { type = 'image/gif'; size = { width: bytes.readUInt16LE(6), height: bytes.readUInt16LE(8) }; }
    else if (ascii(bytes, 0, 4) === 'RIFF' && ascii(bytes, 8, 12) === 'WEBP') { type = 'image/webp'; size = webp(bytes); }
    else if (ascii(bytes, 4, 8) === 'ftyp' && /avi[fs]/.test(ascii(bytes, 8, 32))) { type = 'image/avif'; size = avif(bytes); }
  } catch { return null; }
  return size?.width > 0 && size?.height > 0 ? { type, ...size } : null;
}
