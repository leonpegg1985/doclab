// Builds the search index and retrieves chunks for a question.
import { $ } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { makeSlicer } from "../core/scheduler.js";
import { delIdx, getMeta, pagedAll, putIdx, putMeta } from "../db/idb.js";
import { INDEX_VERSION, chunk, docVer, hashStr, tok } from "./chunking.js";
import { expansions as kgExpansions, rank as kgRank } from "./graph.js";
import { kgOn, kgState } from "./graph-build.js";
import { state } from "../state.js";

function indexDoc(d, ver) {
  const chunks = chunk(d).map(c => {
    const t = tok(c.heading + " " + d.text.slice(c.start, c.end));
    const tf = Object.create(null);
    for (const w of t) tf[w] = (tf[w] || 0) + 1;
    return { heading: c.heading, start: c.start, end: c.end, len: t.length, tf };
  });
  return { name: d.name, ver, iv: INDEX_VERSION, chunks };
}
/**
 * Builds the search index for the whole library: each page is cut into chunks and each chunk's word counts are stored. Pages that did not change since last time
 * (same version, same `INDEX_VERSION`) are reused from the database, so only new and edited pages cost work; entries of deleted pages are removed. Corpus statistics
 * (document frequencies, average length) are recomputed only when the set of pages changed. The new index replaces the old one in a single step, so a search never sees
 * a half-built index. It yields to the browser as it goes, shows progress in `#idxStatus` and announces `index:updated`.
 * @returns {Promise<void>}
 */
export async function buildIndex() {
  const snap = state.docs, tick = makeSlicer(), status = t => { $("idxStatus").textContent = t; };
  status("Loading index…");
  const cached = new Map((await pagedAll("idx", "name", n => status(`Loading index… ${n}`), 40)).map(e => [e.name, e]));
  const entries = [], fresh = [];

  for (let i = 0; i < snap.length; i++) {
    const d = snap[i], v = docVer(d), e = cached.get(d.name);
    if (e && e.ver === v && e.iv === INDEX_VERSION) entries.push(e);
    else {
      const n = indexDoc(d, v);
      entries.push(n); fresh.push(n);
      if (fresh.length % 25 === 0) status(`Indexing… ${i + 1}/${snap.length} pages`);
    }
    await tick();
  }

  const live = new Set(snap.map(d => d.name));
  const orphans = [...cached.keys()].filter(k => !live.has(k));
  for (let i = 0; i < fresh.length; i += 100) { await putIdx(fresh.slice(i, i + 100)); await tick(); }
  if (orphans.length) await delIdx(orphans);

  const sig = hashStr(INDEX_VERSION + "|" + entries.map(e => e.name + ":" + e.ver).join("|"));
  let st = await getMeta("stats"), statsCached = !!st && st.sig === sig;
  if (!statsCached) {
    status("Computing statistics…");
    const df = Object.create(null);
    let total = 0, N = 0;
    for (const e of entries) {
      for (const c of e.chunks) { N++; total += c.len; for (const w in c.tf) df[w] = (df[w] || 0) + 1; }
      await tick();
    }
    st = { key: "stats", sig, df, avg: total / (N || 1), N };
    await putMeta(st);
  }
  console.info(`[index] ${entries.length - fresh.length} docs cached, ${fresh.length} indexed, stats ${statsCached ? "cached" : "rebuilt"}`);

  const next = [];
  for (const e of entries) { for (const c of e.chunks) { c.doc = e.name; next.push(c); } await tick(); }
  state.stats = st; state.index = next;      // swap in one step so searches never see a half-built index
  status(snap.length ? `Index: ${state.index.length} chunks · ${entries.length - fresh.length} docs cached, ${fresh.length} indexed${statsCached ? " · stats cached" : ""}` : "");
  hooks.emit("index:updated", { chunks: state.index.length });
}
let introCache = { src: null, map: new Map() };
function introChunkOf(doc) {
  if (introCache.src !== state.index) { introCache = { src: state.index, map: new Map() }; for (const c of state.index) if (!introCache.map.has(c.doc)) introCache.map.set(c.doc, c); }
  return introCache.map.get(doc);
}
// BM25 over chunks, boosted by the knowledge graph: pages named by the query (or linked to them) gain score,
// and strongly related pages are added even when they share no words with the question.
/**
 * Finds the passages that best answer a question: BM25 over the index chunks, boosted by the knowledge graph (pages named by the question, or linked to them, gain score,
 * and strongly related pages are added even when they share no words with it; one slot is kept for the best of those). Words from related page titles are added at half weight.
 * @param {string} q The question.
 * @param {number} [k] How many passages to return. Default 4.
 * @returns {Array<{ doc: string, heading: string, score: number, via: "text" | "text+graph" | "graph", text: string }>} Best first; `text` is the passage itself.
 * @example
 * const sources = retrieve("How do closures capture variables?");
 * sources[0].doc;   // "closures"
 */
export function retrieve(q, k = 4) {
  const { df, avg, N } = state.stats;
  const base = [...new Set(tok(q))];
  const extra = kgOn("Chat") ? kgExpansions(kgState.graph, q).filter(w => !base.includes(w)) : [];
  const qs = [...base.map(w => [w, 1]), ...extra.map(w => [w, 0.5])];
  const list = [];
  let top = 0;
  for (const c of state.index) {
    let s = 0;
    for (const [w, wt] of qs) {
      if (!Object.hasOwn(c.tf, w)) continue;
      const f = c.tf[w], n = df[w];
      const idf = Math.log(1 + (N - n + .5) / (n + .5));
      s += wt * idf * (f * 2.2) / (f + 1.2 * (.25 + .75 * c.len / avg));
    }
    if (s > 0) { list.push({ c, s, via: "text" }); if (s > top) top = s; }
  }
  if (kgOn("Chat")) {
    const g = new Map(kgRank(kgState.graph, q, { limit: 12 }).filter(r => r.score >= 0.15).map(r => [r.name, r.score]));
    if (g.size) {
      const bonus = 0.5 * (top || 3), have = new Set();
      for (const it of list) { have.add(it.c.doc); const gs = g.get(it.c.doc); if (gs) { it.s += bonus * gs; it.via = "text+graph"; } }
      for (const [doc, gs] of g) if (!have.has(doc)) { const c = introChunkOf(doc); if (c) list.push({ c, s: bonus * gs * 0.8, via: "graph" }); }
    }
  }
  list.sort((x, y) => y.s - x.s);
  let picked = list.slice(0, k);
  // keep one slot for the best page the graph found, even if its words don't overlap the question
  const bestGraph = list.find(it => it.via === "graph");
  if (bestGraph && k >= 3 && !picked.includes(bestGraph)) picked = [...picked.slice(0, k - 1), bestGraph];
  return picked.map(({ c, s, via }) => ({
    doc: c.doc, heading: c.heading, score: s, via,
    text: state.byName.get(c.doc).text.slice(c.start, c.end).trim(),
  }));
}
