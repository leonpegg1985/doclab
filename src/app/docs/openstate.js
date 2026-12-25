// Which tree nodes are open, and search-driven expansion.
import { $ } from "../core/dom.js";
import { gOf, groupIds, joinP, vpOf } from "./layout.js";
import { state } from "../state.js";

/** The tree nodes that are open, as keys from `keyOf`. Remembered between visits (`localStorage.treeOpen`, the last 3000). */
export const openKeys = new Set(JSON.parse(localStorage.treeOpen || "[]"));
/** Stores `openKeys`. */
export const saveOpen = () => { localStorage.treeOpen = JSON.stringify([...openKeys].slice(-3000)); };
/**
 * The key of a tree node in `openKeys`.
 * @param {string | null} gid The group.
 * @param {string} path The folder path inside the group.
 * @param {boolean} isGroup `true` for the group's own node.
 * @returns {string}
 * @example
 * keyOf("g1", "", true);          // "g:g1"
 * keyOf("g1", "guides/setup");    // "f:g1:guides/setup"
 */
export const keyOf = (gid, path, isGroup) => isGroup ? "g:" + (gid || "") : `f:${gid || ""}:${path}`;
state.revealFlag = false, state.dragN = null;
/** The most rows the tree draws at once; beyond it a note asks the user to collapse groups or refine the search. */
export const ROW_CAP = 600;
/**
 * A sort order that treats digits as numbers and ignores case: "page 2" before "page 10".
 * @example
 * ["p10", "p2", "P1"].sort(natural);   // ["P1", "p2", "p10"]
 */
export const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
/* TREE-STATE-START */
// While a search is active the tree uses temporary overrides. The saved state (openKeys) is never touched,
// so clearing the search restores the tree exactly as it was before.
/** Open/closed choices made while a search is active (key → open). They are dropped when the search ends, so `openKeys` is never touched by a search. */
export const searchOverride = new Map();   // key -> boolean, toggles made during this search
state.searchBulk = null;              // "open" | "closed" | null, set by Expand / Collapse during a search
/** Is the search box in use? */
export const isSearching = () => !!$("search").value.trim();
/**
 * Is a tree node open? Outside a search that is `openKeys`. During a search a toggle made in it wins, then Expand all / Collapse all, then the state from before the search.
 * @param {string} key From `keyOf`.
 * @param {boolean} [searching] Defaults to `isSearching()`.
 * @returns {boolean}
 */
export function isOpenKey(key, searching = isSearching()) {
  if (!searching) return openKeys.has(key);
  if (searchOverride.has(key)) return searchOverride.get(key);
  if (state.searchBulk) return state.searchBulk === "open";
  return openKeys.has(key);          // branches that were open before the search stay open
}
function openKey(key) {
  if (isSearching()) searchOverride.set(key, true); else openKeys.add(key);
}
/** Opens or closes a node: remembered for good normally, only for the length of the search during one. */
export function toggleKey(key) {
  const next = !isOpenKey(key);
  if (isSearching()) searchOverride.set(key, next);
  else { next ? openKeys.add(key) : openKeys.delete(key); saveOpen(); }
}
/** Forgets the temporary open/closed choices of a search (call when the search text is cleared or changed back). */
export function resetSearchState() { searchOverride.clear(); state.searchBulk = null; }
/* TREE-STATE-END */

/**
 * Opens the group and every folder above a page so it is visible, and asks the tree to scroll to it (`state.revealFlag`).
 * @param {string} name The page's name.
 */
export function revealDoc(name) {
  const d = state.byName.get(name);
  if (!d) return;
  const gid = gOf(d, groupIds()), parts = vpOf(d).split("/");
  openKey(keyOf(gid, "", true));
  let p = "";
  for (const s of parts.slice(0, -1)) { p = joinP(p, s); openKey(keyOf(gid, p, false)); }
  if (!isSearching()) saveOpen();
  state.revealFlag = true;
}
