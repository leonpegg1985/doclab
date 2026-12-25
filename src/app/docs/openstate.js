// Which tree nodes are open, and search-driven expansion.
import { $ } from "../core/dom.js";
import { gOf, groupIds, joinP, vpOf } from "./layout.js";
import { state } from "../state.js";

export const openKeys = new Set(JSON.parse(localStorage.treeOpen || "[]"));
export const saveOpen = () => { localStorage.treeOpen = JSON.stringify([...openKeys].slice(-3000)); };
export const keyOf = (gid, path, isGroup) => isGroup ? "g:" + (gid || "") : `f:${gid || ""}:${path}`;
state.revealFlag = false, state.dragN = null;
export const ROW_CAP = 600;
export const natural = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
/* TREE-STATE-START */
// While a search is active the tree uses temporary overrides. The saved state (openKeys) is never touched,
// so clearing the search restores the tree exactly as it was before.
export const searchOverride = new Map();   // key -> boolean, toggles made during this search
state.searchBulk = null;              // "open" | "closed" | null, set by Expand / Collapse during a search
export const isSearching = () => !!$("search").value.trim();
export function isOpenKey(key, searching = isSearching()) {
  if (!searching) return openKeys.has(key);
  if (searchOverride.has(key)) return searchOverride.get(key);
  if (state.searchBulk) return state.searchBulk === "open";
  return openKeys.has(key);          // branches that were open before the search stay open
}
function openKey(key) {
  if (isSearching()) searchOverride.set(key, true); else openKeys.add(key);
}
export function toggleKey(key) {
  const next = !isOpenKey(key);
  if (isSearching()) searchOverride.set(key, next);
  else { next ? openKeys.add(key) : openKeys.delete(key); saveOpen(); }
}
export function resetSearchState() { searchOverride.clear(); state.searchBulk = null; }
/* TREE-STATE-END */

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
