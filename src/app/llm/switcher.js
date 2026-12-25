// Model cards, loading and switching models.
import { renderModelSelect } from "../chat/head.js";
import { $ } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { gpuReady, prefs, renderRuntime, resolveDevice, runtimeKey, syncThinkUI } from "./device.js";
import { makeTracker } from "./download.js";
import { folderHasModel } from "./model-folder-cache.js";
import { modelFolder, modelFolderHandle, modelFolderProblem } from "./model-folder.js";
import { call, ensureWorker } from "./worker-client.js";
import { state } from "../state.js";
import { friendlyError, hideBanner, showBanner } from "../ui/banner.js";

export async function cachedIds() {
  if (modelFolder.mode === "folder") {          // the folder replaces the browser cache
    const handle = modelFolderHandle(), found = new Set();
    if (handle) for (const m of state.models) if (await folderHasModel(handle, m.id).catch(() => false)) found.add(m.id);
    return found;
  }
  try {
    if (!(await caches.has("transformers-cache"))) return new Set();      // do not create an empty cache just to look
    const c = await caches.open("transformers-cache");
    const urls = (await c.keys()).map(r => r.url);
    return new Set(state.models.filter(m => urls.some(u => u.includes(m.id))).map(m => m.id));
  } catch { return new Set(); }
}
export async function renderModels() {
  syncThinkUI();
  const cached = await cachedIds();
  state.cachedSet = cached;
  renderModelSelect();
  $("models").innerHTML = "";
  state.models.forEach((m, i) => {
    const isLoaded = state.loadedId === m.id;
    const el = document.createElement("div");
    el.className = "mcard" + (isLoaded ? " active" : "") + (state.loading || state.generating ? " busy" : "");
    el.innerHTML = `<div><b></b><small></small></div><div></div>`;
    el.querySelector("b").textContent = m.label;
    el.querySelector("small").textContent = m.id;
    const tags = el.lastChild;
    if (m.thinking) tags.insertAdjacentHTML("beforeend", `<span class="tag think">thinking</span> `);
    tags.insertAdjacentHTML("beforeend",
      isLoaded ? `<span class="tag ok">active</span>` :
      cached.has(m.id) ? `<span class="tag ok">offline ready</span>` :
      `<span class="tag">download</span>`);
    el.onclick = () => switchModel(i);
    el.tabIndex = 0;
    el.setAttribute("role", "button");
    el.onkeydown = e => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); switchModel(i); } };
    $("models").append(el);
  });
}
export async function loadModel() {
  await gpuReady;
  const m = state.models[state.active];
  if (state.loadedId === m.id && state.loadedRuntime === runtimeKey()) return;
  $("status").textContent = "Loading " + m.label + "…";
  const tracker = makeTracker(m.label);
  try {
    const problem = modelFolderProblem();
    if (problem) throw new Error(problem);
    const loadOn = device => {
      hooks.emit("model:loading", { model: m, device, dtype: prefs.dtype });
      console.info(`[model] loading ${m.id} on ${device} (precision ${prefs.dtype})`);
      ensureWorker(device);
      return call({ type: "load", id: m.id, device, dtype: prefs.dtype, modelFolder: modelFolderHandle() }, d => tracker.onProgress(d.p));
    };
    let r, fellBack = false, reason = "";
    try {
      r = await loadOn(resolveDevice());
    } catch (e) {
      if (resolveDevice() !== "webgpu") throw e;
      fellBack = true; reason = e.message.slice(0, 160);
      r = await loadOn("wasm");
    }
    state.loadedId = m.id;
    state.loadedRuntime = runtimeKey();
    hooks.emit("model:ready", { model: m, device: r.device, dtype: r.dtype });
    console.info(`[model] ready: ${m.id} · ${r.device} · ${r.dtype}${fellBack ? " (fallback from WebGPU: " + reason + ")" : ""}`);
    tracker.finish(true);
    $("status").textContent =
      `${m.label} ready · ${r.device.toUpperCase()} · ${r.dtype}` +
      (fellBack ? " (WebGPU failed, fell back to WASM)" : "");
    if (fellBack) {
      showBanner({
        level: "warn",
        title: "Switched to WASM (CPU)",
        message: `WebGPU failed for ${m.label}${reason ? ": " + reason : ""}. Generation will be slower.`,
        action: { label: "Retry WebGPU", run: () => { $("device").value = "webgpu"; onRuntimeChange(); } },
      });
    } else hideBanner();
  } catch (e) {
    state.loadedId = null; state.loadedRuntime = "";
    console.error("[model] load failed:", e);
    tracker.finish(false);
    $("status").textContent = `Failed to load ${m.label}`;
    showBanner({
      level: "error",
      title: `Couldn't load ${m.label}`,
      message: friendlyError(e.message),
      action: { label: "Retry", run: () => loadModel().then(renderModels).catch(() => {}) },
    });
    throw e;
  }
}
export async function switchModel(i) {
  if (state.loading || state.generating) return;
  if (state.loadedId === state.models[i].id && state.loadedRuntime === runtimeKey()) return;
  state.active = i; localStorage.sel = i;
  state.loading = true;
  await call({ type: "dispose" }).catch(() => {});
  state.loadedId = null; state.loadedRuntime = "";
  renderModels();
  try { await loadModel(); } catch {}
  state.loading = false;
  renderModels();
}
export async function onRuntimeChange() {
  prefs.device = $("device").value;
  prefs.dtype = $("dtype").value;
  localStorage.device = prefs.device;
  localStorage.dtype = prefs.dtype;
  if (state.generating || state.loading) { renderRuntime(); return; }
  if (state.loadedId) {
    state.loading = true; renderModels();
    await call({ type: "dispose" }).catch(() => {});
    state.loadedId = null; state.loadedRuntime = "";
    try { await loadModel(); } catch {}
    state.loading = false; renderModels();
  }
}
