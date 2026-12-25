// Imports markdown files and folders.
import { $ } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { putDoc } from "../db/idb.js";
import { hashStr } from "./chunking.js";
import { refresh } from "./library.js";

export async function importFiles(files) {
  for (const f of files)
    if (/\.(md|markdown|txt)$/i.test(f.name)) {
      const text = await f.text();
      const doc = await hooks.filter("doc:beforeSave", { name: f.webkitRelativePath || f.name, text }, { source: "import" });
      if (doc) await putDoc({ ...doc, ver: hashStr(doc.text) });
    }
  refresh();
}
export const pickFiles = () => $("file").click();
export const pickDir = () => $("dir").click();
