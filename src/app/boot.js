// Start-up sequence.
import { initChats } from "./chat/session.js";
import { hooks } from "./core/hooks.js";
import { libsFailed, loadLibs } from "./core/libs.js";
import { idle, nextPaint, splash } from "./core/scheduler.js";
import { dbReady } from "./db/idb.js";
import { folder, initFolderStorage } from "./docs/folder-storage.js";
import { loadDocs, runIndexing } from "./docs/library.js";
import { renderList } from "./docs/list.js";
import { makeExt } from "./extensions/bridge.js";
import { gpuOk, gpuReady, renderRuntime } from "./llm/device.js";
import { announceModelFolder, initModelFolder, modelFolder } from "./llm/model-folder.js";
import { renderModels } from "./llm/switcher.js";
import { announceFolderStatus, renderDocStoragePanel } from "./settings/docs-storage-panel.js";
import { state } from "./state.js";
import { showBanner } from "./ui/banner.js";
import { applyView } from "./ui/views.js";

// Startup is staged: the splash covers only what is needed to show a usable UI (storage, chat, document list).
// Indexing, the knowledge graph, service worker and extensions then load in the background.
export async function boot() {
  splash.set("Loading libraries…", 8);
  const libs = loadLibs();
  splash.set("Opening storage…", 16);
  await dbReady;
  await initFolderStorage();
  await initModelFolder();            // model files may live in a folder on the user's disk (opt-in)           // pages may live in a folder on the user's disk (opt-in)
  await libs;
  splash.set("Restoring your chat…", 30);
  await nextPaint();
  await initChats();
  applyView();
  renderRuntime();
  renderModels();

  splash.set("Loading documents…", 42);
  let lastPaint = 0;
  await loadDocs(async n => {
    const now = performance.now();
    if (now - lastPaint > 150) { lastPaint = now; splash.set(`Loading documents… ${n.toLocaleString()}`, Math.min(85, 42 + n / 40)); await nextPaint(); }
  });
  splash.set("Building the document tree…", 90);
  await nextPaint();
  renderList();
  splash.set("Ready", 100);
  splash.hide();
  hooks.emit("docs:changed", { count: state.docs.length });
  renderDocStoragePanel();

  if (libsFailed) showBanner({ level: "warn", title: "Formatting libraries unavailable", message: "Pages and answers show as plain text until the app has loaded online once.", timeout: 10000 });
  const needsAttention = s => ["needs-permission", "missing", "unsupported"].includes(s);
  const folderIssue = needsAttention(folder.status);                                  // the banner has room for one message: a folder problem wins
  announceFolderStatus();
  if (!folderIssue) announceModelFolder(showBanner, renderModels);   // the banner has room for one message: the documents folder comes first
  gpuReady.then(() => { if (!gpuOk && !folderIssue && !needsAttention(modelFolder.status)) showBanner({ level: "info", title: "WebGPU not available", message: "Running on WASM (CPU). Larger models will be slow.", timeout: 8000 }); });
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(e => console.warn("[sw] registration failed:", e));
  navigator.storage?.persist?.();

  idle(() => runIndexing());
  state.ext = makeExt();
  await state.ext.start({ safe: new URLSearchParams(location.search).has("safe") });
  hooks.emit("app:ready", {});
  console.info(`[boot] interactive in ${Math.round(performance.now())} ms`);
}
