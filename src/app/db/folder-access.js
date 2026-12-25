// Browser side of folder storage: asking the user for a folder, remembering it, and checking permission.
// A folder handle can be stored in IndexedDB; the permission to use it may have to be asked for again in a later session,
// and only from a click (a user gesture).
const DB = "doclab-handles", STORE = "handles", KEY = "docs-folder";
/** The key under which the model folder's handle is remembered (the documents folder uses the default key). */
export const MODELS_KEY = "models-folder";

/** Can this browser let the user pick a folder (File System Access API, in a secure context)? */
export const supported = (w = globalThis) => typeof w.showDirectoryPicker === "function" && w.isSecureContext !== false;

const open = () => new Promise((res, rej) => {
  const r = indexedDB.open(DB, 1);
  r.onupgradeneeded = () => r.result.createObjectStore(STORE);
  r.onsuccess = () => res(r.result);
  r.onerror = () => rej(r.error);
});
async function run(mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(STORE, mode), out = fn(t.objectStore(STORE));
    t.oncomplete = () => { db.close(); res(out?.result); };
    t.onerror = () => { db.close(); rej(t.error); };
  });
}
/**
 * Remembers a folder handle in the browser (IndexedDB can store handles).
 * @param {FileSystemDirectoryHandle} h
 * @param {string} [key] Which folder: the documents folder by default, `MODELS_KEY` for the model folder.
 */
export const saveHandle = (h, key = KEY) => run("readwrite", s => s.put(h, key));
/**
 * The remembered folder handle.
 * @param {string} [key]
 * @returns {Promise<FileSystemDirectoryHandle | null>}
 */
export const loadHandle = (key = KEY) => run("readonly", s => s.get(key)).then(h => h || null);
/** Forgets a remembered folder. */
export const clearHandle = (key = KEY) => run("readwrite", s => s.delete(key));

/**
 * Does the app still have permission to use a folder, without asking?
 * @param {FileSystemDirectoryHandle} handle
 * @param {"read" | "readwrite"} [mode]
 * @returns {Promise<"granted" | "prompt" | "denied">}
 */
export const permissionOf = async (handle, mode = "readwrite") => { try { return await handle.queryPermission({ mode }); } catch { return "denied"; } };
/**
 * Asks the user to allow a folder again (the browser may require this after a restart). Must run from a click.
 * @param {FileSystemDirectoryHandle} handle
 * @param {"read" | "readwrite"} [mode]
 * @returns {Promise<"granted" | "prompt" | "denied">}
 */
export const askPermission = async (handle, mode = "readwrite") => { try { return await handle.requestPermission({ mode }); } catch { return "denied"; } };

/**
 * Shows the folder picker.
 * @param {object} [w] The window (a parameter so it can be replaced in tests).
 * @param {string} [id] The browser remembers the last folder per id, so documents and models can open in different places.
 * @returns {Promise<FileSystemDirectoryHandle | null>} `null` when the user closed the picker.
 */
export async function pickFolder(w = globalThis, id = "doclab-docs") {
  try { return await w.showDirectoryPicker({ id, mode: "readwrite" }); }
  catch (e) { if (e?.name === "AbortError") return null; throw e; }       // closing the picker is not an error
}
