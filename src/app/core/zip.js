// Minimal zip reader (stored + deflate) built on DecompressionStream, so no library is needed offline.
const MAX_FILES = 500, MAX_TOTAL = 50 * 1024 * 1024;
const td = new TextDecoder();
let CRC;

function crc32(buf) {
  if (!CRC) {
    CRC = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; CRC[n] = c >>> 0; }
  }
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

async function inflateRaw(bytes, limit) {
  const reader = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const chunks = []; let n = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    n += value.length;
    if (n > limit) { await reader.cancel(); throw new Error("A zip entry is larger than its declared size."); }
    chunks.push(value);
  }
  const out = new Uint8Array(n); let o = 0;
  for (const c of chunks) { out.set(c, o); o += c.length; }
  return out;
}

/**
 * Reads a zip file (stored or deflated entries) in memory, with safety limits for files that come from outside.
 * It refuses encrypted and ZIP64 archives, unsafe names (`..`, absolute paths, backslashes), more than `maxFiles` entries, more than `maxTotal` bytes unpacked,
 * and entries whose size or CRC-32 checksum does not match. Folder entries, `__MACOSX/` and `.DS_Store` are skipped.
 * @param {ArrayBuffer | Uint8Array} input The zip bytes.
 * @param {{ maxFiles?: number, maxTotal?: number }} [limits] Defaults: 500 files, 50 MB.
 * @returns {Promise<Map<string, Uint8Array>>} File path to contents.
 * @throws {Error} With a message fit to show the user, such as `"Not a valid zip file."`.
 * @example
 * const files = await readZip(await file.arrayBuffer());
 * const manifest = JSON.parse(new TextDecoder().decode(files.get("manifest.json")));
 */
export async function readZip(input, { maxFiles = MAX_FILES, maxTotal = MAX_TOTAL } = {}) {
  const buf = input instanceof Uint8Array ? input : new Uint8Array(input);
  const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
  try {
    let eocd = -1;
    for (let i = buf.length - 22; i >= Math.max(0, buf.length - 22 - 65535); i--)
      if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
    if (eocd < 0) throw new Error("Not a valid zip file.");
    const count = dv.getUint16(eocd + 10, true), cdOff = dv.getUint32(eocd + 16, true);
    if (count === 0xFFFF || cdOff === 0xFFFFFFFF) throw new Error("ZIP64 archives are not supported.");
    if (count > maxFiles) throw new Error(`Too many files in zip (max ${maxFiles}).`);

    const out = new Map();
    let total = 0, p = cdOff;
    for (let i = 0; i < count; i++) {
      if (dv.getUint32(p, true) !== 0x02014b50) throw new Error("Corrupt zip directory.");
      const flags = dv.getUint16(p + 8, true), method = dv.getUint16(p + 10, true);
      const crc = dv.getUint32(p + 16, true), csize = dv.getUint32(p + 20, true), usize = dv.getUint32(p + 24, true);
      const nlen = dv.getUint16(p + 28, true), xlen = dv.getUint16(p + 30, true), clen = dv.getUint16(p + 32, true);
      const lho = dv.getUint32(p + 42, true);
      const name = td.decode(buf.subarray(p + 46, p + 46 + nlen));
      p += 46 + nlen + xlen + clen;

      if (name.endsWith("/") || name.startsWith("__MACOSX/") || name.split("/").pop() === ".DS_Store") continue;
      if (name.includes("..") || name.startsWith("/") || name.includes("\\")) throw new Error(`Unsafe file name in zip: ${name}`);
      if (flags & 1) throw new Error("Encrypted zips are not supported.");
      total += usize;
      if (total > maxTotal) throw new Error("The zip is too large when unpacked.");
      if (dv.getUint32(lho, true) !== 0x04034b50) throw new Error("Corrupt zip entry.");

      const start = lho + 30 + dv.getUint16(lho + 26, true) + dv.getUint16(lho + 28, true);
      const raw = buf.subarray(start, start + csize);
      let data;
      if (method === 0) data = raw.slice();
      else if (method === 8) data = await inflateRaw(raw, usize);
      else throw new Error(`Unsupported compression method ${method} for ${name}.`);
      if (data.length !== usize) throw new Error(`Size mismatch for ${name}.`);
      if (crc32(data) !== crc) throw new Error(`Checksum mismatch for ${name}.`);
      out.set(name, data);
    }
    return out;
  } catch (e) {
    if (e instanceof RangeError) throw new Error("Corrupt zip file.");
    throw e;
  }
}


// Writes an uncompressed (stored) zip. entries: [[path, string | Uint8Array], ...]
/**
 * Writes a zip file with the entries stored uncompressed (nothing to inflate when reading it back, and good enough for text exports).
 * @param {Array<[string, string | Uint8Array]>} entries `[path, contents]` pairs; strings are written as UTF-8.
 * @returns {Uint8Array} The zip bytes. Wrap them in a `Blob` to download.
 * @example
 * const bytes = writeZip([["notes/a.md", "# A"], ["data.bin", new Uint8Array([1, 2])]]);
 * const files = await readZip(bytes);   // Map { "notes/a.md" => …, "data.bin" => … }
 */
export function writeZip(entries) {
  const enc = new TextEncoder();
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const parts = [], central = [];
  let offset = 0;
  for (const [name, content] of entries) {
    const nameB = enc.encode(name), data = typeof content === "string" ? enc.encode(content) : content, crc = crc32(data);
    const lh = new DataView(new ArrayBuffer(30));
    lh.setUint32(0, 0x04034b50, true); lh.setUint16(4, 20, true); lh.setUint16(6, 0x0800, true); lh.setUint16(8, 0, true);
    lh.setUint16(10, time, true); lh.setUint16(12, date, true); lh.setUint32(14, crc, true);
    lh.setUint32(18, data.length, true); lh.setUint32(22, data.length, true); lh.setUint16(26, nameB.length, true);
    parts.push(new Uint8Array(lh.buffer), nameB, data);
    const ch = new DataView(new ArrayBuffer(46));
    ch.setUint32(0, 0x02014b50, true); ch.setUint16(4, 20, true); ch.setUint16(6, 20, true); ch.setUint16(8, 0x0800, true);
    ch.setUint16(12, time, true); ch.setUint16(14, date, true); ch.setUint32(16, crc, true);
    ch.setUint32(20, data.length, true); ch.setUint32(24, data.length, true); ch.setUint16(28, nameB.length, true);
    ch.setUint32(42, offset, true);
    central.push(new Uint8Array(ch.buffer), nameB);
    offset += 30 + nameB.length + data.length;
  }
  const cdSize = central.reduce((a, c) => a + c.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, entries.length, true); end.setUint16(10, entries.length, true);
  end.setUint32(12, cdSize, true); end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((a, c) => a + c.length, 0));
  let o = 0;
  for (const c of all) { out.set(c, o); o += c.length; }
  return out;
}
