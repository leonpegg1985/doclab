// The "Document storage" section of the settings sidebar: keep pages in the browser, or in a folder on this computer.
import { $, mkEl } from "../core/dom.js";
import { pickFolder, supported } from "../db/folder-access.js";
import { connectFolder, folder, reconnectFolder, rescanFolder, useBrowserStorage } from "../docs/folder-storage.js";
import { state } from "../state.js";
import { showBanner } from "../ui/banner.js";
import { ask } from "../ui/dialogs.js";

const note = text => mkEl("div", "src", text);
const plural = (n, one, many = one + "s") => `${n.toLocaleString()} ${n === 1 ? one : many}`;
const fail = (title, e) => showBanner({ level: "warn", title, message: e?.message || String(e), timeout: 9000 });

async function chooseFolder() {
  const handle = await pickFolder();                         // first, so the picker opens straight from the click
  if (!handle) return;
  const mine = state.docs.length;
  const v = await ask({
    title: `Store pages in “${handle.name}”?`,
    message: "Pages are saved as Markdown files in this folder, and the Markdown files already in it appear in DocLab. You can switch back at any time.",
    fields: mine ? [{ id: "copy", type: "check", label: `Copy my ${plural(mine, "page")} from the browser into the folder`, value: true }] : [],
    ok: "Use this folder",
  });
  if (!v) return;
  try {
    const r = await connectFolder(handle, { copy: !!v.copy });
    showBanner({ level: "info", title: `Using “${handle.name}”`, timeout: 9000,
      message: `${plural(r.found, "page")} found in the folder, ${plural(r.copied, "page")} copied from the browser${r.skipped ? `, ${plural(r.skipped, "page")} skipped because the folder already had one with that name` : ""}.` });
  } catch (e) { fail("Couldn't use that folder", e); }
  renderDocStoragePanel();
}

async function backToBrowser() {
  const connected = folder.status === "connected";
  const v = await ask({
    title: "Store pages in the browser again?",
    message: "The files in the folder are not deleted.",
    fields: connected ? [{ id: "copy", type: "check", label: "Copy the folder's pages into the browser (replaces browser pages with the same name)", value: true }] : [],
    ok: "Use the browser",
  });
  if (!v) return;
  try {
    const r = await useBrowserStorage({ copy: !!v.copy });
    showBanner({ level: "info", title: "Pages are stored in the browser", message: r.copied ? `${plural(r.copied, "page")} copied from the folder.` : "", timeout: 7000 });
  } catch (e) { fail("Couldn't switch", e); }
  renderDocStoragePanel();
}

async function reconnect() {
  try { if (!(await reconnectFolder())) showBanner({ level: "warn", title: "Folder not reconnected", message: "Permission to use the folder was not given.", timeout: 7000 }); }
  catch (e) { fail("Couldn't reconnect", e); }
  renderDocStoragePanel();
}

export function renderDocStoragePanel() {
  const body = $("docStoreBody");
  if (!body) return;
  body.replaceChildren();
  const btn = (label, run, title = "") => { const b = mkEl("button", "", label); b.type = "button"; if (title) b.title = title; b.onclick = run; return b; };
  const row = (...items) => { const r = mkEl("div", "row"); r.append(...items); return r; };

  if (folder.mode === "browser") {
    body.append(note("Pages are stored in this browser. You can keep them in a folder on your computer instead, as ordinary Markdown files."));
    if (!supported()) { body.append(note("This browser can't open folders. Chrome, Edge and other Chromium browsers can.")); return; }
    body.append(row(btn("📁 Store pages in a folder…", chooseFolder)));
    return;
  }
  const label = mkEl("div", ""); label.textContent = `📁 ${folder.name || "folder"}`;
  body.append(label);
  if (folder.status === "connected") {
    body.append(note(`Pages are stored in this folder${folder.store?.truncated ? " (only the first 20,000 files are shown)" : ""}. Changes made outside DocLab appear when you return to this tab or press Rescan.`));
    body.append(row(btn("↻ Rescan", async () => { try { await rescanFolder(); } catch (e) { fail("Couldn't read the folder", e); } }), btn("Use the browser instead", backToBrowser)));
  } else if (folder.status === "needs-permission") {
    body.append(note("The browser needs your permission to open this folder again."));
    body.append(row(btn("Reconnect", reconnect), btn("Use the browser instead", backToBrowser)));
  } else if (folder.status === "unsupported") {
    body.append(note("This browser can't open folders, so the pages in the folder can't be shown. Use a Chromium browser, or switch back to the browser's storage."));
    body.append(row(btn("Use the browser instead", backToBrowser)));
  } else {
    body.append(note("The folder is no longer remembered by the browser. Pick it again."));
    body.append(row(btn("📁 Choose the folder…", chooseFolder), btn("Use the browser instead", backToBrowser)));
  }
}

// At start-up: tell the user when the folder needs attention
export function announceFolderStatus() {
  if (folder.status === "needs-permission") showBanner({ level: "warn", title: "Reconnect your document folder", message: `DocLab needs permission to open “${folder.name}” again. Your pages appear once you allow it.`, action: { label: "Reconnect", run: reconnect } });
  else if (folder.status === "missing") showBanner({ level: "warn", title: "Document folder not found", message: "The browser no longer remembers the folder. Choose it again in Settings → Document storage.", timeout: 12000 });
  else if (folder.status === "unsupported") showBanner({ level: "warn", title: "Document folder unavailable", message: "This browser can't open folders. Open DocLab in Chrome or Edge, or switch back to browser storage in Settings.", timeout: 12000 });
}
