// IndexedDB access for chats.
import { txs } from "./idb.js";

export const chatsAll = () => txs("chats", "readonly", s => s.getAll());
export const chatGet = id => txs("chats", "readonly", s => s.get(id));
export const chatPutMany = items => txs("chats", "readwrite", s => { items.forEach(i => s.put(i)); });
export const chatsDel = ids => txs("chats", "readwrite", s => { ids.forEach(i => s.delete(i)); });
