// Locally cached libraries.
import { mkEl } from "../core/dom.js";
import { confirmDanger, renderSettings, setRow, setSection } from "./storage-panel.js";
import { LIB_CACHE, buildLibZip, checkVendored, fmtLibSize, listLibraries } from "./vendorlibs.js";
import { showBanner } from "../ui/banner.js";

// The service worker keeps every library it downloads in "vendor-cache" (and reads ./vendor/ if you keep copies there).
// These helpers export that cache as a ZIP you can unzip into the project, and show its state in the Storage panel.
export async function exportLibraries() {
  const items = await listLibraries();
  if (!items.length) return showBanner({ level: "warn", title: "No libraries cached yet", message: "Use the app online once, then export again.", timeout: 6000 });
  const blob = await buildLibZip(items);
  const a = mkEl("a");
  a.href = URL.createObjectURL(blob); a.download = "doclab-vendor.zip";
  document.body.append(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 60000);
  showBanner({ level: "info", title: "Libraries exported", message: `${items.length} files, ${fmtLibSize(blob.size)}. Unzip it in your project folder so you get ./vendor/…`, timeout: 9000 });
}
export async function buildLibrarySection() {
  const tmp = mkEl("div");
  const items = await listLibraries().catch(() => []);
  const sec = setSection(tmp, "Libraries", "Third-party code (markdown, sanitizer, model runtime) is stored in this browser after its first download, so the app doesn't need a library server again. You can also keep a copy in your project's vendor/ folder.");
  const bytes = items.reduce((a, i) => a + i.size, 0);
  setRow(sec, `${items.length} cached file${items.length === 1 ? "" : "s"}`,
    items.length ? `${fmtLibSize(bytes)} stored in this browser` : "Nothing yet. Open the app online once to fill it.",
    items.length ? [["Export for project", exportLibraries]] : []);
  if (items.length) {
    const v = await checkVendored(items, new URL("./", location.href).href);
    setRow(sec, "Project vendor/ folder", v.found ? `${v.found} of ${v.total} libraries found` : "No copies yet. Export the ZIP and unzip it in your project folder to keep them with the code.");
  }
  setRow(sec, "Refresh libraries", "Deletes the stored copies. They load again from vendor/ or the network next time.",
    [["Clear", async () => {
      if (!(await confirmDanger("Clear stored libraries?", "They download again the next time the app needs them, so be online or keep a copy in vendor/.", "Clear"))) return;
      await caches.delete(LIB_CACHE); renderSettings();
    }, "danger"]]);
  return tmp;
}
