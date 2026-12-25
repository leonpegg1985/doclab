// Editor state.
import { $ } from "../../core/dom.js";
import { composeDoc } from "../meta.js";

/**
 * The editor's state. `open`, `name`, `isNew` and `place` (where a new page goes in the tree); `mode` (`"md"` or `"raw"`); `meta`, `kind`, `head` and `gap` (the page's properties
 * and the exact text of their block); `propsTouched` (the properties were edited, so the block is written again instead of kept byte for byte); `original` (the text last saved),
 * `dirty`, `savedAt`, `preview`.
 */
export const ed = { open: false, name: null, isNew: false, mode: "md", meta: {}, kind: "frontmatter", head: "", gap: "\n",
  propsTouched: false, original: "", dirty: false, preview: false, place: null, savedAt: 0 };
/** The page text as it would be saved now: the raw editor's text, or the properties block (as it was, unless edited) followed by the Markdown text. */
export function composeText() {
  if (ed.mode === "raw") return $("edRaw").value;
  const body = $("edMd").value;
  if (!ed.propsTouched && ed.head) return ed.head + ed.gap + body;   // untouched properties keep their exact formatting
  return composeDoc(ed.meta, body, ed.kind || "frontmatter");
}
/** Compares the page with the last saved text and updates the "Unsaved" mark, the Save button and the page tab. Call it after any edit. */
export function markDirty() {
  ed.dirty = composeText() !== ed.original;
  $("edState").textContent = ed.dirty ? "● Unsaved" : ed.savedAt ? "Saved ✓" : "";
  $("edSave").disabled = !ed.dirty;
  $("tabDoc").classList.toggle("dirty", ed.open && ed.dirty);
}
