// The storage and cache panel.
import { $, mkEl } from "../core/dom.js";
import { makeSlicer } from "../core/scheduler.js";
import { clearIndexStores, db, txs } from "../db/idb.js";
import { buildGraph, kgState } from "../docs/graph-build.js";
import { runIndexing } from "../docs/library.js";
import { renderModels } from "../llm/switcher.js";
import { openExplorer } from "./data-explorer.js";
import { buildLibrarySection } from "./library-cache.js";
import { SETTINGS_KEYS, cacheVersion, fmtBytes, sumMap, summarize } from "./storage.js";
import { state } from "../state.js";
import { showBanner } from "../ui/banner.js";
import { ask, warn } from "../ui/dialogs.js";
import { closeDrawers } from "../ui/drawers.js";

const STORE_LABELS = [["docs", "Documents"], ["chats", "Chats"], ["projects", "Coding projects"], ["ext", "Installed extensions"], ["idx", "Search index entries"], ["kg", "Knowledge graph entries"]];
let setToken = 0;
async function scanCaches(onProgress) {
  const items = [], tick = makeSlicer();
  for (const name of await caches.keys()) {
    const c = await caches.open(name);
    for (const req of await c.keys()) {
      let bytes = null;
      try {
        const res = await c.match(req), len = Number(res.headers.get("content-length"));
        bytes = res.type === "opaque" ? null : len > 0 ? len : (await res.blob()).size;
      } catch {}
      items.push({ cache: name, url: req.url, bytes });
      if (items.length % 25 === 0) onProgress?.(items.length);
      await tick();
    }
  }
  return items;
}
export function openSettings() { closeDrawers(); $("setPanel").show(); renderSettings(); }
export function closeSettings() { $("setPanel").close(); }
$("setPanel").addEventListener("dl-close", () => { setToken++; });       // however it closes, stop any measuring in progress
export const confirmDanger = (title, message, ok = "Delete") => ask({ title, message, ok, danger: true });
async function deleteCachedModel(repo) {
  const c = await caches.open("transformers-cache");
  let n = 0;
  for (const r of await c.keys()) {
    const m = r.url.match(/^https?:\/\/[^/]+\/([^/]+\/[^/]+)\/resolve\//);
    if (m && m[1] === repo) { await c.delete(r); n++; }
  }
  renderModels();
  return n;
}
async function clearAppFiles() {
  for (const k of await caches.keys()) if (k.startsWith("doclab")) await caches.delete(k);
}
async function unregisterWorkers() {
  for (const r of (await navigator.serviceWorker?.getRegistrations?.()) || []) await r.unregister();
}
export function setSection(parent, title, note) {
  const s = mkEl("section", "setsec");
  s.append(mkEl("h4", "", title));
  if (note) s.append(mkEl("div", "src", note));
  parent.append(s);
  return s;
}
export function setRow(parent, title, sub, buttons = []) {
  const r = mkEl("div", "setrow"), m = mkEl("div", "smain");
  m.append(mkEl("b", "", title));
  if (sub) m.append(mkEl("div", "src", sub));
  r.append(m);
  for (const [label, fn, cls] of buttons) {
    const b = mkEl("button", cls || "", label);
    b.onclick = async () => {
      b.disabled = true;
      try { await fn(); }
      catch (e) { showBanner({ level: "error", title: "Action failed", message: e.message }); }
      finally { b.disabled = false; }
    };
    r.append(b);
  }
  parent.append(r);
  return r;
}
export async function renderSettings() {
  const my = ++setToken, body = $("setBody");
  body.innerHTML = "";
  body.append(mkEl("div", "src", "Measuring storage…"));
  const [est, persisted, items, counts, names, reg] = await Promise.all([
    navigator.storage?.estimate?.().catch(() => null),
    navigator.storage?.persisted?.().catch(() => false),
    scanCaches().catch(() => []),
    Promise.all(STORE_LABELS.map(([s]) => txs(s, "readonly", st => st.count()))).catch(() => []),
    caches.keys(),
    navigator.serviceWorker?.getRegistration?.().catch(() => null),
  ]);
  if (my !== setToken) return;
  const sum = summarize(items, location.origin), g = sum.groups;
  body.innerHTML = "";

  // overview
  const ov = setSection(body, "Storage");
  if (est?.quota) {
    const pct = Math.min(100, (100 * est.usage) / est.quota);
    const bar = mkEl("div", "bar"); const fill = mkEl("i"); fill.style.width = Math.max(1, pct) + "%"; bar.append(fill);
    ov.append(bar, mkEl("div", "src", `${fmtBytes(est.usage)} used of ${fmtBytes(est.quota)} available to this app (${pct.toFixed(1)}%)` +
      (est.usageDetails ? ` · caches ${fmtBytes(est.usageDetails.caches || 0)}, databases ${fmtBytes(est.usageDetails.indexedDB || 0)}` : "")));
  } else ov.append(mkEl("div", "src", "This browser doesn't report storage usage."));
  setRow(ov, persisted ? "Persistent storage: on" : "Persistent storage: off",
    persisted ? "The browser won't clear this app's data when space runs low." : "The browser may clear cached data when space is low. Ask it to keep your data.",
    persisted ? [] : [["Request", async () => { const ok = await navigator.storage.persist(); showBanner({ level: ok ? "info" : "warn", title: ok ? "Storage is now persistent" : "Request declined", message: ok ? "" : "The browser decided not to grant it. Installing the app as a PWA often helps.", timeout: 6000 }); renderSettings(); }]]);

  // models
  const models_ = setSection(body, "Downloaded models", "Model files are cached so they work offline. Deleting one means downloading it again next time.");
  const rows = [...g.models].sort((a, b) => b[1].bytes - a[1].bytes);
  if (!rows.length) models_.append(mkEl("div", "src", "No models downloaded yet."));
  for (const [repo, v] of rows) {
    const known = state.models.find(m => m.id === repo);
    setRow(models_, known ? `${known.label}` : repo, `${repo} · ${v.count} files · ${fmtBytes(v.bytes)}${state.loadedId === repo ? " · loaded now" : ""}`,
      [["Delete", async () => {
        if (!(await confirmDanger("Delete downloaded model?", `${repo}\n${fmtBytes(v.bytes)} will be removed.${state.loadedId === repo ? "\nIt stays usable until you switch models or reload." : ""}`))) return;
        await deleteCachedModel(repo); renderSettings();
      }, "danger"]]);
  }
  if (rows.length > 1) setRow(models_, "All models", `${fmtBytes(sumMap(g.models).bytes)} in total`, [["Delete all", async () => {
    if (!(await confirmDanger("Delete all downloaded models?", `${fmtBytes(sumMap(g.models).bytes)} will be removed. Models download again when you next use them.`, "Delete all"))) return;
    await caches.delete("transformers-cache"); renderModels(); renderSettings();
  }, "danger"]]);

  // app files
  const ver = cacheVersion(names);
  const appSec = setSection(body, "App files", "The app's own code and the libraries it needs, stored so it starts offline.");
  setRow(appSec, "App code", `${g.app.count} files · ${fmtBytes(g.app.bytes)}${ver ? " · cache " + ver : ""}`);
  setRow(appSec, "Libraries", `${g.libs.count} files · ${fmtBytes(g.libs.bytes)} (markdown, sanitizer, model runtime)`);
  setRow(appSec, "Get a fresh copy", "Removes cached app files and the service worker, then reloads. Documents, chats and models are kept. Needs a connection.",
    [["Reload fresh", async () => {
      if (!(await confirmDanger("Reload a fresh copy?", "Cached app files are deleted and downloaded again. Your data is not touched.", "Reload"))) return;
      await unregisterWorkers(); await clearAppFiles(); location.reload();
    }]]);
  setRow(appSec, "Clear app files", "Deletes cached app files without reloading. The app will not start offline until you open it once online.",
    [["Clear", async () => {
      if (!(await confirmDanger("Clear cached app files?", "Offline start stops working until the files are downloaded again.", "Clear"))) return;
      await clearAppFiles(); showBanner({ level: "info", title: "App files cleared", message: "They will be cached again as the app loads.", timeout: 6000 }); renderSettings();
    }]]);
  setRow(appSec, "Updates", `Service worker: ${reg?.active ? reg.active.state : "not installed"}${navigator.serviceWorker?.controller ? ", controlling this page" : ""}`,
    [["Check", async () => {
      if (!reg) return warn("No service worker", "Reload the page once to install it.");
      await reg.update();
      showBanner({ level: "info", title: "Checked for updates", message: reg.installing || reg.waiting ? "An update is being installed. Reload when it finishes." : "You have the latest version.", timeout: 5000 });
    }]]);

  { const lib = await buildLibrarySection(); if (my !== setToken) return; body.append(lib); }

  { const ex = setSection(body, "Explore app data", "Browse databases, cached files and preferences as a tree. Preview, export or delete single items.");
    setRow(ex, "Data explorer", "Documents, chats, search index, caches, local storage", [["Open", () => openExplorer()]]); }

  // data caches
  const dc = setSection(body, "Rebuildable caches", "These are derived from your documents and rebuild automatically. Clearing them frees space and fixes odd search results.");
  setRow(dc, "Search index", `${state.index.length.toLocaleString()} chunks · ${(counts[4] ?? 0).toLocaleString()} cached pages`,
    [["Clear & rebuild", async () => {
      if (!(await confirmDanger("Clear the search index?", "It is rebuilt in the background. Searching and chat answers use your documents again once it finishes.", "Clear & rebuild"))) return;
      await clearIndexStores(); state.index = []; state.stats = { df: {}, avg: 1, N: 0 }; runIndexing();
      showBanner({ level: "info", title: "Rebuilding the search index", message: "This runs in the background.", timeout: 5000 }); renderSettings();
    }]]);
  setRow(dc, "Knowledge graph", `${kgState.graph ? kgState.graph.stats.concepts.toLocaleString() + " concepts · " : ""}${(counts[5] ?? 0).toLocaleString()} cached pages`,
    [["Clear & rebuild", async () => {
      if (!(await confirmDanger("Clear the knowledge graph?", "It is rebuilt in the background.", "Clear & rebuild"))) return;
      kgState.graph = null; buildGraph(true);
      showBanner({ level: "info", title: "Rebuilding the knowledge graph", message: "This runs in the background.", timeout: 5000 }); renderSettings();
    }]]);

  // user data
  const ud = setSection(body, "Your data", "Stored only in this browser. Export chats from the chat history and projects from the project menu before clearing anything.");
  setRow(ud, `${(counts[0] ?? 0).toLocaleString()} documents, ${(counts[1] ?? 0).toLocaleString()} chats, ${(counts[2] ?? 0).toLocaleString()} projects`, `${(counts[3] ?? 0)} extension(s) installed · extension files ${fmtBytes(sumMap(g.ext).bytes)}`);
  for (const [id, v] of g.ext) setRow(ud, `Extension: ${id}`, `${v.count} files · ${fmtBytes(v.bytes)} · manage in Extensions`);
  for (const [name, v] of g.other) setRow(ud, `Other cache: ${name}`, `${v.count} files · ${fmtBytes(v.bytes)}`, [["Delete", async () => { await caches.delete(name); renderSettings(); }, "danger"]]);

  // danger zone
  const dz = setSection(body, "Reset");
  setRow(dz, "Reset preferences", "Restores device, precision, model list, layout and search settings to defaults. Documents and chats are kept.",
    [["Reset", async () => {
      if (!(await confirmDanger("Reset preferences?", "The page reloads with default settings.", "Reset"))) return;
      SETTINGS_KEYS.forEach(k => localStorage.removeItem(k)); location.reload();
    }]]);
  setRow(dz, "Delete all app data", "Permanently deletes documents, chats, projects, extensions, downloaded models, caches and settings.",
    [["Delete everything…", async () => {
      const v = await ask({ title: "Delete all app data?", message: "This cannot be undone. Export anything you want to keep first.\nType DELETE to confirm.", ok: "Delete everything", danger: true,
        fields: [{ id: "t", label: "Confirmation" }] });
      if (!v || v.t.trim() !== "DELETE") { if (v) warn("Not deleted", "The confirmation text didn't match."); return; }
      try { db?.close(); } catch {}
      await new Promise(res => { const r = indexedDB.deleteDatabase("doclab"); r.onsuccess = r.onerror = r.onblocked = () => res(); });
      for (const k of await caches.keys()) await caches.delete(k);
      localStorage.clear(); sessionStorage.clear();
      await unregisterWorkers();
      location.reload();
    }, "danger"]]);
}
