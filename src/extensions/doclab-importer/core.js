// Importer helpers: paths, globs, front matter, links, request context. No DOM.
/* ───────── paths, globs, names ───────── */
export function normalizePath(p) {
  const out = [];
  for (const s of String(p || "").replace(/\\/g, "/").split("/")) { if (!s || s === ".") continue; if (s === "..") out.pop(); else out.push(s); }
  return out.join("/");
}
export const splitPath = p => normalizePath(p).split("/").filter(Boolean);
export const stripPrefix = (path, root) => { root = normalizePath(root); return root && (path === root || path.startsWith(root + "/")) ? path.slice(root.length).replace(/^\//, "") : path; };

export function globToRegExp(glob) {
  let g = String(glob).trim().replace(/\\/g, "/"), anywhere = !g.includes("/");
  let re = "";
  for (let i = 0; i < g.length; i++) {
    const c = g[i];
    if (c === "*") { if (g[i + 1] === "*") { re += g[i + 2] === "/" ? "(?:.*/)?" : ".*"; i += g[i + 2] === "/" ? 2 : 1; } else re += "[^/]*"; }
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, "\\$&");
  }
  return new RegExp((anywhere ? "(?:^|/)" : "^") + re + "$", "i");
}
export const parseGlobs = text => String(text || "").split(/[\n,]/).map(s => s.trim()).filter(Boolean).map(globToRegExp);

export function defaultName(rel, prefix = "") {
  let n = normalizePath(rel).replace(/\.(md|markdown|mdx|txt)$/i, "").replace(/[:*?"<>|#]/g, "-");
  n = [prefix, n].map(s => String(s || "").replace(/^\/+|\/+$/g, "")).filter(Boolean).join("/");
  return n || "untitled";
}

/* ───────── front matter ───────── */
const unq = s => s.trim().replace(/^(['"])(.*)\1$/, "$2");
export function parseYamlLite(src) {
  const out = {}, L = src.replace(/\r/g, "").split("\n");
  for (let i = 0; i < L.length; i++) {
    const m = /^([\w.-]+):\s*(.*)$/.exec(L[i]);
    if (!m) continue;
    let v = m[2].trim();
    if (v === "") { const items = []; while (i + 1 < L.length && /^\s*-\s+/.test(L[i + 1])) items.push(unq(L[++i].replace(/^\s*-\s+/, ""))); out[m[1]] = items.length ? items : ""; }
    else if (/^\[.*\]$/.test(v)) out[m[1]] = v.slice(1, -1).split(",").map(unq).filter(Boolean);
    else if (/^(true|false)$/i.test(v)) out[m[1]] = v.toLowerCase() === "true";
    else out[m[1]] = unq(v);
  }
  return out;
}
/**
 * Splits a page into its properties and its text. The properties may be a `---` front matter block or a fenced `yaml` block at the very start (the two forms DocLab reads).
 * @param {string} text The page.
 * @returns {{ data: Record<string, any>, body: string, had: boolean }} The properties (a small YAML subset: scalars, inline and block lists), the rest of the page, and whether there was a block.
 * @example
 * parseFrontMatter("```yaml\ntype: api-method\ntags: [a, b]\n```\n\nText").data;   // { type: "api-method", tags: ["a", "b"] }
 */
export function parseFrontMatter(text) {
  const m = /^---[ \t]*\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/.exec(text) || /^```ya?ml[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*(?:\r?\n|$)/.exec(text);
  return m ? { data: parseYamlLite(m[1]), body: text.slice(m[0].length), had: true } : { data: {}, body: text, had: false };
}
const yamlStr = s => (s === "" || /^[\s\-?:,\[\]{}#&*!|>'"%@`]|[:#]\s|\s$|^(true|false|null|yes|no|~|[\d.+-]+)$/i.test(s) || /[\n\r]/.test(s) ? JSON.stringify(s) : s);

/**
 * Writes properties as a block at the top of a page, in the form DocLab uses for its documentation pages: a fenced `yaml` block (or `---` front matter with `style: "frontmatter"`).
 * Empty values are left out; a list is written inline, like `tags: [javascript, dayjs, api]`; text that YAML would misread is quoted.
 * @param {Record<string, any>} data
 * @param {"codeblock" | "frontmatter"} [style] Default `"codeblock"`.
 * @returns {string} The block followed by a blank line, or `""` when there is nothing to write.
 * @example
 * dumpFrontMatter({ type: "api-method", library: "Day.js", tags: ["javascript", "api"] });
 * // "```yaml\ntype: api-method\nlibrary: Day.js\ntags: [javascript, api]\n```\n\n"
 */
export function dumpFrontMatter(data, style = "codeblock") {
  const lines = [];
  for (const [k, v] of Object.entries(data)) {
    if (v == null || v === "" || (Array.isArray(v) && !v.length)) continue;
    lines.push(`${k}: ${Array.isArray(v) ? "[" + v.map(x => yamlStr(String(x))).join(", ") + "]" : typeof v === "boolean" || typeof v === "number" ? v : yamlStr(String(v))}`);
  }
  if (!lines.length) return "";
  return style === "frontmatter" ? `---\n${lines.join("\n")}\n---\n\n` : `\`\`\`yaml\n${lines.join("\n")}\n\`\`\`\n\n`;
}

/**
 * The text of an imported page: its properties block followed by the page text. The properties follow DocLab's API-page layout:
 * `type`, `library`, `api`, `documentation`, then `title`, `aliases`, `tags`, any other properties and finally `source_url` and `imported_from`.
 * A processor sets `type`, `library`, `api` and `documentation` in the page's `meta` (for example `type: api-method`, `library: Day.js`, `api: dayjs().add(amount, unit)`,
 * `documentation: https://day.js.org/docs/en/manipulate/add`); what it leaves out is filled in: `type` becomes `documentation`, `library` the repository or source name,
 * and `documentation` the address of the file the page came from (then `source_url` is not repeated).
 * @param {{ title: string, text: string, aliases?: string[], tags?: string[], meta?: Record<string, any> }} page The processed page.
 * @param {{ sourceUrl?: string, label?: string, library?: string }} [extras] Where it came from: the file's address, the source's label and the library name to use by default.
 * @returns {string}
 * @example
 * composePage({ title: "Add", text: "Returns…", tags: ["javascript", "dayjs", "api"], meta: { type: "api-method", library: "Day.js", api: "dayjs().add(amount, unit)", documentation: "https://day.js.org/docs/en/manipulate/add" } });
 * // "```yaml\ntype: api-method\nlibrary: Day.js\napi: dayjs().add(amount, unit)\ndocumentation: https://day.js.org/docs/en/manipulate/add\ntitle: Add\ntags: [javascript, dayjs, api]\n```\n\nReturns…\n"
 */
export function composePage(page, extras = {}) {
  const meta = {};
  for (const [k, v] of Object.entries(page.meta || {})) if (v != null && typeof v !== "object") meta[k] = v; else if (Array.isArray(v)) meta[k] = v;
  const { type, library, api, documentation, ...other } = meta;
  const doc = documentation || extras.sourceUrl;
  const data = {
    type: type || "documentation", library: library || extras.library, api, documentation: doc,
    title: page.title, aliases: page.aliases, tags: page.tags, ...other,
    source_url: extras.sourceUrl === doc ? undefined : extras.sourceUrl, imported_from: extras.label,
  };
  return dumpFrontMatter(data) + String(page.text || "").trim() + "\n";
}

/* ───────── markdown helpers ───────── */
// runs fn on the text outside fenced code blocks
export function mapOutsideFences(text, fn) {
  const parts = text.split(/(^(?:```|~~~)[^\n]*\n[\s\S]*?^(?:```|~~~)[ \t]*$)/m);
  return parts.map((p, i) => (i % 2 ? p : fn(p))).join("");
}
const encName = name => "#doc:" + encodeURIComponent(name).replace(/[()]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
// Relative links to imported pages become #doc: links; other relative links point at the source repository.
export function rewriteLinks(text, { from, names, info }) {
  const dir = from.includes("/") ? from.slice(0, from.lastIndexOf("/") + 1) : "";
  const EXT = ["", ".md", ".markdown", ".mdx", "/README.md", "/readme.md", "/index.md", "/index.mdx"];
  const fix = (href, image) => {
    if (!href || /^(?:[a-z][a-z0-9+.-]*:|\/\/|#)/i.test(href)) return href;
    const m = /^([^#?]*)([#?].*)?$/.exec(href);
    let p = m[1];
    try { p = decodeURIComponent(p); } catch {}
    const target = normalizePath(p.startsWith("/") ? p : dir + p);
    if (!image) for (const e of EXT) { const n = names.get((target + e).toLowerCase()); if (n) return encName(n); }
    if (info?.web) return image ? info.web.raw(target) : info.web.blob(target);
    return href;
  };
  const line = s => s.split(/(`[^`\n]*`)/).map((seg, i) => i % 2 ? seg : seg
    .replace(/(!?)\[((?:[^\[\]]|\[[^\]]*\])*)\]\(\s*(<[^>]+>|[^)\s]+)((?:\s+"[^"]*")?)\s*\)/g, (all, bang, label, href, title) => {
      const raw = href.startsWith("<") ? href.slice(1, -1) : href, out = fix(raw, !!bang);
      return out === raw ? all : `${bang}[${label}](${out.includes(" ") ? `<${out}>` : out}${title})`;
    })).join("");
  return mapOutsideFences(text, seg => seg.split("\n").map(l => {
    const def = /^(\s{0,3}\[[^\]]+\]:\s*)(<[^>]+>|\S+)(.*)$/.exec(l);
    if (def) { const raw = def[2].startsWith("<") ? def[2].slice(1, -1) : def[2], out = fix(raw, false); return out === raw ? l : def[1] + out + def[3]; }
    return line(l);
  }).join("\n"));
}


export const firstHeading = t => (/^#\s+(.+?)\s*#*\s*$/m.exec(t) || [])[1]?.replace(/[`*_]/g, "").trim();
export const baseName = p => p.split("/").pop().replace(/\.(md|markdown|mdx|txt)$/i, "");
export const asList = v => (Array.isArray(v) ? v : v ? [v] : []).map(x => (typeof x === "string" ? x : x?.label)).filter(Boolean);

/* ───────── request context ───────── */
export class RateLimitError extends Error {}
export function makeContext({ signal, onProgress, fetchImpl = globalThis.fetch?.bind(globalThis), delay = ms => new Promise(r => setTimeout(r, ms)) } = {}) {
  const warnings = [];
  const check = () => { if (signal?.aborted) throw new DOMException("Import cancelled", "AbortError"); };
  return {
    signal, warnings, check,
    progress: (message, done, total) => onProgress?.({ message, done, total }),
    warn: msg => { if (warnings.length < 50) warnings.push(msg); },
    async fetch(url, init = {}, { retries = 2 } = {}) {
      for (let a = 0; ; a++) {
        check();
        try {
          const r = await fetchImpl(url, { ...init, signal });
          if (r.status === 403 && r.headers.get("x-ratelimit-remaining") === "0") {
            const reset = Number(r.headers.get("x-ratelimit-reset"));
            throw new RateLimitError(`GitHub's rate limit is used up${reset ? " (resets " + new Date(reset * 1000).toLocaleTimeString() + ")" : ""}. Add an access token or try again later.`);
          }
          if ([429, 500, 502, 503, 504].includes(r.status) && a < retries) { await delay(400 * 2 ** a); continue; }
          return r;
        } catch (e) {
          if (e.name === "AbortError" || e instanceof RateLimitError || a >= retries) throw e;
          await delay(400 * 2 ** a);
        }
      }
    },
  };
}


export async function pool(items, n, fn, check) {
  let i = 0;
  const worker = async () => { while (i < items.length) { check?.(); const k = i++; await fn(items[k], k); } };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}
