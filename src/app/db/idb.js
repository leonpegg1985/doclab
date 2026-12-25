// IndexedDB access for documents, the search index and metadata.
import { yieldToMain } from "../core/scheduler.js";

/** The open IndexedDB database `doclab` (set once `dbReady` has resolved). Stores: `docs` (pages), `idx` (search index), `meta` (layout, statistics), `ext` (extensions), `chats`, `projects`, `kg` (knowledge graph analysis). */
export let db;
/** A promise for the open database. Every function here waits for it, so they can be called at any time during start-up. Rejects when the browser refuses to open the database. */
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
/**
 * Chooses where pages are kept: `null` for this browser's database, or an object with `load`, `put`, `putMany` and `remove` (see `db/folder-store.js`) for a folder on disk.
 * Only pages move with it; the index, layout, chats and projects always stay in the browser.
 */
export const setDocBackend = b => { docBackend = b; };
/** Stores one page in the browser's database whatever the backend is. */
/** Stores one page (a record with at least `name` and `text`) in the current place for pages. */
export const putDocBrowser = d => tx("readwrite", s => s.put(d));
export const putDoc = d => (docBackend ? docBackend.put(d) : putDocBrowser(d));
/**
 * Runs one transaction on a store and waits for it to finish.
 * @param {string} store The store's name.
 * @param {"readonly" | "readwrite"} mode
 * @param {(store: IDBObjectStore) => IDBRequest | void} fn Does the reads or writes; its returned request's result is returned.
 * @returns {Promise<any>}
 * @example
 * const one = await txs("meta", "readonly", s => s.get("layout"));
 */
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
/**
 * Reads a whole store in pages, giving the browser a turn between pages, so a large store does not freeze the page while it loads.
 * @param {string} store
 * @param {string} key The name of the store's key field (to continue after the last record of a page).
 * @param {(loaded: number) => void | Promise<void>} [onPage] Called after each page with the total so far.
 * @param {number} [size] Records per page. Default 100.
 * @returns {Promise<object[]>} All records.
 */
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
/** Stores search index entries (one per page). */
export const putIdx = items => txs("idx", "readwrite", s => { items.forEach(i => s.put(i)); });
/** Deletes the search index entries of the given page names. */
export const delIdx = names => txs("idx", "readwrite", s => { names.forEach(n => s.delete(n)); });
/** Reads a record from the `meta` store (for example `"layout"` or `"stats"`); `undefined` when there is none. */
export const getMeta = key => txs("meta", "readonly", s => s.get(key));
/** Stores a record in the `meta` store; it needs a `key` field. */
export const putMeta = v => txs("meta", "readwrite", s => { s.put(v); });
/** Deletes the whole search index and its statistics, so the next indexing starts from nothing. */
export const clearIndexStores = async () => {
  await txs("idx", "readwrite", s => { s.clear(); });
  await txs("meta", "readwrite", s => { s.delete("stats"); });
};
/** Stores many pages in the browser's database whatever the backend is (used when copying a folder's pages into the browser). */
/** Stores many pages in the current place for pages. */
export const putManyBrowser = items => txs("docs", "readwrite", s => { items.forEach(d => s.put(d)); });
export const putMany = items => (docBackend ? docBackend.putMany(items) : putManyBrowser(items));
/** Deletes pages by name from the current place for pages (and so, with a connected folder, their files). */
export const delDocs = names => (docBackend ? docBackend.remove(names) : txs("docs", "readwrite", s => { names.forEach(n => s.delete(n)); }));
/** Reads every page from the browser's database, in pages of 100. */
export const loadBrowserDocs = onProgress => pagedAll("docs", "name", onProgress, 100);
/**
 * Reads every page from the current place for pages.
 * @param {(loaded: number) => void} [onProgress]
 * @returns {Promise<object[]>}
 */
export const loadAllDocs = onProgress => (docBackend ? docBackend.load(onProgress) : loadBrowserDocs(onProgress));
