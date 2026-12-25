// The model list and the current model selection.
import { DEFAULT_MODELS, isOldDefault } from "./models.js";
import { state } from "../state.js";

// one-time migration: a saved list that is just the old built-in models is dropped so the new defaults apply
try {
  const saved = JSON.parse(localStorage.models || "null");
  if (localStorage.modelsVer !== "2") { if (saved && isOldDefault(saved)) localStorage.removeItem("models"); localStorage.modelsVer = "2"; }
} catch { localStorage.removeItem("models"); }
state.models = (() => { try { const s = JSON.parse(localStorage.models || "null"); return Array.isArray(s) && s.length ? s : null; } catch { return null; } })() || structuredClone(DEFAULT_MODELS);
state.active = Math.min(Number(localStorage.sel || 0), state.models.length - 1);
state.loadedId = null, state.loadedRuntime = "";
state.loading = false, state.generating = false;
