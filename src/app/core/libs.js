// Loads the markdown libraries (marked, DOMPurify) from the local vendor folder or the CDN.

/**
 * The Markdown converter (`marked`) and the HTML sanitiser (`DOMPurify`), set by `loadLibs()`. They are `undefined` until it has finished,
 * and plain-text stand-ins when loading failed (see `libsFailed`).
 */
export let marked, DOMPurify;   // loaded in the background so a slow CDN can't block the UI
// Libraries load from ./vendor/ when a copy exists there; otherwise from the CDN (the service worker stores them either way).
const cdnImport = url => {
  const u = new URL(url);
  return import(/* @vite-ignore */ new URL(`vendor/${u.host}${u.pathname}`, document.baseURI).href).catch(() => import(/* @vite-ignore */ url));
};
/**
 * Loads `marked` and `DOMPurify` from `vendor/` (or the CDN when no local copy exists), waiting at most 10 seconds. It never throws: on failure it logs the error,
 * puts plain-text stand-ins in place, sets `libsFailed` and adds the `nolibs` class to the page. On success it also gives the converter to `<dl-markdown>`, so chat answers use it.
 * @returns {Promise<void>}
 */
export async function loadLibs() {
  try {
    const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error("timed out")), 10000));
    const [m, p] = await Promise.race([
      Promise.all([cdnImport("https://cdn.jsdelivr.net/npm/marked/lib/marked.esm.js"), cdnImport("https://cdn.jsdelivr.net/npm/dompurify/dist/purify.es.mjs")]),
      timeout,
    ]);
    marked = m.marked; DOMPurify = p.default;
    // answers in the chat are <dl-markdown>: give it the full converter (without it, it uses its small built-in one)
    globalThis.customElements?.get("dl-markdown")?.configure({ parse: s => marked.parse(s), sanitize: s => DOMPurify.sanitize(s) });
  } catch (e) {
    console.error("[boot] markdown libraries unavailable:", e);
    const esc = s => { const d = document.createElement("div"); d.textContent = String(s); return d.innerHTML; };
    marked = { parse: s => String(s) };                 // plain text; sanitize() below escapes it
    DOMPurify = { sanitize: s => esc(s) };
    document.body.classList.add("nolibs");
    libsFailed = true;
  }
}
/** True when `loadLibs()` could not load the libraries, so pages and answers show as plain text. */
export let libsFailed = false;
