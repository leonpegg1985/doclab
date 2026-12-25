// Where model files are kept: the browser's cache (the default) or a folder on the user's disk (opt-in, File System Access API).
// The same folder is read by the inference worker (through createModelFolderCache) and written by the downloader.
import { askPermission, clearHandle, loadHandle, MODELS_KEY, permissionOf, saveHandle, supported } from "../db/folder-access.js";

// status: "browser" | "connected" | "needs-permission" | "missing" | "unsupported"
export const modelFolder = { mode: localStorage.modelStore === "folder" ? "folder" : "browser", status: "browser", name: localStorage.modelFolderName || "", handle: null };

export async function initModelFolder() {
  if (modelFolder.mode !== "folder") return;
  if (!supported()) { modelFolder.status = "unsupported"; return; }
  modelFolder.handle = await loadHandle(MODELS_KEY).catch(() => null);
  if (!modelFolder.handle) { modelFolder.status = "missing"; return; }
  modelFolder.name = modelFolder.handle.name;
  modelFolder.status = (await permissionOf(modelFolder.handle)) === "granted" ? "connected" : "needs-permission";
}

// the handle to give the worker, or null when models should use the browser cache
export const modelFolderHandle = () => (modelFolder.status === "connected" ? modelFolder.handle : null);

// While the folder is the chosen place but cannot be used, loading must fail clearly instead of quietly downloading into the browser cache.
export const modelFolderProblem = () => (modelFolder.mode === "folder" && modelFolder.status !== "connected"
  ? "The model folder isn't connected. Open Local models & export and reconnect it, or switch back to the browser cache."
  : null);

export async function connectModelFolder(handle) {
  if ((await permissionOf(handle)) !== "granted" && (await askPermission(handle)) !== "granted") throw new Error("Permission to use the folder was not given.");
  await saveHandle(handle, MODELS_KEY);
  localStorage.modelStore = "folder"; localStorage.modelFolderName = handle.name;
  Object.assign(modelFolder, { mode: "folder", status: "connected", name: handle.name, handle });
}

// Asks the browser to allow the remembered folder again. Must be called from a click.
export async function reconnectModelFolder() {
  if (!modelFolder.handle || (await askPermission(modelFolder.handle)) !== "granted") return false;
  modelFolder.status = "connected";
  return true;
}

export async function useBrowserCache() {
  localStorage.modelStore = "browser"; localStorage.removeItem("modelFolderName");
  Object.assign(modelFolder, { mode: "browser", status: "browser", name: "", handle: null });
  await clearHandle(MODELS_KEY).catch(() => {});
}

export function announceModelFolder(showBanner, onReconnected) {
  const t = { "needs-permission": ["Reconnect your model folder", `DocLab needs permission to open “${modelFolder.name}” again before it can load models.`, "Reconnect"],
    missing: ["Model folder not found", "The browser no longer remembers the model folder. Choose it again in Local models & export.", ""],
    unsupported: ["Model folder unavailable", "This browser can't open folders. Use Chrome or Edge, or switch back to the browser cache in Local models & export.", ""] }[modelFolder.status];
  if (t) showBanner({ level: "warn", title: t[0], message: t[1], ...(t[2] ? { action: { label: t[2], run: () => reconnectModelFolder().then(ok => ok && onReconnected?.()) } } : { timeout: 12000 }) });
}
