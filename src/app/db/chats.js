// IndexedDB access for chats.
import { txs } from "./idb.js";

/** Reads every saved chat. */
export const chatsAll = () => txs("chats", "readonly", s => s.getAll());
/** Reads one chat by id; `undefined` when there is none. */
export const chatGet = id => txs("chats", "readonly", s => s.get(id));
/** Stores chats (new or changed); each needs an `id`. */
export const chatPutMany = items => txs("chats", "readwrite", s => { items.forEach(i => s.put(i)); });
/** Deletes the chats with the given ids. */
export const chatsDel = ids => txs("chats", "readwrite", s => { ids.forEach(i => s.delete(i)); });
