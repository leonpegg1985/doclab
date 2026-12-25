// Markdown toolbar.
import { $ } from "../../core/dom.js";

/* markdown toolbar */
export const edTa = () => $("edMd");
export function touchedInput() { edTa().dispatchEvent(new Event("input")); edTa().focus(); }
export function wrapSel(a, b, ph) {
  const t = edTa(), s = t.selectionStart, e = t.selectionEnd, sel = t.value.slice(s, e) || ph;
  t.setRangeText(a + sel + b, s, e, "end");
  t.setSelectionRange(s + a.length, s + a.length + sel.length);
  touchedInput();
}
export function prefixLines(p) {
  const t = edTa(), v = t.value;
  const start = v.lastIndexOf("\n", t.selectionStart - 1) + 1;
  let end = v.indexOf("\n", t.selectionEnd); if (end < 0) end = v.length;
  const lines = v.slice(start, end).split("\n");
  const all = lines.every(l => l.startsWith(p));
  const out = lines.map(l => (all ? l.slice(p.length) : p + (p.startsWith("#") ? l.replace(/^#{1,6}\s+/, "") : l))).join("\n");
  t.setRangeText(out, start, end, "select");
  touchedInput();
}
export function insertLink() {
  const t = edTa(), s = t.selectionStart, e = t.selectionEnd, sel = t.value.slice(s, e) || "link text";
  t.setRangeText(`[${sel}](https://)`, s, e, "end");
  const u = s + sel.length + 3;
  t.setSelectionRange(u, u + 8);
  touchedInput();
}
