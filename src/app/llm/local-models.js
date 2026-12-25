// Local model folder and model export.
import { $, mkEl } from "../core/dom.js";
import { DEFAULT_BASE, MODEL_CACHE, blobSink, exportModelsZip, fileSink, groupByRepo, listCachedModelFiles, probeLocal, resolveBase } from "./localmodels.js";
import { fmtSize } from "../settings/explorer.js";
import { state } from "../state.js";
import { showBanner } from "../ui/banner.js";
import { closeDrawers } from "../ui/drawers.js";

const lmGet = () => {
  try { return { enabled: true, base: DEFAULT_BASE, ...JSON.parse(localStorage.lmCfg || "{}") }; }
  catch { return { enabled: true, base: DEFAULT_BASE }; }
};
// tells the service worker where local models live (it also remembers this across restarts)
export async function pushLocalConfig() {
  if (!("serviceWorker" in navigator)) return;
  const cfg = lmGet(), reg = await navigator.serviceWorker.ready.catch(() => null);
  reg?.active?.postMessage({ type: "doclab-local-config", enabled: cfg.enabled, base: resolveBase(cfg.base, location.href) });
}
let lmToken = 0, lmCtl = null;
export function openLocalModels() { closeDrawers(); $("lmPanel").hidden = false; renderLocalModels(); }
export function closeLocalModels() { $("lmPanel").hidden = true; lmToken++; }
function lmSection(parent, title, html) {
  const s = mkEl("section", "setsec");
  s.append(mkEl("h4", "", title));
  if (html) { const d = mkEl("div", "src"); d.innerHTML = html; s.append(d); }
  parent.append(s);
  return s;
}
function lmRow(parent, title, sub, buttons = []) {
  const r = mkEl("div", "setrow"), m = mkEl("div", "smain");
  m.append(mkEl("b", "", title));
  if (sub) m.append(mkEl("div", "src", sub));
  r.append(m);
  for (const [label, fn] of buttons) {
    const b = mkEl("button", "", label);
    b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { showBanner({ level: "error", title: "Action failed", message: e.message }); } finally { b.disabled = false; } };
    r.append(b);
  }
  parent.append(r);
}
export async function renderLocalModels() {
  const my = ++lmToken, body = $("lmBody"), cfg = lmGet(), base = resolveBase(cfg.base, location.href);
  body.innerHTML = "";
  body.append(mkEl("div", "src", "Checking local folder and browser cache…"));
  const [files, probes] = await Promise.all([
    listCachedModelFiles().catch(() => []),
    Promise.all(state.models.map(m => probeLocal(m.id, base))),
  ]);
  if (my !== lmToken) return;
  const byRepo = groupByRepo(files);
  body.innerHTML = "";

  // settings
  const example = state.models[0]?.id || "owner/repository";
  const s1 = lmSection(body, "Local models folder",
    `Put a model's files in <code>./models/&lt;owner&gt;/&lt;repository&gt;/</code> in your project (same layout as the Hugging Face repository) and serve the project, ` +
    `for example at <code>${base}${example}/config.json</code>. A model found there loads from disk instead of being downloaded.`);
  const line = mkEl("div", "row"), lab = mkEl("label", "mecheck"), cb = mkEl("input");
  cb.type = "checkbox"; cb.checked = cfg.enabled;
  lab.append(cb, document.createTextNode("Use local models when available"));
  line.append(lab);
  s1.append(line);
  const line2 = mkEl("div", "row"), inp = mkEl("input"), save = mkEl("button", "", "Save & rescan");
  inp.type = "text"; inp.value = cfg.base; inp.style.flex = "1"; inp.spellcheck = false; inp.autocapitalize = "off";
  inp.placeholder = "models/  or  http://localhost:3000/models/";
  save.onclick = async () => {
    localStorage.lmCfg = JSON.stringify({ enabled: cb.checked, base: inp.value.trim() || DEFAULT_BASE });
    await pushLocalConfig();
    renderLocalModels();
  };
  line2.append(inp, save);
  s1.append(line2);
  if ("serviceWorker" in navigator && !navigator.serviceWorker.controller)
    s1.append(mkEl("div", "meerr", "The service worker isn't controlling this page yet. Reload once so local models can be used."));

  // models in the list
  const s2 = lmSection(body, "Your models");
  state.models.forEach((m, i) => {
    const p = probes[i], cached = byRepo.get(m.id);
    const state = cached ? "Stored in this browser" : p.ok && cfg.enabled ? "Will load from the local folder" : "Will download from Hugging Face";
    const sub = `${m.id}\n${state} · local folder: ${p.ok ? "found" : "not found (" + p.reason + ")"}${cached ? ` · browser cache: ${cached.files.length} files, ${fmtSize(cached.bytes)}` : ""}`;
    lmRow(s2, m.label, sub, cached ? [["Export ZIP", () => runModelExport([m.id])]] : []);
  });
  const known = new Set(state.models.map(m => m.id)), others = [...byRepo].filter(([id]) => !known.has(id));
  if (others.length) {
    const s3 = lmSection(body, "Other downloaded models");
    for (const [id, g] of others) lmRow(s3, id, `${g.files.length} files · ${fmtSize(g.bytes)}`, [["Export ZIP", () => runModelExport([id])]]);
  }

  // export all
  const s4 = lmSection(body, "Export",
    "A ZIP contains <code>models/&lt;owner&gt;/&lt;repository&gt;/…</code> with the files this browser downloaded. Unzip it in your project folder to use those models locally. Only the files that were actually loaded are included.");
  lmRow(s4, "All downloaded models", byRepo.size ? `${byRepo.size} model${byRepo.size === 1 ? "" : "s"} · ${fmtSize([...byRepo.values()].reduce((a, g) => a + g.bytes, 0))}` : "Nothing downloaded yet",
    byRepo.size ? [["Export all", () => runModelExport([...byRepo.keys()])]] : []);
}
function saveBlobAs(blob, name) {
  const a = mkEl("a");
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
}
async function runModelExport(repos) {
  if (lmCtl) return showBanner({ level: "warn", title: "An export is already running", timeout: 4000 });
  const name = repos.length === 1 ? repos[0].replace("/", "--") + ".zip" : "doclab-models.zip";
  let sink = null, finish = null, abort = null;
  if (window.showSaveFilePicker) {      // stream straight to disk (desktop Chromium); must be called right after the click
    try {
      const h = await showSaveFilePicker({ suggestedName: name, types: [{ description: "ZIP archive", accept: { "application/zip": [".zip"] } }] });
      const w = await h.createWritable();
      sink = fileSink(w); finish = () => w.close(); abort = () => w.abort().catch(() => {});
    } catch (e) { if (e.name === "AbortError") return; }
  }
  if (!sink) sink = blobSink();
  const ctl = (lmCtl = new AbortController()), box = $("lmProg");
  box.hidden = false; box.innerHTML = "";
  const text = mkEl("div", "src", "Preparing…"), bar = mkEl("div", "bar"), fill = mkEl("i"), cancel = mkEl("button", "", "Cancel");
  bar.append(fill); cancel.onclick = () => ctl.abort();
  const top = mkEl("div", "row"); top.append(text, cancel); text.style.flex = "1";
  box.append(top, bar);
  try {
    const all = await listCachedModelFiles(), files = all.filter(f => repos.includes(f.repo));
    if (!files.length) throw new Error("These models aren't stored in this browser.");
    const cache = await caches.open(MODEL_CACHE);
    const r = await exportModelsZip({
      cache, files, sink, signal: ctl.signal,
      onProgress: p => {
        text.textContent = `File ${Math.min(p.index + 1, p.count)} of ${p.count}: ${p.file.repo}/${p.file.path} (${fmtSize(p.bytes)} of ${fmtSize(p.total)})`;
        fill.style.width = (p.total ? Math.min(100, (100 * p.bytes) / p.total) : (100 * p.index) / p.count) + "%";
      },
    });
    if (finish) await finish(); else saveBlobAs(sink.toBlob(), name);
    showBanner({ level: "info", title: "Models exported", message: `${r.files} files, ${fmtSize(r.size)}. Unzip it in your project folder to get ./models/…`, timeout: 9000 });
  } catch (e) {
    await abort?.();
    if (e.name === "AbortError") showBanner({ level: "info", title: "Export cancelled", timeout: 4000 });
    else showBanner({ level: "error", title: "Export failed", message: e.message + (sink.toBlob ? " Very large archives can exceed what this browser can hold in memory; use a desktop Chromium browser to write straight to disk." : "") });
  } finally { lmCtl = null; box.hidden = true; }
}
