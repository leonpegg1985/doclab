// Web search providers and page fetching.
import { $ } from "../core/dom.js";

export const MIN_SCORE = 3;   // BM25 score below which local docs count as "not covering" the question
export const webPrefs = {
  provider: localStorage.webProvider || "wikipedia",
  searx: localStorage.searxUrl || "",
  auto: localStorage.autoWeb === "true",
};
export const webProviders = new Map();   // registered by extensions: { id, label, search(q, n, signal), fetchPage?(r, signal) }
export function syncProviders() {
  const sel = $("webProvider");
  [...sel.options].filter(o => o.dataset.ext).forEach(o => o.remove());
  for (const p of webProviders.values()) {
    const o = document.createElement("option");
    o.value = p.id; o.textContent = p.label || p.id; o.dataset.ext = "1";
    sel.append(o);
  }
}
const wikiUrl = params => {
  const u = new URL("https://en.wikipedia.org/w/api.php");
  Object.entries({ action: "query", format: "json", origin: "*", ...params })
    .forEach(([k, v]) => u.searchParams.set(k, v));
  return u;
};
export async function webSearch(q, n = 5, signal) {
  if (!navigator.onLine) throw new Error("You're offline.");
  const xp = webProviders.get(webPrefs.provider);
  if (xp) return (await xp.search(q, n, signal)).map(r => ({ provider: xp.id, snippet: "", ...r }));
  const searx = webPrefs.provider === "searxng";
  try {
    if (searx) {
      if (!webPrefs.searx) throw new Error("Set your SearXNG URL first.");
      const r = await fetch(`${webPrefs.searx.replace(/\/+$/, "")}/search?q=${encodeURIComponent(q)}&format=json`, { signal });
      if (!r.ok) throw new Error(`SearXNG returned HTTP ${r.status}. Enable the json format in settings.yml.`);
      const j = await r.json();
      return (j.results || []).slice(0, n).map(x => ({
        title: x.title, url: x.url, snippet: x.content || "", provider: "searxng",
      }));
    }
    const r = await fetch(wikiUrl({
      generator: "search", gsrsearch: q, gsrlimit: n, prop: "extracts|info",
      exintro: 1, explaintext: 1, exlimit: "max", inprop: "url",
    }), { signal });
    if (!r.ok) throw new Error(`Wikipedia returned HTTP ${r.status}`);
    const j = await r.json();
    return Object.values(j.query?.pages || {}).sort((a, b) => a.index - b.index).map(p => ({
      title: p.title, url: p.fullurl, snippet: (p.extract || "").slice(0, 1500),
      pageid: p.pageid, provider: "wikipedia",
    }));
  } catch (e) {
    if (e.name === "TypeError") throw new Error(searx
      ? "Couldn't reach SearXNG. Check the URL and that the instance sends an Access-Control-Allow-Origin header."
      : "Couldn't reach Wikipedia. Check your connection.");
    throw e;
  }
}
export async function fetchPageMd(r, signal) {
  const xp = webProviders.get(r.provider);
  if (xp?.fetchPage) return xp.fetchPage(r, signal);
  if (r.provider === "wikipedia") {
    const res = await fetch(wikiUrl({ prop: "extracts", explaintext: 1, exsectionformat: "wiki", pageids: r.pageid }), { signal });
    if (!res.ok) throw new Error(`Wikipedia returned HTTP ${res.status}`);
    const t = (await res.json()).query.pages[r.pageid]?.extract || "";
    return t.replace(/^(={2,6})\s*(.+?)\s*\1\s*$/gm, (_, e, h) => "#".repeat(e.length) + " " + h);
  }
  const res = await fetch("https://r.jina.ai/" + r.url, { signal });   // reader returns markdown, sends CORS headers
  if (!res.ok) throw new Error(`Reader returned HTTP ${res.status}`);
  const t = await res.text();
  const i = t.indexOf("Markdown Content:");
  return i >= 0 ? t.slice(i + 17).trim() : t;
}
export async function webContext(q) {
  const rs = await webSearch(q, 3);
  return rs.filter(r => r.snippet).map(r => ({
    doc: r.title, heading: "web", url: r.url, text: r.snippet.slice(0, 900), score: 0,
  }));
}
