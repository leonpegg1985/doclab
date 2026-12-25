// IndexedDB access for documents, the search index and metadata.
import { yieldToMain } from "../core/scheduler.js";

export let db;
export const dbReady = new Promise((res, rej) => {
  const r = indexedDB.open("doclab", 6);
  r.onupgradeneeded = () => {
    const d = r.result;
    for (const [n, k] of [["docs", "name"], ["idx", "name"], ["meta", "key"], ["ext", "id"], ["chats", "id"], ["projects", "id"], ["kg", "name"]])
      if (!d.objectStoreNames.contains(n)) d.createObjectStore(n, { keyPath: k });
  };
  r.onsuccess = () => { db = r.result; res(db); };
  r.onerror = () => rej(r.error);
  r.onblocked = () => console.warn("[db] upgrade blocked by another tab; close other DocLab tabs");
});
const tx = async (mode, fn) => {
  await dbReady;
  return new Promise((res, rej) => {
    const t = db.transaction("docs", mode);
    const out = fn(t.objectStore("docs"));
    t.oncomplete = () => res(out.result);
    t.onerror = () => rej(t.error);
  });
};
// Where pages are kept. null = this browser's database; otherwise a store from db/folder-store.js (or the "not connected" stand-in).
let docBackend = null;
export const setDocBackend = b => { docBackend = b; };
export const putDocBrowser = d => tx("readwrite", s => s.put(d));
export const putDoc = d => (docBackend ? docBackend.put(d) : putDocBrowser(d));
export const txs = async (store, mode, fn) => {
  await dbReady;
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const out = fn(t.objectStore(store));
    t.oncomplete = () => res(out?.result);
    t.onerror = () => rej(t.error);
  });
};
// Reads a whole store in small pages so no single IndexedDB read (or its deserialisation) blocks the UI for long.
export async function pagedAll(store, key, onPage, size = 100) {
  const out = [];
  let last = null;
  for (;;) {
    const range = last === null ? undefined : IDBKeyRange.lowerBound(last, true);
    const page = await txs(store, "readonly", s => s.getAll(range, size));
    if (!page.length) break;
    for (const x of page) out.push(x);
    last = page.at(-1)[key];
    await onPage?.(out.length);
    if (page.length < size) break;
    await yieldToMain();
  }
  return out;
}
export const putIdx = items => txs("idx", "readwrite", s => { items.forEach(i => s.put(i)); });
export const delIdx = names => txs("idx", "readwrite", s => { names.forEach(n => s.delete(n)); });
export const getMeta = key => txs("meta", "readonly", s => s.get(key));
export const putMeta = v => txs("meta", "readwrite", s => { s.put(v); });
export const clearIndexStores = async () => {
  await txs("idx", "readwrite", s => { s.clear(); });
  await txs("meta", "readwrite", s => { s.delete("stats"); });
};
export const putManyBrowser = items => txs("docs", "readwrite", s => { items.forEach(d => s.put(d)); });
export const putMany = items => (docBackend ? docBackend.putMany(items) : putManyBrowser(items));
export const delDocs = names => (docBackend ? docBackend.remove(names) : txs("docs", "readwrite", s => { names.forEach(n => s.delete(n)); }));
export const loadBrowserDocs = onProgress => pagedAll("docs", "name", onProgress, 100);
export const loadAllDocs = onProgress => (docBackend ? docBackend.load(onProgress) : loadBrowserDocs(onProgress));
