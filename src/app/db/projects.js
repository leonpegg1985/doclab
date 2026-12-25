// IndexedDB access for coding projects.
import { txs } from "./idb.js";

export const projectsAll = () => txs("projects", "readonly", s => s.getAll());
export const projectGet = id => txs("projects", "readonly", s => s.get(id));
export const projectPut = p => txs("projects", "readwrite", s => { s.put(p); });
export const projectsPutMany = items => txs("projects", "readwrite", s => { items.forEach(i => s.put(i)); });
export const projectsDel = ids => txs("projects", "readwrite", s => { ids.forEach(i => s.delete(i)); });
export const projMap = async () => new Map((await projectsAll()).map(p => [p.id, p]));
