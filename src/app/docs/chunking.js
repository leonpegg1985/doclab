// Splits pages into chunks for search.

/** The version of the search index format. Raise it when `tok` or `chunk` change, so stored indexes are rebuilt. */
export const INDEX_VERSION = 1;   // bump when tok() or chunk() logic changes
/**
 * Splits text into search words: lower case letters, digits and `_`, at least 2 characters.
 * @param {string} s
 * @returns {string[]}
 * @example
 * tok("Hello, World_2 a");   // ["hello", "world_2"]
 */
export const tok = s => s.toLowerCase().match(/[a-z0-9_]{2,}/g) || [];
/**
 * A short fingerprint of a text (FNV-1a hash plus the length, in base 36), used to notice that a page changed. Not a secure hash.
 * @param {string} s
 * @returns {string}
 * @example
 * hashStr("abc");   // "7aigaz:3"
 */
export function hashStr(s) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36) + ":" + s.length;
}
/** A page's version: its stored `ver`, or a fingerprint of its text (remembered on the page). */
export const docVer = d => d.ver || (d.ver = hashStr(d.text));
/**
 * Cuts a page into the pieces that are searched and quoted: a new piece starts at every heading (levels 1 to 4) and when a piece passes about 1200 characters.
 * @param {{ name: string, text: string }} doc
 * @returns {Array<{ heading: string, start: number, end: number }>} Character ranges of `doc.text`; `heading` starts as the page name until the first heading.
 * @example
 * chunk({ name: "p", text: "# A\nintro\n## B\ntext\n" });
 * // [{ heading: "A", start: 0, end: 10 }, { heading: "B", start: 10, end: 20 }]
 */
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
