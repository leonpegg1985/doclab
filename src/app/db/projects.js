// IndexedDB access for coding projects.
import { txs } from "./idb.js";

/** Reads every coding project. */
export const projectsAll = () => txs("projects", "readonly", s => s.getAll());
/** Reads one project by id; `undefined` when there is none. */
export const projectGet = id => txs("projects", "readonly", s => s.get(id));
/** Stores one project (new or changed); it needs an `id`. */
export const projectPut = p => txs("projects", "readwrite", s => { s.put(p); });
/** Stores several projects. */
export const projectsPutMany = items => txs("projects", "readwrite", s => { items.forEach(i => s.put(i)); });
/** Deletes the projects with the given ids. */
export const projectsDel = ids => txs("projects", "readwrite", s => { ids.forEach(i => s.delete(i)); });
/** All projects as a Map from id to project, for looking up the project linked to a chat. */
export const projMap = async () => new Map((await projectsAll()).map(p => [p.id, p]));
