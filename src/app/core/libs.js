// Loads the markdown libraries (marked, DOMPurify) from the local vendor folder or the CDN.

export let marked, DOMPurify;   // loaded in the background so a slow CDN can't block the UI
// Libraries load from ./vendor/ when a copy exists there; otherwise from the CDN (the service worker stores them either way).
const cdnImport = url => {
  const u = new URL(url);
  return import(/* @vite-ignore */ new URL(`vendor/${u.host}${u.pathname}`, document.baseURI).href).catch(() => import(/* @vite-ignore */ url));
};
export async function loadLibs() {
  try {
    const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("timed out")), 10000));
    const [m, p] = await Promise.race([
      Promise.all([cdnImport("https://cdn.jsdelivr.net/npm/marked/lib/marked.esm.js"), cdnImport("https://cdn.jsdelivr.net/npm/dompurify/dist/purify.es.mjs")]),
      timeout,
    ]);
    marked = m.marked; DOMPurify = p.default;
  } catch (e) {
    console.error("[boot] markdown libraries unavailable:", e);
    const esc = s => { const d = document.createElement("div"); d.textContent = String(s); return d.innerHTML; };
    marked = { parse: s => String(s) };                 // plain text; sanitize() below escapes it
    DOMPurify = { sanitize: s => esc(s) };
    document.body.classList.add("nolibs");
    libsFailed = true;
  }
}
export let libsFailed = false;
