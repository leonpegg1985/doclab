// The debug panel.
import { dbg } from "../core/debug.js";
import { $ } from "../core/dom.js";
import { gpuName, gpuOk, prefs, resolveDevice } from "../llm/device.js";
import { fmt } from "../llm/download.js";
import { pending, workerDevice } from "../llm/worker-client.js";
import { webPrefs } from "../search/web.js";
import { state } from "../state.js";

export const dbgOn = new Set(["log", "info", "warn", "error"]);
state.dbgWorker = true, state.dbgTimer = null, state.dbgTabName = "console", state.lastState = {};
const hhmmss = t => new Date(t).toISOString().slice(11, 23);
export const dbgVisible = e => dbgOn.has(e.level) && (state.dbgWorker || e.src !== "worker");
export function dbgRow(e) {
  const r = document.createElement("div");
  r.className = "lg lv-" + e.level;
  r.textContent = `${hhmmss(e.t)} ${e.level.toUpperCase()} ${e.src === "worker" ? "[worker] " : ""}${e.text}`;
  return r;
}
export function dbgRender() {
  const box = $("dbgLog");
  box.innerHTML = "";
  const f = document.createDocumentFragment();
  dbg.entries.filter(dbgVisible).slice(-500).forEach(e => f.append(dbgRow(e)));
  box.append(f);
  box.scrollTop = box.scrollHeight;
}
export function updateBadge() {
  const b = $("dbgBadge");
  b.hidden = !dbg.errCount;
  b.textContent = dbg.errCount > 99 ? "99+" : dbg.errCount;
}
export async function collectState() {
  const m = state.models[state.active] || {};
  const s = {};
  s["Model · selected"] = `${m.label || "–"} (${m.id || "–"})`;
  s["Model · loaded"] = state.loadedId || "none";
  s["Model · state"] = state.loading ? "loading" : state.generating ? "generating" : state.loadedId ? "ready" : "idle";
  s["Model · thinking"] = m.thinking ? `yes, budget ${prefs.budget}` : "no";
  s["Runtime · requested"] = `${prefs.device} → ${resolveDevice()}, precision ${prefs.dtype}`;
  s["Runtime · loaded as"] = state.loadedRuntime || "–";
  s["Worker · device"] = workerDevice || "–";
  s["Worker · pending calls"] = pending.size;
  s["WebGPU"] = gpuOk ? `available${gpuName ? " (" + gpuName + ")" : ""}` : "not available";
  s["WASM threads"] = (crossOriginIsolated ? "cross-origin isolated" : "not isolated (single thread)") +
    `, ${navigator.hardwareConcurrency || "?"} cores`;
  s["Device memory"] = navigator.deviceMemory ? navigator.deviceMemory + " GB (approx.)" : "n/a";
  s["Library"] = `${state.docs.length} docs, ${state.index.length} chunks, ${state.stats.N} indexed`;
  s["Chat"] = `${state.history.length} messages in context`;
  s["Web search"] = `${webPrefs.provider}, auto ${webPrefs.auto ? "on" : "off"}`;
  s["Network"] = navigator.onLine ? "online" : "offline";
  try {
    const est = await navigator.storage?.estimate?.();
    s["Storage"] = est ? `${fmt(est.usage)} of ${fmt(est.quota)}` : "n/a";
    s["Storage · persistent"] = (await navigator.storage?.persisted?.()) ? "yes" : "no";
  } catch {}
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    s["Service worker"] = reg
      ? `${reg.active?.state || "installing"}, ${navigator.serviceWorker.controller ? "controlling this page" : "not controlling yet"}`
      : "not registered";
    const names = await caches.keys();
    s["Caches"] = names.join(", ") || "none";
    if (names.includes("transformers-cache")) {
      const c = await caches.open("transformers-cache");
      s["Model files cached"] = (await c.keys()).length;
    }
  } catch {}
  s["Offline-ready models"] = [...state.cachedSet].join(", ") || "none";
  s["User agent"] = navigator.userAgent;
  return s;
}
export async function renderState() {
  state.lastState = await collectState();
  const box = $("dbgKV");
  box.innerHTML = "";
  for (const [k, v] of Object.entries(state.lastState)) {
    const r = document.createElement("div");
    r.className = "kv";
    r.innerHTML = "<b></b><span></span>";
    r.firstChild.textContent = k;
    r.lastChild.textContent = String(v);
    box.append(r);
  }
}
export function dbgTab(name) {
  state.dbgTabName = name;
  document.querySelectorAll("#dbgHead .tab").forEach(b => b.classList.toggle("on", b.dataset.tab === name));
  $("dbgConsole").hidden = name !== "console";
  $("dbgState").hidden = name !== "state";
  clearInterval(state.dbgTimer);
  if (name === "console") dbgRender();
  else { renderState(); state.dbgTimer = setInterval(renderState, 1000); }
}
export const logText = () => dbg.entries.filter(dbgVisible)
  .map(e => `${hhmmss(e.t)} ${e.level.toUpperCase()} ${e.src === "worker" ? "[worker] " : ""}${e.text}`).join("\n");
export async function copyText(btn, text) {
  const label = btn.textContent;
  try { await navigator.clipboard.writeText(text); btn.textContent = "Copied ✓"; }
  catch { prompt("Copy:", text); }
  setTimeout(() => { btn.textContent = label; }, 1200);
}
