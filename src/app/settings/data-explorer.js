// The app data explorer.
import { $, mkEl } from "../core/dom.js";
import { yieldToMain } from "../core/scheduler.js";
import { db, txs } from "../db/idb.js";
import { buildGraph } from "../docs/graph-build.js";
import { refresh, runIndexing } from "../docs/library.js";
import { show } from "../docs/viewer.js";
import { renderModels } from "../llm/switcher.js";
import { childrenOf, createSource, descendants, fmtSize, markMatches } from "./explorer.js";
import { closeSettings, renderSettings } from "./storage-panel.js";
import { state } from "../state.js";
import { showBanner } from "../ui/banner.js";
import { ask } from "../ui/dialogs.js";
import { closeDrawers } from "../ui/drawers.js";

export const dxSrc = createSource({
  idb: {
    storeNames: () => [...db.objectStoreNames],
    count: s => txs(s, "readonly", st => st.count()),
    keys: s => txs(s, "readonly", st => st.getAllKeys()),
    get: (s, k) => txs(s, "readonly", st => st.get(k)),
    all: s => txs(s, "readonly", st => st.getAll()),
    del: (s, k) => txs(s, "readwrite", st => { st.delete(k); }),
    scan: async (s, size, fn) => {
      let last = null;
      for (;;) {
        const range = last === null ? undefined : IDBKeyRange.lowerBound(last, true);
        const keys = await txs(s, "readonly", st => st.getAllKeys(range, size));
        if (!keys.length) break;
        await fn(await txs(s, "readonly", st => st.getAll(range, size)));
        last = keys.at(-1);
        if (keys.length < size) break;
        await yieldToMain();
      }
    },
  },
  cacheStorage: caches, storage: localStorage, origin: location.host,
});
export const dx = { roots: [], conts: new Map(), open: new Set(), shown: new Map(), sel: null, filter: "", rows: [], token: 0, dtoken: 0, url: null };
const DX_ICON = { group: "🗂", container: "🗃", folder: "📁", record: "📄", more: "…", loading: "⏳" };
export function openExplorer() {
  closeDrawers();
  $("dxPanel").show();
  dx.open = new Set(["g:idb", "g:cache"]);
  dx.sel = null; dx.filter = ""; $("dxFilter").value = "";
  $("dxDetail").innerHTML = ""; $("dxDetail").append(mkEl("div", "src", "Select an item to see what it contains."));
  dxReload();
}
export function closeExplorer() { $("dxPanel").close(); }
// however the panel closes (✕, Escape, backdrop, closeExplorer), stop what it was loading and free the preview
$("dxPanel").addEventListener("dl-close", () => { dx.token++; if (dx.url) { URL.revokeObjectURL(dx.url); dx.url = null; } });
export async function dxReload() {
  const my = ++dx.token;
  $("dxStatus").textContent = "Reading…";
  try {
    const [roots, est] = await Promise.all([dxSrc.roots(), navigator.storage?.estimate?.().catch(() => null)]);
    if (my !== dx.token) return;
    dx.roots = roots; dx.conts = new Map();
    $("dxStatus").textContent = est?.quota ? `This app uses ${fmtSize(est.usage)} of ${fmtSize(est.quota)} available.` : "";
    await dxRender();
  } catch (e) { $("dxStatus").textContent = "Couldn't read storage: " + e.message; }
}
const dxContainers = () => dx.roots.flatMap(r => r.kind === "group" ? r.children : [r]).map(n => n.container);
async function dxLoad(c) {
  let e = dx.conts.get(c.id);
  if (!e) { e = { c, trie: null, loading: null, error: null }; dx.conts.set(c.id, e); }
  if (e.trie || e.error) return e;
  e.loading ||= dxSrc.loadTrie(c).then(t => { e.trie = t; }).catch(err => { e.error = err.message; });
  await e.loading;
  return e;
}
export async function dxRender() {
  const my = dx.token, q = dx.filter.trim();
  if (q) await Promise.all(dxContainers().map(dxLoad));   // searching needs every name
  if (my !== dx.token) return;
  const rows = [];
  const walk = (cont, t, depth, parentId) => {
    let kids = childrenOf(t);
    if (q) kids = kids.filter(k => k.hit || k.sub);
    const limit = dx.shown.get(parentId) ?? 200;
    for (const k of kids.slice(0, limit)) {
      const id = `${cont.id}|${k.segs.join("\u0001")}`, expandable = k.children.size > 0, open = expandable && (dx.open.has(id) || (q && k.sub));
      rows.push({ kind: expandable ? "folder" : "record", id, label: k.label, depth, count: expandable ? k.count : null, expandable, open, t: k, ref: k.ref, cont });
      if (open) walk(cont, k, depth + 1, id);
    }
    if (kids.length > limit) rows.push({ kind: "more", id: parentId + "#more", parentId, label: `Show ${Math.min(500, kids.length - limit)} more of ${kids.length - limit} remaining`, depth });
  };
  const addContainer = (node, depth) => {
    const e = dx.conts.get(node.container.id);
    if (q) { if (!e?.trie) return; markMatches(e.trie, q); if (!e.trie.sub && !e.trie.hit) return; }
    const open = node.count > 0 && (dx.open.has(node.id) || !!q);
    rows.push({ kind: "container", id: node.id, label: node.label, note: node.note, count: node.count, depth, expandable: node.count > 0, open, cont: node.container });
    if (!open) return;
    if (e?.error) rows.push({ kind: "loading", id: node.id + "#err", label: "Couldn't read: " + e.error, depth: depth + 1 });
    else if (!e?.trie) { rows.push({ kind: "loading", id: node.id + "#load", label: "Loading…", depth: depth + 1 }); dxLoad(node.container).then(() => { if (dx.token === my) dxRender(); }); }
    else walk(node.container, e.trie, depth + 1, node.id);
  };
  for (const r of dx.roots) {
    if (r.kind !== "group") { addContainer(r, 0); continue; }
    const before = rows.length;
    rows.push({ kind: "group", id: r.id, label: r.label, note: r.note, depth: 0, expandable: true, open: dx.open.has(r.id) || !!q });
    if (dx.open.has(r.id) || q) for (const c of r.children) addContainer(c, 1);
    if (q && rows.length === before + 1) rows.pop();
  }
  dx.rows = rows;
  dxPaint();
}
export function dxPaint() {
  const box = $("dxTree");
  box.innerHTML = "";
  if (!dx.rows.length) box.append(mkEl("div", "src", dx.filter ? "Nothing matches." : "No data."));
  dx.rows.forEach((r, i) => {
    const el = mkEl("div", "dxrow" + (r.id === dx.sel ? " sel" : "") + (r.kind === "more" || r.kind === "loading" ? " dxdim" : ""));
    el.dataset.i = i; el.setAttribute("role", "treeitem"); el.setAttribute("aria-level", r.depth + 1); el.setAttribute("aria-selected", r.id === dx.sel);
    if (r.expandable) el.setAttribute("aria-expanded", !!r.open);
    el.tabIndex = r.id === dx.sel || (!dx.sel && i === 0) ? 0 : -1;
    el.style.paddingLeft = 6 + r.depth * 16 + "px";
    el.append(mkEl("span", "dxcaret", r.expandable ? (r.open ? "▾" : "▸") : ""), mkEl("span", "dxicon", r.kind === "container" ? (r.cont.type === "store" ? "🗃" : r.cont.type === "cache" ? "📦" : "⚙️") : DX_ICON[r.kind] || ""), mkEl("span", "dxlabel", r.label));
    if (r.count != null) el.append(mkEl("span", "dxmeta", r.count.toLocaleString()));
    box.append(el);
  });
}
export async function dxActivate(r, { toggle = true } = {}) {
  if (!r) return;
  if (r.kind === "more") { dx.shown.set(r.parentId, (dx.shown.get(r.parentId) ?? 200) + 500); return dxRender(); }
  if (r.kind === "loading") return;
  dx.sel = r.id;
  if (r.expandable && toggle) { dx.open.has(r.id) ? dx.open.delete(r.id) : dx.open.add(r.id); await dxRender(); }
  else dxPaint();
  dxDetail(r);
}
function dxSave(blob, name) {
  const a = mkEl("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 30000);
}
export async function dxDelete(refs, label) {
  const sample = refs.length === 1 ? label : `${refs.length.toLocaleString()} items in “${label}”`;
  const stores = new Set(refs.map(r => (r.t === "idb" ? r.store : r.t)));
  const extra = stores.has("docs") ? "\nDeleted pages are gone for good; export them first if you need a copy." : stores.has("ls") ? "\nPreferences take effect after a reload." : stores.has("idx") || stores.has("kg") ? "\nThe app rebuilds these automatically." : "";
  if (!(await ask({ title: "Delete " + (refs.length === 1 ? "this item" : "these items") + "?", message: `${sample}${extra}`, ok: "Delete", danger: true }))) return;
  for (const r of refs) await dxSrc.remove(r);
  if (stores.has("docs")) await refresh(); else { if (stores.has("idx")) runIndexing(); if (stores.has("kg")) buildGraph(); }
  if (stores.has("cache")) renderModels();
  const sp = document.getElementById("setPanel");
  if (sp?.open && typeof renderSettings === "function") renderSettings();
  dx.sel = null;
  $("dxDetail").innerHTML = ""; $("dxDetail").append(mkEl("div", "src", "Deleted."));
  await dxReload();
}
async function dxDetail(r, limit = 65536) {
  const my = ++dx.dtoken, box = $("dxDetail");
  if (dx.url) { URL.revokeObjectURL(dx.url); dx.url = null; }
  box.innerHTML = "";
  box.append(mkEl("div", "src", "Loading…"));
  const kv = rows => { const g = mkEl("div", "dxkv"); for (const [k, v] of rows) { g.append(mkEl("span", "k", k), mkEl("span", "v", String(v))); } return g; };
  const buttons = list => { const row = mkEl("div", "row"); for (const [label, fn, cls] of list) { const b = mkEl("button", cls || "", label); b.onclick = async () => { b.disabled = true; try { await fn(b); } catch (e) { showBanner({ level: "error", title: "Action failed", message: e.message }); } finally { b.disabled = false; } }; row.append(b); } return row; };
  try {
    let head, body = null, list = [];
    if (r.kind === "record" && r.ref) {
      const d = await dxSrc.detail(r.ref, { limit });
      head = [d.title, d.rows];
      const text = d.text ?? (d.json !== undefined ? JSON.stringify(d.json, null, 2) : d.body.text) ?? "";
      list.push(["Copy", async () => { await navigator.clipboard.writeText(text); showBanner({ level: "info", title: "Copied", timeout: 2000 }); }]);
      const f = d.blob || d.text !== undefined || d.json !== undefined ? dxSrc.fileFor(r.ref, d) : null;
      if (f) list.push(["Download", () => dxSave(f.blob, f.name)]);
      if (d.page) list.push(["Open page", () => { closeExplorer(); if (typeof closeSettings === "function") closeSettings(); show(d.page); }]);
      if (dxSrc.canDelete(r.ref)) list.push(["Delete…", () => dxDelete([r.ref], r.label), "danger"]);
      if (d.body.kind === "image") { dx.url = URL.createObjectURL(d.body.blob); body = mkEl("img", "dximg"); body.src = dx.url; body.alt = d.title; }
      else if (d.body.kind !== "none") {
        body = mkEl("div");
        if (d.body.note) body.append(mkEl("div", "src", d.body.note));
        body.append(mkEl("pre", "dxpre", d.body.text || "(empty)"));
        if (d.body.truncated && limit < 2e6) { const more = mkEl("button", "", `Show more (showing ${fmtSize(limit)} of ${fmtSize(d.body.total)})`); more.onclick = () => dxDetail(r, limit * 8); body.append(more); }
      }
    } else {
      const e = r.kind === "container" ? await dxLoad(r.cont) : null, t = r.t || e?.trie, refs = t ? descendants(t) : [];
      const meta = r.kind === "container" ? dxSrc.info(r.cont.name || "") : null;
      const rowsKv = [["Items", (r.count ?? refs.length).toLocaleString()]];
      if (r.note) rowsKv.push(["About", r.note]);
      head = [r.label, rowsKv];
      if (r.kind === "container") list.push(["Measure size", async b => {
        const bytes = await dxSrc.measure(r.cont, n => { b.textContent = `Measuring… ${n.toLocaleString()}`; });
        b.textContent = "Measure size"; head[1].push(["Size", fmtSize(bytes)]); box.querySelector(".dxkv")?.replaceWith(kv(head[1]));
        showBanner({ level: "info", title: `${r.label}: ${fmtSize(bytes)}`, timeout: 5000 });
      }]);
      if (refs.length && refs.every(x => dxSrc.canDelete(x))) list.push([`Delete ${refs.length.toLocaleString()} item${refs.length === 1 ? "" : "s"}…`, () => dxDelete(refs, r.label), "danger"]);
      else if (r.kind === "container" || r.kind === "folder") body = mkEl("div", "src", meta?.note?.includes("read-only") ? "These items are managed by the app (chat history, project menu or extension manager), so they can be inspected here but not deleted." : "");
    }
    if (my !== dx.dtoken) return;
    box.innerHTML = "";
    box.append(mkEl("b", "dxtitle", head[0]), kv(head[1]));
    if (list.length) box.append(buttons(list));
    if (body) box.append(body);
  } catch (e) {
    if (my === dx.dtoken) { box.innerHTML = ""; box.append(mkEl("div", "meerr", "Couldn't read this item: " + e.message)); }
  }
}
state.dxTimer = 0;
