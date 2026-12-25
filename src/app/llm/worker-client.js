// Talks to the inference Web Worker.
import { dbg } from "../core/debug.js";
import { resolveDevice } from "./device.js";
import { state } from "../state.js";
import { showBanner } from "../ui/banner.js";

export const pending = new Map();
let nextId = 0;
export let worker = null, workerDevice = null;
// ORT can only start once per worker, so switching device (or falling back
// from WebGPU to WASM) needs a fresh worker.
function startWorker(device) {
  const replacing = !!worker;
  worker?.terminate();
  for (const [rid, h] of [...pending]) h({ rid, type: "error", message: "Worker restarted" });
  pending.clear();
  worker = new Worker(new URL("./worker.js", import.meta.url), { type: "module" });
  workerDevice = device;
  console.info("[worker] started for", device);
  if (replacing) { state.loadedId = null; state.loadedRuntime = ""; }
  worker.onmessage = ({ data }) => {
    if (data.type === "log") return dbg.addLog(data.level, "worker", [data.text]);
    pending.get(data.rid)?.(data);
  };
  worker.onerror = e => showBanner({
    level: "error",
    title: "Inference worker crashed",
    message: e.message || "The worker failed to start. Serve the app over localhost or HTTPS.",
  });
}
export const ensureWorker = device => { if (!worker || workerDevice !== device) startWorker(device); };
export function call(msg, onEvent) {
  if (!worker && msg.type === "dispose") return Promise.resolve({ type: "disposed" });
  if (!worker) startWorker(resolveDevice());
  return new Promise((resolve, reject) => {
    const rid = ++nextId;
    pending.set(rid, d => {
      if (d.type === "progress" || d.type === "token") return onEvent?.(d);
      pending.delete(rid);
      d.type === "error" ? reject(new Error(d.message)) : resolve(d);
    });
    worker.postMessage({ ...msg, rid });
  });
}
