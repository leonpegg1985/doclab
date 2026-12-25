// Model list helpers: defaults, validation and import/export (pure, no DOM).
export const DEFAULT_MODELS = [
  { label: "LFM2.5 230M", id: "LiquidAI/LFM2.5-230M-ONNX", thinking: false },
  { label: "LFM2.5 350M", id: "onnx-community/LFM2.5-350M-ONNX", thinking: false },
  { label: "LFM2.5 1.2B Instruct", id: "LiquidAI/LFM2.5-1.2B-Instruct-ONNX", thinking: false, pair: "LiquidAI/LFM2.5-1.2B-Thinking-ONNX" },
  { label: "LFM2.5 1.2B Thinking", id: "LiquidAI/LFM2.5-1.2B-Thinking-ONNX", thinking: true, pair: "LiquidAI/LFM2.5-1.2B-Instruct-ONNX" },
  { label: "LFM3 VL 2B", id: "LiquidAI/LFM3-VL-2B", thinking: true },
];

// The built-in list before this version. A saved copy of exactly these models is replaced by the new defaults.
const OLD_DEFAULT_IDS = new Set(["onnx-community/LFM2.5-230M-ONNX", "onnx-community/LFM2.5-350M-ONNX", "LiquidAI/LFM2.5-1.2B-Instruct-ONNX", "LiquidAI/LFM2.5-1.2B-Thinking-ONNX"]);
export const isOldDefault = list => Array.isArray(list) && list.length === OLD_DEFAULT_IDS.size && list.every(m => OLD_DEFAULT_IDS.has(m?.id));

const ID_RE = /^[A-Za-z0-9][\w.-]*\/[\w.-]+$/;

export const cleanModel = m => {
  const out = { label: String(m.label ?? "").trim(), id: String(m.id ?? "").trim(), thinking: !!m.thinking };
  const pair = String(m.pair ?? "").trim();
  if (pair) out.pair = pair;
  return out;
};

// One array of error messages per model.
export function validateModels(list) {
  const seen = new Map();
  list.forEach((m, i) => { const id = String(m.id ?? "").trim(); if (id) seen.set(id, (seen.get(id) || 0) + 1); });
  return list.map(m => {
    const e = [], id = String(m.id ?? "").trim(), label = String(m.label ?? "").trim(), pair = String(m.pair ?? "").trim();
    if (!label) e.push("Enter a name.");
    if (!id) e.push("Enter a model ID.");
    else if (!ID_RE.test(id)) e.push("Use the form owner/repository.");
    else if (seen.get(id) > 1) e.push("This ID is used more than once.");
    if (pair) {
      if (pair === id) e.push("A model can't pair with itself.");
      else if (!seen.has(pair)) e.push("The paired model isn't in the list.");
    }
    return e;
  });
}
export const hasErrors = list => !list.length || validateModels(list).some(e => e.length);

export function moveItem(arr, i, d) {
  const j = i + d;
  if (j < 0 || j >= arr.length) return arr;
  [arr[i], arr[j]] = [arr[j], arr[i]];
  return arr;
}

// Accepts a bare array or { models: [...] }. Entries that aren't objects are dropped.
export function parseModelsJson(text) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("The file is not valid JSON."); }
  const raw = Array.isArray(data) ? data : Array.isArray(data?.models) ? data.models : null;
  if (!raw) throw new Error("Expected a list of models.");
  const list = raw.filter(m => m && typeof m === "object" && !Array.isArray(m)).map(cleanModel);
  if (!list.length) throw new Error("The file contains no models.");
  return { list, dropped: raw.length - list.length };
}
export const serializeModels = list => JSON.stringify(list.map(cleanModel), null, 2);
