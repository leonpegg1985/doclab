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
/**
 * Loads all pages and the layout from the database into `state` (`state.docs` sorted by name, `state.byName`, `state.layout`). A pending layout change is written first,
 * so the reload cannot overwrite it.
 * @param {(count: number) => void} [onProgress] Called with the number of pages loaded so far.
 * @returns {Promise<void>}
 */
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
/**
 * Reloads the library and draws the tree, then starts indexing in the background. Pages appear at once; the search index and knowledge graph follow.
 * Calls made while a refresh is running are merged into one more round, so it never runs twice at the same time. Announces `docs:changed`.
 * @returns {Promise<void>}
 */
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
/** The running indexing job (a promise), or `null` when none runs. The chat uses it to warn that answers may not use the documents yet. */
export let indexTask = null, indexAgain = false;
/**
 * Builds the search index, then the knowledge graph, in the background. A request made while it runs causes one more round afterwards. Failures are logged and shown in the
 * index status line; they do not stop the app.
 * @returns {Promise<void>}
 */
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
/** Throws away the stored index and graph data and rebuilds everything from the pages ("Rebuild search index"). */
export const rebuildIndex = async () => {
  await clearIndexStores();
  await refresh();
};
