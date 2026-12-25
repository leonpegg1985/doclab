// Browser side of folder storage: asking the user for a folder, remembering it, and checking permission.
// A folder handle can be stored in IndexedDB; the permission to use it may have to be asked for again in a later session,
// and only from a click (a user gesture).
const DB = "doclab-handles", STORE = "handles", KEY = "docs-folder";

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
export const saveHandle = h => run("readwrite", s => s.put(h, KEY));
export const loadHandle = () => run("readonly", s => s.get(KEY)).then(h => h || null);
export const clearHandle = () => run("readwrite", s => s.delete(KEY));

// "granted" | "prompt" | "denied"
export const permissionOf = async (handle, mode = "readwrite") => { try { return await handle.queryPermission({ mode }); } catch { return "denied"; } };
export const askPermission = async (handle, mode = "readwrite") => { try { return await handle.requestPermission({ mode }); } catch { return "denied"; } };

export async function pickFolder(w = globalThis) {
  try { return await w.showDirectoryPicker({ id: "doclab-docs", mode: "readwrite" }); }
  catch (e) { if (e?.name === "AbortError") return null; throw e; }       // closing the picker is not an error
}
