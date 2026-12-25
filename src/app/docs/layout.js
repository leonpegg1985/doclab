// Groups and placement of pages in the document tree.
import { putMeta } from "../db/idb.js";
import { parseDoc } from "./meta.js";
import { state } from "../state.js";

/* TREE-PURE-START */
state.layout = { groups: [], assign: {}, folders: [] };
export const uid = () => (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36));
export const norm = p => (p || "").split("/").map(s => s.trim()).filter(Boolean).join("/");
export const joinP = (a, b) => norm((a ? a + "/" : "") + b);
export const parentOf = p => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
export const lastSeg = p => p.split("/").pop();
export const groupIds = () => new Set(state.layout.groups.map(g => g.id));
export const gOf = (d, ids) => { const g = state.layout.assign[d.name]?.g; return g && ids.has(g) ? g : null; };
export const vpOf = d => norm(state.layout.assign[d.name]?.path ?? d.name) || d.name;
export const metaOf = d => (d._meta !== undefined ? d._meta : (d._meta = /^\uFEFF?(---|```ya?ml)/.test(d.text) ? parseDoc(d.text).meta : null));
export const labelOf = (d, seg) => {
  const mt = metaOf(d)?.title;
  return state.layout.assign[d.name]?.title || (typeof mt === "string" && mt.trim()) || d.title ||
    (d._h ??= (d.text.match(/^#\s+(.+)$/m)?.[1]?.trim() || "")) ||
    seg.replace(/\.(md|markdown|txt)$/i, "");
};
export function setPlace(d, gid, path) {
  const a = (state.layout.assign[d.name] ||= {});
  a.g = gid || null;
  a.path = path;
}
function ensureGroup(name) {
  let g = state.layout.groups.find(x => x.name === name);
  if (!g) { g = { id: uid(), name }; state.layout.groups.push(g); }
  return g.id;
}
export function autoAssign(arr, groupName) {
  const gid = ensureGroup(groupName);
  for (const d of arr) if (!state.layout.assign[d.name]) state.layout.assign[d.name] = { g: gid };
  saveLayout();
}
/* TREE-PURE-END */

let saveT, layoutDirty = false;
const writeLayout = () => { layoutDirty = false; return putMeta({ key: "layout", groups: state.layout.groups, assign: state.layout.assign, folders: state.layout.folders }); };
export function saveLayout() {
  layoutDirty = true;
  clearTimeout(saveT);
  saveT = setTimeout(writeLayout, 250);
}
// writes a pending layout change now, so a reload from the database never overwrites it
export const flushLayout = () => { clearTimeout(saveT); return layoutDirty ? writeLayout() : Promise.resolve(); };
