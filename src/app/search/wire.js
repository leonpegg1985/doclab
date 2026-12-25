import { $ } from "../core/dom.js";
import { escTitle, slugify, today } from "../core/util.js";
import { refresh } from "../docs/library.js";
import { saveDoc } from "../docs/save.js";
import { runWebSearch, savePrefs, webResults } from "./panel.js";
import { fetchPageMd, webPrefs } from "./web.js";
import { friendlyError, showBanner } from "../ui/banner.js";

$("webProvider").onchange = savePrefs;
$("searxUrl").onchange = savePrefs;
$("webClose").onclick = () => $("webDlg").close();
$("autoWeb").checked = webPrefs.auto;
$("autoWeb").onchange = e => { webPrefs.auto = e.target.checked; localStorage.autoWeb = webPrefs.auto; };
$("webGo").onclick = runWebSearch;
$("webQ").onkeydown = e => { if (e.key === "Enter") runWebSearch(); };
$("webSave").onclick = async () => {
  const picked = [...$("webRes").querySelectorAll("input:checked")].map(c => webResults[c.dataset.i]);
  if (!picked.length) { $("webMsg").textContent = "Tick at least one result."; return; }
  $("webSave").disabled = true;
  let ok = 0;
  for (const [n, r] of picked.entries()) {
    $("webMsg").textContent = `Fetching ${n + 1}/${picked.length}: ${r.title}`;
    try {
      const body = await fetchPageMd(r);
      const lic = r.provider === "wikipedia"
        ? "\n> Wikipedia text is available under a Creative Commons Attribution-ShareAlike license; see the page history for authors.\n" : "";
      const text = `# ${escTitle(r.title)}\n\n> Source: [${r.url}](${r.url}) · retrieved ${today()} via ${r.provider}\n${lic}\n${body.trim()}\n`;
      await saveDoc({ name: `web/${slugify(r.title)}`, title: r.title, text, source: "web", url: r.url });
      ok++;
    } catch (e) {
      showBanner({ level: "warn", title: `Couldn't save "${r.title}"`, message: friendlyError(e.message), timeout: 6000 });
    }
  }
  await refresh();
  $("webMsg").textContent = `Saved ${ok} of ${picked.length} as docs in your library (web/…).`;
  $("webSave").disabled = false;
};
