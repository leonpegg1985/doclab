// The web search panel.
import { $ } from "../core/dom.js";
import { syncProviders, webPrefs, webSearch } from "./web.js";
import { friendlyError } from "../ui/banner.js";

/* search dialog */
export let webResults = [];
export const savePrefs = () => {
  webPrefs.provider = $("webProvider").value;
  webPrefs.searx = $("searxUrl").value.trim();
  localStorage.webProvider = webPrefs.provider;
  localStorage.searxUrl = webPrefs.searx;
  $("searxRow").hidden = webPrefs.provider !== "searxng";
};
export const openWeb = () => {
  syncProviders();
  $("webProvider").value = webPrefs.provider;
  $("searxUrl").value = webPrefs.searx;
  $("searxRow").hidden = webPrefs.provider !== "searxng";
  $("webDlg").showModal();
};
export async function runWebSearch() {
  const q = $("webQ").value.trim();
  if (!q) return;
  savePrefs();
  $("webMsg").textContent = "Searching…";
  $("webRes").innerHTML = "";
  try {
    webResults = await webSearch(q, 8);
    $("webMsg").textContent = webResults.length ? `${webResults.length} results` : "No results.";
    webResults.forEach((r, i) => {
      const row = document.createElement("label");
      row.className = "wres";
      row.innerHTML = `<input type="checkbox" data-i="${i}"><div><a target="_blank" rel="noopener noreferrer"></a><div class="src"></div></div>`;
      const a = row.querySelector("a");
      a.textContent = r.title; a.href = r.url;
      row.querySelector(".src").textContent = (r.snippet || "").slice(0, 220);
      $("webRes").append(row);
    });
  } catch (e) { $("webMsg").textContent = friendlyError(e.message); }
}
