// Markdown toolbar.
import { $ } from "../../core/dom.js";

/* markdown toolbar */
export const edTa = () => $("edMd");
/** Tells the editor that the text was changed by a toolbar button (sends `input`, so the preview and the unsaved mark update) and puts the cursor back in the text box. */
export function touchedInput() { edTa().dispatchEvent(new Event("input")); edTa().focus(); }
/**
 * Wraps the selected text in markers (bold, italic, code …); with no selection it inserts the placeholder, selected, ready to be typed over.
 * @param {string} a Text before the selection, such as `"**"`.
 * @param {string} b Text after it.
 * @param {string} ph Placeholder when nothing is selected.
 * @example
 * wrapSel("**", "**", "bold");   // "text" selected → "**text**"
 */
export function wrapSel(a, b, ph) {
  const t = edTa(), s = t.selectionStart, e = t.selectionEnd, sel = t.value.slice(s, e) || ph;
  t.setRangeText(a + sel + b, s, e, "end");
  t.setSelectionRange(s + a.length, s + a.length + sel.length);
  touchedInput();
}
/**
 * Adds a prefix to every selected line (headings, lists, quotes, tasks); when all of them already have it, removes it instead. A heading prefix replaces another heading level.
 * @param {string} p The prefix, such as `"## "` or `"- "`.
 */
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
/** Inserts `[text](https://)`, using the selected text as the link text, with the address selected so it can be typed over. */
export function insertLink() {
  const t = edTa(), s = t.selectionStart, e = t.selectionEnd, sel = t.value.slice(s, e) || "link text";
  t.setRangeText(`[${sel}](https://)`, s, e, "end");
  const u = s + sel.length + 3;
  t.setSelectionRange(u, u + 8);
  touchedInput();
}
