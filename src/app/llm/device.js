// WebGPU/WASM detection and runtime preferences.
import { $ } from "../core/dom.js";
import { state } from "../state.js";

export let gpuOk = false, gpuName = "";
export const prefs = { device: localStorage.device || "auto", dtype: localStorage.dtype || "auto" };
// WebGPU probing can be slow, so it runs in the background; loading a model waits for it.
export const gpuReady = (async () => {
  try {
    const ad = await Promise.race([navigator.gpu?.requestAdapter(), new Promise(r => setTimeout(r, 4000))]);
    if (ad) {
      gpuOk = true;
      const info = ad.info || (await ad.requestAdapterInfo?.()) || {};
      gpuName = [info.vendor, info.architecture].filter(Boolean).join(" ");
    }
  } catch {}
  if (prefs.device === "webgpu" && !gpuOk) prefs.device = "auto";
  renderRuntime();
})();
export const resolveDevice = () => (prefs.device === "auto" ? (gpuOk ? "webgpu" : "wasm") : prefs.device);
export const runtimeKey = () => resolveDevice() + "|" + prefs.dtype;
export function syncThinkUI() {
  const m = state.models[state.active];
  const pairIdx = state.models.findIndex(x => x.id === m?.pair);
  $("thinkMode").checked = !!m?.thinking;
  $("thinkMode").disabled = pairIdx < 0 || state.loading || state.generating;
  $("showThink").checked = prefs.showThink;
  $("log").classList.toggle("hide-think", !prefs.showThink);
  $("log").querySelectorAll("dl-message").forEach(m => m.toggleAttribute("hide-reasoning", !prefs.showThink));
  $("budget").value = prefs.budget;
  $("budgetVal").textContent = prefs.budget;
  $("budgetRow").classList.toggle("off", !m?.thinking);
}
export function renderRuntime() {
  $("device").innerHTML = `
    <option value="auto">Device: auto (${gpuOk ? "WebGPU" : "WASM"})</option>
    <option value="webgpu" ${gpuOk ? "" : "disabled"}>WebGPU${gpuOk ? "" : " (unavailable)"}</option>
    <option value="wasm">WASM (CPU)</option>`;
  $("device").value = prefs.device;
  $("dtype").value = prefs.dtype;
  $("devInfo").textContent = gpuOk
    ? `WebGPU adapter detected${gpuName ? ": " + gpuName : ""}`
    : "No WebGPU adapter. Running on WASM (CPU).";
}
