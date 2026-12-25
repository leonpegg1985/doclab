// Imports markdown files and folders.
import { $ } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { putDoc } from "../db/idb.js";
import { hashStr } from "./chunking.js";
import { refresh } from "./library.js";

/**
 * Imports Markdown and text files (`.md`, `.markdown`, `.txt`): the file picker's files or a dropped folder. A folder's relative paths are kept in the page names.
 * Extensions may change or reject a file through `doc:beforeSave` (source `"import"`). Other file types are skipped. The library is reloaded at the end.
 * @param {Iterable<File>} files
 * @returns {Promise<void>}
 */
export async function importFiles(files) {
  for (const f of files)
    if (/\.(md|markdown|txt)$/i.test(f.name)) {
      const text = await f.text();
      const doc = await hooks.filter("doc:beforeSave", { name: f.webkitRelativePath || f.name, text }, { source: "import" });
      if (doc) await putDoc({ ...doc, ver: hashStr(doc.text) });
    }
  refresh();
}
/** Opens the file picker for Markdown files. */
export const pickFiles = () => $("file").click();
/** Opens the folder picker; every Markdown file in the folder is imported with its path. */
export const pickDir = () => $("dir").click();
