// Saves pages from the app and from extensions.
import { hooks } from "../core/hooks.js";
import { putDoc, putMany } from "../db/idb.js";
import { hashStr } from "./chunking.js";
import { autoAssign } from "./layout.js";

/**
 * Saves one page from the app or an extension. Extensions may change or reject it through the `doc:beforeSave` hook (returning `null` drops it); the page is stored with
 * a version fingerprint and put in a group by its `source`: "Web results", "Research notes", or `group` / "Imported". It does not reload the library: call `refresh()` afterwards.
 * @param {{ name: string, text: string, title?: string, source?: string, group?: string }} d
 * @returns {Promise<void>}
 * @example
 * await saveDoc({ name: "research/closures", title: "Closures", text: "# Closures\n…", source: "research" });
 * await refresh();
 */
export const saveDoc = async d => {
  d = await hooks.filter("doc:beforeSave", d, { source: d.source || "app" });
  if (!d) return;
  const { group, ...rec } = d;
  await putDoc({ ...rec, ver: hashStr(rec.text) });
  autoAssign([rec], rec.source === "web" ? "Web results" : rec.source === "research" ? "Research notes" : (group || "Imported"));
};
// Saves many pages at once: each goes through doc:beforeSave, then they are written in batches and placed in their groups
// with one layout save per group (saveDoc + refresh per page would re-read the whole library every time).
/**
 * Saves many pages at once (an import, a downloaded documentation source): like `saveDoc` for each, but written in batches of 100 with one layout save per group,
 * so a large import does not reload the whole library for every page.
 * @param {Array<object>} list The pages, as for `saveDoc`.
 * @returns {Promise<number>} How many pages were stored (extensions may have dropped some).
 */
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
