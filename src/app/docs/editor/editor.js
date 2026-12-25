// The page editor.
import { $ } from "../../core/dom.js";
import { hooks } from "../../core/hooks.js";
import { DOMPurify, marked } from "../../core/libs.js";
import { putDoc } from "../../db/idb.js";
import { hashStr } from "../chunking.js";
import { renderPropForm } from "./properties.js";
import { composeText, ed, markDirty } from "./state.js";
import { labelOf, lastSeg, saveLayout } from "../layout.js";
import { refresh } from "../library.js";
import { parseDoc } from "../meta.js";
import { show } from "../viewer.js";
import { state } from "../../state.js";
import { showBanner } from "../../ui/banner.js";
import { ask } from "../../ui/dialogs.js";
import { closeDrawers } from "../../ui/drawers.js";
import { applyView, setView } from "../../ui/views.js";

/* preview + raw status */
let prevT;
/** Redraws the preview 120 ms after the last change (so typing is not slowed down), when the preview is on. */
export function updatePreview() {
  if (!ed.preview) return;
  clearTimeout(prevT);
  prevT = setTimeout(() => { $("edPreview").innerHTML = DOMPurify.sanitize(marked.parse($("edMd").value)); }, 120);
}
/**
 * Shows or hides the Markdown preview. On a narrow screen the preview replaces the text box; on a wide one they sit side by side.
 * @param {boolean} on
 */
export function setPreview(on) {
  ed.preview = on;
  $("edPreview").hidden = !on;
  $("edPreviewBtn").classList.toggle("on", on);
  $("edMd").hidden = on && matchMedia("(max-width: 899px)").matches;
  if (on) { $("edPreview").innerHTML = DOMPurify.sanitize(marked.parse($("edMd").value)); }
}
/** Under the raw editor: "Properties OK · N keys", "No properties block", or the line and message of a YAML error. */
export function updateRawState() {
  const p = parseDoc($("edRaw").value), s = $("edYamlState");
  s.classList.toggle("perr", !!p.error);
  s.textContent = !p.kind ? "No properties block" : p.error ? `⚠ Properties, line ${p.error.line}: ${p.error.message}` : `Properties OK · ${Object.keys(p.meta).length} keys`;
}
/* modes */
export function setMode(mode, initial = false) {
  if (!initial && mode === ed.mode) return true;
  if (mode === "raw" && !initial) $("edRaw").value = composeText();
  if (mode === "md" && !initial) {
    const text = $("edRaw").value, p = parseDoc(text);
    if (p.error) { showBanner({ level: "warn", title: "Fix the properties first", message: `Line ${p.error.line}: ${p.error.message}`, timeout: 6000 }); return false; }
    ed.meta = p.meta ? structuredClone(p.meta) : {};
    ed.kind = p.kind || "frontmatter"; ed.head = p.kind ? p.head : ""; ed.gap = p.gap; ed.propsTouched = false;
    $("edMd").value = p.kind ? p.body : text;
    renderPropForm(); updatePreview();
  }
  ed.mode = mode;
  $("edMdPane").hidden = mode !== "md";
  $("edRawPane").hidden = mode !== "raw";
  $("edModeMd").classList.toggle("on", mode === "md");
  $("edModeRaw").classList.toggle("on", mode === "raw");
  $("edPreviewBtn").hidden = mode !== "md";
  if (mode === "raw") updateRawState();
  markDirty();
  return true;
}
/* open / save / close */
export function openEditor(name, opts = {}) {
  const d = state.byName.get(name);
  if (!d && !opts.isNew) return;
  const text = opts.text ?? d.text, p = parseDoc(text);
  Object.assign(ed, { open: true, name, isNew: !!opts.isNew, place: opts.place || null, original: opts.isNew ? "" : text,
    propsTouched: false, savedAt: 0, kind: p.kind || "frontmatter", head: p.kind ? p.head : "", gap: p.gap });
  ed.meta = p.meta ? structuredClone(p.meta) : {};
  $("edMd").value = p.kind ? p.body : text;
  $("edRaw").value = text;
  $("edTitle").textContent = (opts.isNew ? "New page · " : "") + (d ? labelOf(d, lastSeg(name)) : lastSeg(name));
  setView("doc");
  closeDrawers();
  $("edProps").open = innerWidth > 700;
  setPreview(false);
  setMode(p.error ? "raw" : "md", true);
  if (p.error) showBanner({ level: "warn", title: "Properties have errors", message: `Line ${p.error.line}: ${p.error.message}. Opened in Raw mode.`, timeout: 8000 });
  renderPropForm();
  markDirty();
  (ed.mode === "md" ? $("edMd") : $("edRaw")).focus();
}
/**
 * Saves the page being edited: asks first when the properties are invalid YAML; lets extensions change the page (`doc:beforeSave`, source `"edit"`); a `title` property
 * becomes the page's title; a new page takes its chosen place in the tree. Then it reloads the library, announces `doc:saved` and marks the editor clean.
 * @returns {Promise<boolean>} `false` when the user cancelled or an extension rejected the page.
 */
export async function saveEditor() {
  const text = composeText(), p = parseDoc(text);
  if (p.error && !(await ask({ title: "Save with invalid properties?", message: `Line ${p.error.line}: ${p.error.message}`, ok: "Save anyway", danger: true }))) return false;
  const prev = state.byName.get(ed.name);
  const { _h, _meta, ...clean } = prev || { name: ed.name, source: "user" };
  let rec = { ...clean, name: ed.name, text };
  if (typeof p.meta?.title === "string" && p.meta.title.trim()) rec.title = p.meta.title.trim();
  rec = await hooks.filter("doc:beforeSave", rec, { source: "edit" });
  if (!rec) return false;
  await putDoc({ ...rec, ver: hashStr(rec.text) });
  if (ed.isNew && ed.place) { state.layout.assign[ed.name] = { g: ed.place.gid || null, path: ed.place.path }; saveLayout(); }
  ed.original = text; ed.isNew = false; ed.savedAt = Date.now();
  await refresh();
  $("edTitle").textContent = labelOf(state.byName.get(ed.name), lastSeg(ed.name));
  hooks.emit("doc:saved", { name: ed.name });
  markDirty();
  return true;
}
/**
 * Leaves the editor state, asking "Discard unsaved changes?" when there are any. Call it before showing another page or closing the editor.
 * @returns {Promise<boolean>} `true` when it is fine to go on.
 */
export async function leaveEditor() {
  if (!ed.open) return true;
  if (ed.dirty && !(await ask({ title: "Discard unsaved changes?", message: "Your edits to this page have not been saved.", ok: "Discard", danger: true }))) return false;
  ed.open = false; ed.dirty = false;
  return true;
}
/** Closes the editor (after `leaveEditor` agrees) and shows the page again if it exists. */
export async function closeEditor() {
  if (!(await leaveEditor())) return;
  applyView();
  if (state.byName.has(ed.name)) show(ed.name);
}
