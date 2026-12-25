// Local model folder and model export.
import { $, mkEl } from "../core/dom.js";
import { pickFolder, supported } from "../db/folder-access.js";
import { prefs } from "./device.js";
import { DEFAULT_BASE, MODEL_CACHE, blobSink, exportModelsZip, fileSink, groupByRepo, listCachedModelFiles, probeLocal, resolveBase } from "./localmodels.js";
import { PRECISIONS, defaultPrecisions, downloadFiles, groupFiles, listRepoFiles, planDownload } from "./model-download.js";
import { listModelFolder } from "./model-folder-cache.js";
import { connectModelFolder, modelFolder, modelFolderHandle, reconnectModelFolder, useBrowserCache } from "./model-folder.js";
import { renderModels } from "./switcher.js";
import { fmtSize } from "../settings/explorer.js";
import { state } from "../state.js";
import { showBanner } from "../ui/banner.js";
import { closeDrawers } from "../ui/drawers.js";
import { ask } from "../ui/dialogs.js";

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
export function openLocalModels() { closeDrawers(); $("lmPanel").show(); renderLocalModels(); }
export function closeLocalModels() { $("lmPanel").close(); }
$("lmPanel").addEventListener("dl-close", () => { lmToken++; });       // however it closes, stop any scan in progress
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
  const folderHandle = modelFolderHandle();
  const [files, probes, folderRepos] = await Promise.all([
    listCachedModelFiles().catch(() => []),
    Promise.all(state.models.map(m => probeLocal(m.id, base))),
    folderHandle ? listModelFolder(folderHandle).catch(() => new Map()) : new Map(),
  ]);
  if (my !== lmToken) return;
  const byRepo = groupByRepo(files);
  body.innerHTML = "";

  renderModelFolderSection(body);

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
    const p = probes[i], cached = byRepo.get(m.id), inFolder = folderRepos.get(m.id);
    if (modelFolder.mode === "folder") {          // the model folder replaces the browser cache
      const ready = inFolder?.onnx && inFolder.config;
      const where = ready ? `In the model folder · ${inFolder.files} files, ${fmtSize(inFolder.bytes)}` : inFolder ? `Incomplete in the model folder (${inFolder.files} files, ${fmtSize(inFolder.bytes)})` : "Not in the model folder yet (it is saved there the first time it loads)";
      lmRow(s2, m.label, `${m.id}\n${where}`, folderHandle ? [["Download to folder…", () => downloadToFolder(m)]] : []);
      return;
    }
    const state = cached ? "Stored in this browser" : p.ok && cfg.enabled ? "Will load from the local folder" : "Will download from Hugging Face";
    const sub = `${m.id}\n${state} · local folder: ${p.ok ? "found" : "not found (" + p.reason + ")"}${cached ? ` · browser cache: ${cached.files.length} files, ${fmtSize(cached.bytes)}` : ""}`;
    lmRow(s2, m.label, sub, cached ? [["Export ZIP", () => runModelExport([m.id])]] : []);
  });
  const known = new Set(state.models.map(m => m.id));
  const folderOthers = [...folderRepos].filter(([id]) => !known.has(id));
  if (folderOthers.length) {
    const s3 = lmSection(body, "Other models in the model folder");
    for (const [id, g] of folderOthers) lmRow(s3, id, `${g.files} files · ${fmtSize(g.bytes)}`);
  }
  const others = [...byRepo].filter(([id]) => !known.has(id));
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
// ── model folder: keep models on the user's disk instead of the browser cache ──
function renderModelFolderSection(body) {
  const s = lmSection(body, "Model storage");
  const note = text => s.append(mkEl("div", "src", text));
  const buttons = (...items) => { const r = mkEl("div", "row"); for (const [label, fn] of items) { const b = mkEl("button", "", label); b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { showBanner({ level: "error", title: "Action failed", message: e.message }); } finally { b.disabled = false; } }; r.append(b); } s.append(r); };
  if (modelFolder.mode === "browser") {
    note("Downloaded models are kept in this browser's cache, which has a size limit. Keep them in a folder on your computer instead to download and use larger models. The folder uses the same layout as ./models/ and the ZIP export (<owner>/<repository>/…).");
    if (!supported()) note("This browser can't open folders. Chrome, Edge and other Chromium browsers can.");
    else buttons(["📁 Store models in a folder…", chooseModelFolder]);
    return;
  }
  note(`📁 ${modelFolder.name || "folder"}`);
  if (modelFolder.status === "connected") {
    note("Models are read from this folder, and a model that isn't in it is saved there when it first loads. The browser cache isn't used.");
    buttons(["Use the browser cache instead", backToBrowserCache]);
  } else if (modelFolder.status === "needs-permission") {
    note("The browser needs your permission to open this folder again. Models can't load until you allow it.");
    buttons(["Reconnect", async () => { if (await reconnectModelFolder()) { renderLocalModels(); renderModels(); } else showBanner({ level: "warn", title: "Folder not reconnected", message: "Permission to use the folder was not given.", timeout: 7000 }); }], ["Use the browser cache instead", backToBrowserCache]);
  } else if (modelFolder.status === "unsupported") {
    note("This browser can't open folders, so models in the folder can't be used.");
    buttons(["Use the browser cache instead", backToBrowserCache]);
  } else {
    note("The folder is no longer remembered by the browser. Choose it again.");
    buttons(["📁 Choose the folder…", chooseModelFolder], ["Use the browser cache instead", backToBrowserCache]);
  }
}
async function chooseModelFolder() {
  const handle = await pickFolder(globalThis, "doclab-models");        // first, so the picker opens straight from the click
  if (!handle) return;
  const v = await ask({
    title: `Store models in “${handle.name}”?`,
    message: "Models in this folder are used instead of downloading them, and models you load or download are saved there instead of in the browser cache. Models already in the browser cache are not moved.",
    ok: "Use this folder",
  });
  if (!v) return;
  await connectModelFolder(handle);
  state.loadedId = null;           // the loaded model came from the old place; load it again from the folder when it is next used
  renderLocalModels(); renderModels();
}
async function backToBrowserCache() {
  if (!(await ask({ title: "Use the browser cache again?", message: "The files in the folder are not deleted. Models are downloaded into the browser cache from now on.", ok: "Use the browser cache" }))) return;
  await useBrowserCache();
  renderLocalModels(); renderModels();
}
// Streams a model's files into the folder, with a choice of precisions (a model has several, and some are many gigabytes)
async function downloadToFolder(m) {
  const handle = modelFolderHandle();
  if (!handle) throw new Error("The model folder isn't connected.");
  if (lmCtl) return showBanner({ level: "warn", title: "A download or export is already running", timeout: 4000 });
  const files = await listRepoFiles(m.id), { shared, variants } = groupFiles(files);
  const order = PRECISIONS.filter(p => variants.has(p));
  if (!order.length) throw new Error(`${m.id} has no ONNX files to download.`);
  const want = new Set(defaultPrecisions(prefs.dtype).filter(p => variants.has(p)));
  if (!want.size) want.add(order[0]);
  const sharedBytes = shared.reduce((a, f) => a + (f.size || 0), 0);
  const v = await ask({
    title: `Download ${m.label} to “${modelFolder.name}”`,
    message: `Pick the precisions to download (${fmtSize(sharedBytes)} of tokenizer and config files are always included). Files already in the folder are skipped.`,
    fields: order.map(p => ({ id: p, type: "check", label: `${p} · ${fmtSize(variants.get(p).bytes)}`, value: want.has(p) })),
    ok: "Download",
  });
  if (!v) return;
  const chosen = order.filter(p => v[p]);
  if (!chosen.length) throw new Error("Pick at least one precision.");
  const plan = planDownload(files, chosen);
  const ctl = (lmCtl = new AbortController()), box = $("lmProg");
  box.hidden = false; box.innerHTML = "";
  const text = mkEl("div", "src", "Starting…"), bar = mkEl("div", "bar"), fill = mkEl("i"), cancel = mkEl("button", "", "Cancel");
  bar.append(fill); cancel.onclick = () => ctl.abort();
  const top = mkEl("div", "row"); top.append(text, cancel); text.style.flex = "1";
  box.append(top, bar);
  const loaded = new Map();
  try {
    const r = await downloadFiles({
      root: handle, id: m.id, files: plan.files, signal: ctl.signal,
      onProgress: p => {
        if (p.status === "progress") loaded.set(p.file, p.loaded);
        const sum = [...loaded.values()].reduce((a, b) => a + b, 0);
        text.textContent = `${p.file.split("/").pop()} · ${fmtSize(sum)} of ${fmtSize(plan.bytes)}`;
        fill.style.width = (plan.bytes ? Math.min(100, (100 * sum) / plan.bytes) : 0) + "%";
      },
    });
    showBanner({ level: "info", title: `${m.label} is in the model folder`, message: `${r.downloaded} files downloaded (${fmtSize(r.bytes)})${r.skipped ? `, ${r.skipped} already there` : ""}.`, timeout: 9000 });
  } catch (e) {
    if (e.name === "AbortError") showBanner({ level: "info", title: "Download cancelled", message: "Files that finished are kept; run it again to continue.", timeout: 6000 });
    else throw e;
  } finally { lmCtl = null; box.hidden = true; renderLocalModels(); renderModels(); }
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
