// Splits pages into chunks for search.

export const INDEX_VERSION = 1;   // bump when tok() or chunk() logic changes
export const tok = s => s.toLowerCase().match(/[a-z0-9_]{2,}/g) || [];
export function hashStr(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + ":" + s.length;
}
export const docVer = d => d.ver || (d.ver = hashStr(d.text));
export function chunk(doc) {
  const out = [];
  let heading = doc.name, start = 0, pos = 0;
  const flush = end => {
    if (doc.text.slice(start, end).trim()) out.push({ heading, start, end });
    start = end;
  };
  for (const line of doc.text.split("\n")) {
    if (/^#{1,4}\s/.test(line)) { flush(pos); heading = line.replace(/^#+\s*/, ""); }
    pos += line.length + 1;
    if (pos - start > 1200) flush(pos);
  }
  flush(doc.text.length);
  return out;
}
