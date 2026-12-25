// Builds the knowledge graph.
import { $, mkEl } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { makeSlicer } from "../core/scheduler.js";
import { pagedAll, txs } from "../db/idb.js";
import { docVer } from "./chunking.js";
import { KG_VERSION, assemble, contextNote, extractDoc, rank as kgRank, relatedTo } from "./graph.js";
import { kgRenderStats, openKg } from "./graph-view.js";
import { state } from "../state.js";

const kgPutMany = items => txs("kg", "readwrite", s => { items.forEach(i => s.put(i)); });
const kgDel = names => txs("kg", "readwrite", s => { names.forEach(n => s.delete(n)); });
/** The knowledge graph and its build state: `graph` (from `assemble`, or `null`), `building`, `again` (a rebuild was asked for while one ran), `status` (text for the panel) and `ms` (last build time). */
export const kgState = { graph: null, building: false, again: false, status: "", ms: 0 };
/**
 * Is the graph available and switched on for a use? The user can turn it off for each use in the graph panel.
 * @param {"Search" | "Chat"} which Tree search, or chat answers.
 * @returns {boolean}
 */
export const kgOn = which => !!kgState.graph && localStorage["kg" + which] !== "false";   // which: "Search" | "Chat"
/**
 * Builds the knowledge graph from the pages. Each page's analysis is stored (and reused while the page and `KG_VERSION` are unchanged), so only new and edited pages cost work;
 * entries of deleted pages are removed. Progress goes to `kgState.status`, `kg:updated` is announced, and the "Related" block of an open page is redrawn.
 * A call while a build runs asks for one more round afterwards.
 * @param {boolean} [force] Throw away the stored analysis and start from nothing ("Rebuild").
 * @returns {Promise<void>}
 */
export async function buildGraph(force = false) {
  if (kgState.building) { kgState.again = true; return; }
  kgState.building = true;
  try {
    const t0 = performance.now(), snap = state.docs, tick = makeSlicer();
    if (force) { await txs("kg", "readwrite", s => { s.clear(); }); }
    const cached = new Map((await pagedAll("kg", "name", n => { kgState.status = `Loading graph cache… ${n}`; kgRenderStats(); }, 60)).map(e => [e.name, e]));
    const entries = [], fresh = [];
    for (const d of snap) {
      const ver = docVer(d);
      let e = cached.get(d.name);
      if (!(e && e.ver === ver && e.v === KG_VERSION)) {
        e = { name: d.name, ver, v: KG_VERSION, data: extractDoc(d.text, d.name, { title: d.title }) };
        fresh.push(e);
        if (fresh.length % 50 === 0) { kgState.status = `Analysing pages… ${fresh.length}`; kgRenderStats(); }
      }
      entries.push([d.name, e.data]);
      await tick();
    }
    const live = new Set(snap.map(d => d.name));
    const orphans = [...cached.keys()].filter(n => !live.has(n));
    for (let i = 0; i < fresh.length; i += 100) { await kgPutMany(fresh.slice(i, i + 100)); await tick(); }
    if (orphans.length) await kgDel(orphans);
    kgState.status = "Linking pages…"; kgRenderStats();
    kgState.graph = entries.length ? await assemble(entries, tick) : null;
    kgState.ms = Math.round(performance.now() - t0);
    kgState.status = kgState.graph ? `${fresh.length} analysed, ${entries.length - fresh.length} cached · ${kgState.ms} ms` : "";
    console.info(`[kg] ${kgState.status}`, kgState.graph?.stats);
    hooks.emit("kg:updated", kgState.graph?.stats || null);
  } catch (e) { console.error("[kg] build failed:", e); kgState.status = "Build failed: " + e.message; }
  finally {
    kgState.building = false;
    kgRenderStats();
    if (kgState.again) { kgState.again = false; buildGraph(); }
    else if (state.current && $("viewer").querySelector(".related") == null && state.view === "doc") appendRelated(state.current);
  }
}
/**
 * Pages the graph relates to some search words strongly enough (score 0.3 or more), for the tree search.
 * @param {string} text
 * @returns {string[]} Page names; empty when the graph is off or not built.
 */
export function graphHitsFor(text) {
  if (!kgOn("Search")) return [];
  return kgRank(kgState.graph, text, { limit: 30 }).filter(r => r.score >= 0.3).map(r => r.name);
}
/**
 * A short note on how the retrieved pages relate, for the chat prompt (see `contextNote`). Web sources are left out.
 * @param {Array<{ doc: string, url?: string }>} srcs
 * @returns {string} `""` when the graph is off for chat.
 */
export function kgNoteFor(srcs) {
  if (!kgOn("Chat")) return "";
  return contextNote(kgState.graph, srcs.filter(s => !s.url).map(s => s.doc));
}
/**
 * Adds a collapsible "Related · knowledge graph" block under the page in the viewer: pages it links to and that link to it, its parent, subpages, similar pages and concepts,
 * with an "Explore in graph" button. Does nothing when the page has no connections.
 * @param {string} name The page shown.
 */
export function appendRelated(name) {
  const g = kgState.graph;
  $("viewer").querySelector(".related")?.remove();
  if (!g || !g.docs.has(name)) return;
  const r = relatedTo(g, name);
  const groups = [["Links to", r.out], ["Linked from", r.in], ["Part of", r.parent ? [r.parent] : []], ["Subpages", r.children], ["Similar pages", r.similar.map(s => s.name)]].filter(([, l]) => l.length);
  if (!groups.length && !r.concepts.length) return;
  const det = mkEl("details", "related");
  det.open = localStorage.relOpen === "true";
  det.ontoggle = () => { localStorage.relOpen = det.open; };
  det.append(mkEl("summary", "", "Related · knowledge graph"));
  for (const [label, names] of groups) {
    const row = mkEl("div", "rel");
    row.append(mkEl("span", "pk", label));
    const box = mkEl("span", "pv");
    for (const n of names.slice(0, 14)) {
      const a = mkEl("a", "chip", g.docs.get(n)?.title || n);
      a.href = "#doc:" + encodeURIComponent(n).replace(/[()]/g, c => "%" + c.charCodeAt(0).toString(16));
      box.append(a);
    }
    row.append(box); det.append(row);
  }
  if (r.concepts.length) {
    const row = mkEl("div", "rel");
    row.append(mkEl("span", "pk", "Concepts"));
    const box = mkEl("span", "pv");
    for (const t of r.concepts) { const a = mkEl("a", "chip", t); a.href = "#"; a.onclick = e => { e.preventDefault(); openKg("c:" + t); }; box.append(a); }
    row.append(box); det.append(row);
  }
  const b = mkEl("button", "", "Explore in graph"); b.style.marginTop = "6px";
  b.onclick = () => openKg("d:" + name);
  det.append(b);
  $("viewer").append(det);
}
