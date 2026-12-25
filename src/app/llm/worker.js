import {
  pipeline, TextStreamer, InterruptableStoppingCriteria, env,
} from "https://cdn.jsdelivr.net/npm/@huggingface/transformers";

import { createModelFolderCache } from "./model-folder-cache.js";

env.allowLocalModels = false;
env.useBrowserCache = true;

// With a folder handle, model files are read from (and saved to) that folder instead of the browser cache.
// useBrowserCache has to be off, because Transformers.js looks at the browser cache before a custom one.
async function useModelFolder(handle) {
  if (!handle) { env.customCache = null; env.useCustomCache = false; env.useBrowserCache = true; return; }
  if ((await handle.queryPermission?.({ mode: "readwrite" })) !== "granted")
    throw new Error("The model folder needs permission again: open Local models & export and press Reconnect.");
  env.customCache = createModelFolderCache(handle);
  env.useCustomCache = true;
  env.useBrowserCache = false;
}

// forward console output and errors to the page's debug panel
const fmtArg = a => typeof a === "string" ? a : a instanceof Error ? (a.stack || a.message) : (() => { try { return JSON.stringify(a); } catch { return String(a); } })();
for (const level of ["log", "info", "warn", "error", "debug"]) {
  const orig = console[level].bind(console);
  console[level] = (...a) => {
    orig(...a);
    try { self.postMessage({ type: "log", level, text: a.map(fmtArg).join(" ").slice(0, 4000) }); } catch {}
  };
}
self.addEventListener("error", e => console.error("Uncaught:", e.message));
self.addEventListener("unhandledrejection", e => console.error("Unhandled rejection:", e.reason));

let gen = null, genKey = null, runtimeDevice = null;
const stopper = new InterruptableStoppingCriteria();
const post = (rid, msg) => self.postMessage({ rid, ...msg });

// ONNX Runtime starts once per worker. The default WASM build is the "asyncify"
// one made for WebGPU and has no CPU kernel for GatherBlockQuantized (used by the
// quantized embedding in q4 models). On WASM we point ORT at the plain build instead.
function configureRuntime(device) {
  if (runtimeDevice) return;
  runtimeDevice = device;
  if (device !== "wasm") return;
  const ort = env.backends.onnx;
  const v = ort?.versions?.web;
  if (!v) return;
  const dist = `https://cdn.jsdelivr.net/npm/onnxruntime-web@${v}/dist/`;
  ort.wasm.wasmPaths = {
    mjs: `${dist}ort-wasm-simd-threaded.mjs`,
    wasm: `${dist}ort-wasm-simd-threaded.wasm`,
  };
}

const build = (id, device, dtype, rid) =>
  pipeline("text-generation", id, {
    device,
    dtype,
    progress_callback: p => post(rid, { type: "progress", p }),
  });

self.onmessage = async ({ data }) => {
  const { type, rid } = data;
  try {
    if (type === "load") {
      const { id, device } = data;
      const key = [id, device, data.dtype].join("|");
      if (gen && genKey === key) return post(rid, { type: "ready", device, dtype: data.dtype });
      await useModelFolder(data.modelFolder ?? null);
      if (runtimeDevice && runtimeDevice !== device)
        throw new Error("Worker runtime was started for " + runtimeDevice + "; restart required.");
      configureRuntime(device);
      await gen?.dispose?.(); gen = null; genKey = null;

      const dtypes = data.dtype === "auto"
        ? (device === "webgpu" ? ["q4f16"] : ["q4", "q8"])
        : [data.dtype];
      let used = null, lastErr = null;
      for (const dt of dtypes) {
        try { gen = await build(id, device, dt, rid); used = dt; break; }
        catch (e) { lastErr = e; gen = null; }
      }
      if (!gen) throw lastErr;
      genKey = key;
      post(rid, { type: "ready", device, dtype: used });
    }

    else if (type === "generate") {
      if (!gen) throw new Error("No model loaded");
      stopper.reset();
      let n = 0;
      const t0 = performance.now();
      const streamer = new TextStreamer(gen.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: false,
        token_callback_function: () => { n++; },
        callback_function: text => post(rid, {
          type: "token",
          n,
          text: text.replace(/<\|im_end\|>|<\|endoftext\|>/g, ""),
        }),
      });
      await gen(data.messages, {
        max_new_tokens: data.maxTokens,
        do_sample: false,
        repetition_penalty: 1.05,
        streamer,
        stopping_criteria: stopper,
      });
      post(rid, { type: "done", n, ms: performance.now() - t0 });
    }

    else if (type === "interrupt") {
      stopper.interrupt();
    }

    else if (type === "dispose") {
      await gen?.dispose?.(); gen = null; genKey = null;
      post(rid, { type: "disposed" });
    }
  } catch (e) {
    post(rid, { type: "error", message: e?.message || String(e) });
  }
};
