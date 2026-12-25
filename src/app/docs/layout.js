// Groups and placement of pages in the document tree.
import { putMeta } from "../db/idb.js";
import { parseDoc } from "./meta.js";
import { state } from "../state.js";

/* TREE-PURE-START */
/**
 * `state.layout` is how pages are arranged in the document tree, kept apart from the pages themselves:
 * `groups` (`{ id, name }`, the top-level sections), `assign` (page name → `{ g: group id, path?: where it sits in the tree, title?: a title chosen by the user }`)
 * and `folders` (empty folders the user made). It is stored with `saveLayout()`.
 */
state.layout = { groups: [], assign: {}, folders: [] };
/** A unique id for a group, chat or project (a UUID where the browser has one). */
export const uid = () => (globalThis.crypto?.randomUUID?.() || Math.random().toString(36).slice(2) + Date.now().toString(36));
/**
 * Cleans a tree path: trims every part, drops empty ones and joins with single `/`.
 * @param {string} p
 * @returns {string}
 * @example
 * norm(" guides // intro ");   // "guides/intro"
 */
export const norm = p => (p || "").split("/").map(s => s.trim()).filter(Boolean).join("/");
/**
 * Joins two path parts, either of which may be empty.
 * @param {string} a
 * @param {string} b
 * @returns {string}
 * @example
 * joinP("guides", "intro");   // "guides/intro"
 * joinP("", "intro");         // "intro"
 */
export const joinP = (a, b) => norm((a ? a + "/" : "") + b);
/**
 * The folder a path is in (`""` for the top level).
 * @param {string} p
 * @returns {string}
 * @example
 * parentOf("guides/setup/intro");   // "guides/setup"
 */
export const parentOf = p => (p.includes("/") ? p.slice(0, p.lastIndexOf("/")) : "");
/**
 * The last part of a path: a page's own name.
 * @param {string} p
 * @returns {string}
 * @example
 * lastSeg("guides/setup/intro");   // "intro"
 */
export const lastSeg = p => p.split("/").pop();
/** The ids of all groups, as a Set (so a page assigned to a group that was deleted can be told from one that is not). */
export const groupIds = () => new Set(state.layout.groups.map(g => g.id));
/**
 * The group a page is in.
 * @param {{ name: string }} d The page.
 * @param {Set<string>} ids The existing group ids (`groupIds()`).
 * @returns {string | null} The group id, or `null` when it has none or its group no longer exists.
 */
export const gOf = (d, ids) => { const g = state.layout.assign[d.name]?.g; return g && ids.has(g) ? g : null; };
/**
 * A page's place in the tree (its "virtual path"): the path the user moved it to, or its own name.
 * @param {{ name: string }} d
 * @returns {string}
 */
export const vpOf = d => norm(state.layout.assign[d.name]?.path ?? d.name) || d.name;
/**
 * A page's properties, parsed once and remembered on the page object (`d._meta`).
 * @param {{ text: string, _meta?: object | null }} d
 * @returns {object | null} The properties, or `null` when there are none or they are invalid.
 */
export const metaOf = d => (d._meta !== undefined ? d._meta : (d._meta = /^\uFEFF?(---|```ya?ml)/.test(d.text) ? parseDoc(d.text).meta : null));
/**
 * What the tree shows for a page, taking the first that exists: a title chosen in the tree, the `title` property, the stored title, the first `# heading`, the file name without `.md`.
 * @param {object} d The page.
 * @param {string} seg The last part of its path, the final fallback.
 * @returns {string}
 */
export const labelOf = (d, seg) => {
  const mt = metaOf(d)?.title;
  return state.layout.assign[d.name]?.title || (typeof mt === "string" && mt.trim()) || d.title ||
    (d._h ??= (d.text.match(/^#\s+(.+)$/m)?.[1]?.trim() || "")) ||
    seg.replace(/\.(md|markdown|txt)$/i, "");
};
/**
 * Moves a page in the tree. Call `saveLayout()` afterwards.
 * @param {{ name: string }} d
 * @param {string | null} gid The group, or `null` for none.
 * @param {string} path Where it sits, as for `vpOf`.
 */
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
/**
 * Puts pages that have no place yet into a group, which is made if it does not exist (used when files are imported). Pages already placed stay where they are.
 * @param {Array<{ name: string }>} arr
 * @param {string} groupName
 */
export function autoAssign(arr, groupName) {
  const gid = ensureGroup(groupName);
  for (const d of arr) if (!state.layout.assign[d.name]) state.layout.assign[d.name] = { g: gid };
  saveLayout();
}
/* TREE-PURE-END */

let saveT, layoutDirty = false;
const writeLayout = () => { layoutDirty = false; return putMeta({ key: "layout", groups: state.layout.groups, assign: state.layout.assign, folders: state.layout.folders }); };
/** Stores the layout in the database a quarter of a second after the last change, so a burst of moves is written once. */
export function saveLayout() {
  layoutDirty = true;
  clearTimeout(saveT);
  saveT = setTimeout(writeLayout, 250);
}
// writes a pending layout change now, so a reload from the database never overwrites it
/**
 * Writes a pending layout change now. Call it before reloading anything from the database, so the reload cannot overwrite a change that was not stored yet.
 * @returns {Promise<void>}
 */
export const flushLayout = () => { clearTimeout(saveT); return layoutDirty ? writeLayout() : Promise.resolve(); };
