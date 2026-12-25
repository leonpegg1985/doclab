// Downloading a model straight into the model folder. No DOM; fetch is passed in so it can be tested.
// Files are streamed to disk chunk by chunk, so a download is limited by free disk space, not by browser storage or memory.
import { safeSegment } from "../db/folder-store.js";
import { sizeInFolder, writeFileFromStream } from "./model-folder-cache.js";

export const HF_API = "https://huggingface.co/api/models/";
export const HF_HOST = "https://huggingface.co/";

// ONNX files are named model<suffix>.onnx (and .onnx_data for weights stored beside it). The suffix says which precision they are.
const SUFFIX = { fp16: "fp16", int8: "int8", uint8: "uint8", quantized: "q8", q4: "q4", q4f16: "q4f16", bnb4: "bnb4" };
export const PRECISIONS = ["q4f16", "q4", "q8", "fp16", "fp32", "int8", "uint8", "bnb4"];

// "onnx/model_q4f16.onnx_data" -> "q4f16"; "onnx/model.onnx" -> "fp32"; anything that is not an ONNX file -> null
export function precisionOf(path) {
  const file = path.split("/").pop();
  if (!/\.onnx(_data(_\d+)?)?$/.test(file)) return null;
  const base = file.replace(/\.onnx(_data(_\d+)?)?$/, "");
  const m = /^(.*?)(?:_(fp16|int8|uint8|quantized|q4f16|q4|bnb4))?$/.exec(base);
  return (m && m[2] && SUFFIX[m[2]]) || "fp32";
}

// The precisions to pre-select for the Precision setting: "auto" loads q4f16 on WebGPU and q4 (then q8) on WASM
export const defaultPrecisions = pref => (pref === "auto" || !pref ? ["q4f16", "q4"] : [pref]);

// files: [{ path, size }] of the repository -> what to offer
// shared: files every precision needs (config, tokenizer, ...), variants: Map(precision -> { files, bytes })
const SKIP_SHARED = /(^|\/)(\.[^/]*|README(\.[^/]*)?|LICENSE[^/]*|[^/]*\.(md|png|jpe?g|gif|svg|safetensors|bin|gguf|pt|pth|h5|msgpack))$/i;
export function groupFiles(files) {
  const shared = [], variants = new Map();
  for (const f of files) {
    const p = precisionOf(f.path);
    if (p) { const v = variants.get(p) || { files: [], bytes: 0 }; v.files.push(f); v.bytes += f.size || 0; variants.set(p, v); }
    else if (!SKIP_SHARED.test(f.path)) shared.push(f);
  }
  return { shared, variants };
}
export function planDownload(files, precisions) {
  const { shared, variants } = groupFiles(files), picked = new Set(precisions);
  const chosen = [...shared, ...[...variants].filter(([p]) => picked.has(p)).flatMap(([, v]) => v.files)];
  return { files: chosen, bytes: chosen.reduce((a, f) => a + (f.size || 0), 0) };
}

const resolveUrl = (id, path) => `${HF_HOST}${id.split("/").map(encodeURIComponent).join("/")}/resolve/main/${path.split("/").map(encodeURIComponent).join("/")}`;

// Every file of a model repository on the Hub: [{ path, size }]
export async function listRepoFiles(id, fetchFn = fetch, signal) {
  if (!/^[\w.-]+\/[\w.-]+$/.test(id)) throw new Error(`“${id}” is not a Hugging Face model id (owner/repository).`);
  let url = `${HF_API}${id}/tree/main?recursive=true`;
  const out = [];
  for (let page = 0; url && page < 50; page++) {
    const r = await fetchFn(url, { signal });
    if (r.status === 404) throw new Error(`The model “${id}” was not found on Hugging Face.`);
    if (!r.ok) throw new Error(`Hugging Face answered ${r.status} when listing “${id}”.`);
    for (const e of await r.json()) if (e.type === "file") out.push({ path: e.path, size: e.lfs?.size ?? e.size ?? 0 });
    url = /<([^>]+)>;\s*rel="next"/.exec(r.headers.get("link") || "")?.[1] || "";
  }
  return out;
}

// Downloads files into <root>/<owner>/<repo>/…, skipping the ones already there with the right size.
// onProgress receives { status: "initiate" | "progress" | "done", file, loaded, total }, the same shape the model download panel shows.
export async function downloadFiles({ root, id, files, fetchFn = fetch, signal, onProgress }) {
  const result = { downloaded: 0, skipped: 0, bytes: 0 };
  for (const f of files) {
    if (signal?.aborted) throw new DOMException("Download cancelled", "AbortError");
    onProgress?.({ status: "initiate", file: f.path });
    if (f.size && (await sizeInFolder(root, id, f.path)) === f.size) {
      result.skipped++;
      onProgress?.({ status: "progress", file: f.path, loaded: f.size, total: f.size });
      onProgress?.({ status: "done", file: f.path });
      continue;
    }
    const res = await fetchFn(resolveUrl(id, f.path), { signal });
    if (!res.ok) throw new Error(`${f.path}: Hugging Face answered ${res.status}.`);
    const total = f.size || Number(res.headers.get("content-length")) || 0;
    const segs = [...id.split("/"), ...f.path.split("/")].map(safeSegment);
    result.bytes += await writeFileFromStream(root, segs, res.body, { total: f.size || 0, signal, onProgress: p => onProgress?.({ status: "progress", file: f.path, loaded: p.loaded, total: total || p.total }) });
    result.downloaded++;
    onProgress?.({ status: "done", file: f.path });
  }
  return result;
}
