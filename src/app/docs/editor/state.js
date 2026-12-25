// Editor state.
import { $ } from "../../core/dom.js";
import { composeDoc } from "../meta.js";

export const ed = { open: false, name: null, isNew: false, mode: "md", meta: {}, kind: "frontmatter", head: "", gap: "\n",
  propsTouched: false, original: "", dirty: false, preview: false, place: null, savedAt: 0 };
export function composeText() {
  if (ed.mode === "raw") return $("edRaw").value;
  const body = $("edMd").value;
  if (!ed.propsTouched && ed.head) return ed.head + ed.gap + body;   // untouched properties keep their exact formatting
  return composeDoc(ed.meta, body, ed.kind || "frontmatter");
}
export function markDirty() {
  ed.dirty = composeText() !== ed.original;
  $("edState").textContent = ed.dirty ? "● Unsaved" : ed.savedAt ? "Saved ✓" : "";
  $("edSave").disabled = !ed.dirty;
  $("tabDoc").classList.toggle("dirty", ed.open && ed.dirty);
}
