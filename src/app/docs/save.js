// Saves pages from the app and from extensions.
import { hooks } from "../core/hooks.js";
import { putDoc, putMany } from "../db/idb.js";
import { hashStr } from "./chunking.js";
import { autoAssign } from "./layout.js";

export const saveDoc = async d => {
  d = await hooks.filter("doc:beforeSave", d, { source: d.source || "app" });
  if (!d) return;
  const { group, ...rec } = d;
  await putDoc({ ...rec, ver: hashStr(rec.text) });
  autoAssign([rec], rec.source === "web" ? "Web results" : rec.source === "research" ? "Research notes" : (group || "Imported"));
};
// Saves many pages at once: each goes through doc:beforeSave, then they are written in batches and placed in their groups
// with one layout save per group (saveDoc + refresh per page would re-read the whole library every time).
export const saveDocs = async list => {
  const kept = [];
  for (let d of list) {
    d = await hooks.filter("doc:beforeSave", d, { source: d.source || "app" });
    if (d) kept.push(d);
  }
  for (let i = 0; i < kept.length; i += 100)
    await putMany(kept.slice(i, i + 100).map(({ group, ...rec }) => ({ ...rec, ver: hashStr(rec.text) })));
  const groups = new Map();
  for (const d of kept) {
    const g = d.source === "web" ? "Web results" : d.source === "research" ? "Research notes" : (d.group || "Imported");
    (groups.get(g) || groups.set(g, []).get(g)).push(d);
  }
  for (const [g, arr] of groups) autoAssign(arr, g);
  return kept.length;
};
