// Builds the document tree.
import { tok } from "./chunking.js";
import { graphHitsFor } from "./graph-build.js";
import { gOf, groupIds, joinP, labelOf, lastSeg, metaOf, norm, parentOf, setPlace, vpOf } from "./layout.js";
import { listOf, tagsOf } from "./meta.js";
import { state } from "../state.js";

/**
 * Builds the document tree from the pages and the layout: one root per group (plus "Ungrouped"), folders from each page's path, and the pages as leaves.
 * Two pages with the same place get a short suffix from their names so neither is lost. Every node gets a `count` of the pages under it.
 * @param {Array<object>} list The pages to show (all of them, or the search results).
 * @param {boolean} withFolders Also add the empty folders the user made (leave them out while searching).
 * @returns {Map<string | null, object>} Group id to root node `{ seg, path, gid, children: Map, doc, count, name }`.
 */
export function buildTree(list, withFolders) {
  const ids = groupIds();
  const roots = new Map();
  const mk = (seg, path, gid) => ({ seg, path, gid, children: new Map(), doc: null, count: 0 });
  const root = gid => {
    if (!roots.has(gid)) {
      const g = gid && state.layout.groups.find(x => x.id === gid);
      roots.set(gid, { ...mk("", "", gid), name: g ? g.name : "Ungrouped" });
    }
    return roots.get(gid);
  };
  for (const g of state.layout.groups) root(g.id);
  const walk = (r, parts) => {
    let n = r;
    for (const s of parts) {
      let c = n.children.get(s);
      if (!c) { c = mk(s, joinP(n.path, s), r.gid); n.children.set(s, c); }
      n = c;
    }
    return n;
  };
  for (const d of list) {
    const r = root(gOf(d, ids));
    const parts = vpOf(d).split("/");
    let n = walk(r, parts);
    if (n.doc) {
      const parent = walk(r, parts.slice(0, -1));
      const seg = `${parts.at(-1)} (${d.name.slice(-12)})`;
      n = mk(seg, joinP(parent.path, seg), r.gid);
      parent.children.set(seg, n);
    }
    n.doc = d;
  }
  if (withFolders) for (const f of state.layout.folders) {
    const p = norm(f.path);
    if (!p) continue;
    walk(root(f.g && ids.has(f.g) ? f.g : null), p.split("/"));
  }
  const count = n => { let c = n.doc ? 1 : 0; for (const ch of n.children.values()) c += count(ch); return (n.count = c); };
  roots.forEach(count);
  return roots;
}
/** Pages that the last `matchSet()` found only through the knowledge graph (their text does not contain the search words); the tree marks them. */
export let graphOnly = new Set();   // pages shown only because the knowledge graph relates them to the query
/**
 * The pages that match a search. Words match a page's title, path, name, aliases, tags and description, and the words in its text; `#tag` matches tags (and sub-tags),
 * `key:value` matches a property; pages the knowledge graph relates to the words are added too.
 * @param {string} qraw What was typed.
 * @returns {Set<string> | null} Names of the matching pages, or `null` for an empty search (everything matches).
 * @example
 * matchSet("#js status:draft");   // pages tagged js whose status property contains "draft"
 */
export function matchSet(qraw) {
  graphOnly = new Set();
  const q = (qraw || "").trim().toLowerCase();
  if (!q) return null;
  // "#tag" and "key:value" terms search page properties; everything else is text
  const tagT = [], propT = [], rest = [];
  for (const t of q.split(/\s+/)) {
    if (t.length > 1 && t[0] === "#") tagT.push(t.slice(1));
    else if (/^[\w-]+:\S+/.test(t)) propT.push([t.slice(0, t.indexOf(":")), t.slice(t.indexOf(":") + 1)]);
    else rest.push(t);
  }
  const text = rest.join(" "), toks = tok(text), textHit = new Set();
  if (text) {
    for (const d of state.docs) {
      const m = metaOf(d);
      const extra = m ? [...tagsOf(m), ...listOf(m.aliases), String(m.description ?? "")].join(" ") : "";
      const hay = (labelOf(d, lastSeg(d.name)) + " " + vpOf(d) + " " + d.name + " " + extra).toLowerCase();
      if (hay.includes(text)) textHit.add(d.name);
    }
    if (toks.length) for (const c of state.index) {
      if (textHit.has(c.doc)) continue;
      if (toks.every(w => Object.hasOwn(c.tf, w))) textHit.add(c.doc);
    }
    for (const d of graphHitsFor(text)) if (!textHit.has(d)) { textHit.add(d); graphOnly.add(d); }
  }
  const metaOK = d => {
    if (!tagT.length && !propT.length) return true;
    const m = metaOf(d);
    if (!m) return false;
    const tags = tagsOf(m).map(x => x.toLowerCase());
    if (!tagT.every(t => tags.some(x => x === t || x.startsWith(t + "/")))) return false;
    return propT.every(([k, v]) => {
      const key = Object.keys(m).find(x => x.toLowerCase() === k);
      return key !== undefined && listOf(m[key]).some(x => x.toLowerCase().includes(v));
    });
  };
  const hit = new Set();
  for (const d of state.docs) if ((!text || textHit.has(d.name)) && metaOK(d)) hit.add(d.name);
  return hit;
}
/**
 * Is a path the same as, or inside, a folder?
 * @example
 * under("guides/setup/intro", "guides");   // true
 * under("guidelines", "guides");           // false
 */
export const under = (p, base) => p === base || p.startsWith(base + "/");
/** The group a stored folder belongs to, or `null` when it has none or the group was deleted. */
export const folderGid = (f, ids) => (f.g && ids.has(f.g) ? f.g : null);
/**
 * The pages inside a folder (including its subfolders) of a group.
 * @param {string | null} gid
 * @param {string} path
 * @returns {object[]}
 */
export const docsUnder = (gid, path) => { const ids = groupIds(); return state.docs.filter(d => gOf(d, ids) === gid && under(vpOf(d), path)); };
/**
 * Moves a folder: every page and folder under `path` goes to the new base path, in the same or another group. Call `saveLayout()` afterwards.
 * @param {string | null} gid The group it is in now.
 * @param {string} path The folder.
 * @param {string | null} toGid The group it goes to.
 * @param {string} newBase Its new path.
 */
export function rebase(gid, path, toGid, newBase) {
  const ids = groupIds();
  for (const d of docsUnder(gid, path)) setPlace(d, toGid, newBase + vpOf(d).slice(path.length));
  state.layout.folders = state.layout.folders.map(f =>
    folderGid(f, ids) === gid && under(norm(f.path), path)
      ? { g: toGid, path: newBase + norm(f.path).slice(path.length) } : f);
}
/**
 * Removes a folder but keeps what is in it: pages and subfolders move up to the folder's parent. Call `saveLayout()` afterwards.
 * @param {string | null} gid
 * @param {string} path
 */
export function dissolveFolder(gid, path) {
  const ids = groupIds(), parent = parentOf(path);
  const map = p => joinP(parent, p.slice(path.length + 1));
  for (const d of docsUnder(gid, path)) setPlace(d, gid, map(vpOf(d)));
  state.layout.folders = state.layout.folders
    .filter(f => !(folderGid(f, ids) === gid && norm(f.path) === path))
    .map(f => folderGid(f, ids) === gid && under(norm(f.path), path) ? { g: gid, path: map(norm(f.path)) } : f);
}
