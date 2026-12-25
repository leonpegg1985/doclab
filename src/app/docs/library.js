// Loads the library from the database and keeps the index in step.
import { $ } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { clearIndexStores, getMeta, loadAllDocs } from "../db/idb.js";
import { buildGraph } from "./graph-build.js";
import { flushLayout } from "./layout.js";
import { renderList } from "./list.js";
import { buildIndex } from "./search.js";
import { state } from "../state.js";

const collator = new Intl.Collator();
export async function loadDocs(onProgress) {
  await flushLayout();
  const list = await loadAllDocs(onProgress);
  list.sort((a, b) => collator.compare(a.name, b.name));
  state.docs = list;
  state.byName = new Map(list.map(d => [d.name, d]));
  const l = await getMeta("layout");
  state.layout = { groups: l?.groups || [], assign: l?.assign || {}, folders: l?.folders || [] };
}
// Documents appear right away; indexing and the knowledge graph then run in the background, in small slices.
let refreshing = null, refreshAgain = false;
export async function refresh() {
  if (refreshing) { refreshAgain = true; return refreshing; }
  refreshing = (async () => {
    do {
      refreshAgain = false;
      await loadDocs();
      renderList();
      hooks.emit("docs:changed", { count: state.docs.length });
      runIndexing();
    } while (refreshAgain);
  })().finally(() => { refreshing = null; });
  return refreshing;
}
export let indexTask = null, indexAgain = false;
export function runIndexing() {
  if (indexTask) { indexAgain = true; return indexTask; }
  indexTask = (async () => {
    do {
      indexAgain = false;
      try { await buildIndex(); } catch (e) { console.error("[index] failed:", e); $("idxStatus").textContent = "Indexing failed: " + e.message; }
      try { await buildGraph(); } catch (e) { console.error("[kg] failed:", e); }
    } while (indexAgain);
  })().finally(() => { indexTask = null; });
  return indexTask;
}
export const rebuildIndex = async () => {
  await clearIndexStores();
  await refresh();
};
