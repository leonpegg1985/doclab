// Where pages are kept: this browser's database (the default) or a folder on the user's disk.
// The folder is opt-in. Its handle is remembered in the browser; after a restart the browser may ask again for permission,
// which can only happen from a click (see reconnectFolder).
import { loadBrowserDocs, putManyBrowser, setDocBackend } from "../db/idb.js";
import { createFolderStore } from "../db/folder-store.js";
import { askPermission, clearHandle, loadHandle, permissionOf, saveHandle, supported } from "../db/folder-access.js";
import { hashStr } from "./chunking.js";
import { refresh } from "./library.js";

// status: "browser" | "connected" | "needs-permission" | "missing" | "unsupported"
export const folder = { mode: localStorage.docStore === "folder" ? "folder" : "browser", status: "browser", name: localStorage.docFolderName || "", handle: null, store: null, checkedAt: 0 };

const notConnected = () => { throw new Error("The document folder isn't connected. Open Settings → Document storage and reconnect it."); };
const OFFLINE = { load: async () => [], put: notConnected, putMany: notConnected, remove: notConnected };

function attach(handle) {
  folder.handle = handle; folder.name = handle.name; folder.status = "connected"; folder.checkedAt = Date.now();
  folder.store = createFolderStore(handle, { hash: hashStr });
  setDocBackend(folder.store);
  return folder.store;
}

// Called once at start-up, before the pages are loaded
export async function initFolderStorage() {
  if (folder.mode !== "folder") return;
  setDocBackend(OFFLINE);                 // never fall back to the browser copy while the folder is the place for pages
  if (!supported()) { folder.status = "unsupported"; return; }
  folder.handle = await loadHandle().catch(() => null);
  if (!folder.handle) { folder.status = "missing"; return; }
  folder.name = folder.handle.name;
  if (await permissionOf(folder.handle) === "granted") attach(folder.handle); else folder.status = "needs-permission";
}

// Use `handle` (a folder the user picked) for pages. With copy, pages from the browser that the folder doesn't already have are written to it.
export async function connectFolder(handle, { copy = true } = {}) {
  if (await permissionOf(handle) !== "granted" && await askPermission(handle) !== "granted") throw new Error("Permission to use the folder was not given.");
  const store = createFolderStore(handle, { hash: hashStr });
  const inFolder = new Set((await store.load()).map(d => d.name));
  let copied = 0, skipped = 0;
  if (copy) {
    const mine = await loadBrowserDocs();
    const fresh = mine.filter(d => !inFolder.has(d.name));
    skipped = mine.length - fresh.length;
    await store.putMany(fresh);
    copied = fresh.length;
  }
  await saveHandle(handle);
  localStorage.docStore = "folder"; localStorage.docFolderName = handle.name;
  folder.mode = "folder";
  folder.handle = handle; folder.name = handle.name; folder.status = "connected"; folder.store = store; folder.checkedAt = Date.now();
  setDocBackend(store);
  await refresh();
  return { copied, skipped, found: inFolder.size };
}

// Asks the browser to allow the remembered folder again. Must be called from a click.
export async function reconnectFolder() {
  if (!folder.handle || await askPermission(folder.handle) !== "granted") return false;
  attach(folder.handle);
  await refresh();
  return true;
}

// Go back to the browser's database. With copy, the folder's pages are first written into it (replacing pages of the same name).
export async function useBrowserStorage({ copy = true } = {}) {
  let copied = 0;
  if (copy && folder.status === "connected") {
    const recs = await folder.store.load();
    await putManyBrowser(recs);
    copied = recs.length;
  }
  setDocBackend(null);
  localStorage.docStore = "browser"; localStorage.removeItem("docFolderName");
  Object.assign(folder, { mode: "browser", status: "browser", name: "", handle: null, store: null });
  await clearHandle().catch(() => {});
  await refresh();
  return { copied };
}

// Pick up files that were added or edited outside the app. A change check only compares file sizes and dates.
export async function rescanFolder({ onlyIfChanged = false } = {}) {
  if (folder.status !== "connected") return false;
  folder.checkedAt = Date.now();
  if (onlyIfChanged && !(await folder.store.hasChanges())) return false;
  await refresh();
  return true;
}
