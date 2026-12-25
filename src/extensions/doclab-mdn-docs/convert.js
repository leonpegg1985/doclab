// Converts MDN Web Docs content (github.com/mdn/content, en-US) to plain Markdown. No DOM, no network.

// Folders of mdn/content that are offered as import presets
export const MDN_REPO = "mdn/content";
// (`library` is the name used in a page's properties and `tag` the topic tag)
export const MDN_SECTIONS = [
  { path: "web/javascript", label: "JavaScript", library: "JavaScript", tag: "javascript" },
  { path: "web/css", label: "CSS", library: "CSS", tag: "css" },
  { path: "web/html", label: "HTML", library: "HTML", tag: "html" },
  { path: "web/api", label: "Web APIs (large)", library: "Web APIs", tag: "web-api" },
  { path: "web/http", label: "HTTP", library: "HTTP", tag: "http" },
  { path: "web/svg", label: "SVG", library: "SVG", tag: "svg" },
  { path: "web/accessibility", label: "Accessibility", library: "Accessibility", tag: "accessibility" },
  { path: "learn_web_development", label: "Learn web development", library: "Learn web development", tag: "learn" },
  { path: "glossary", label: "Glossary", library: "Glossary", tag: "glossary" },
];

// An MDN macro such as {{domxref("Fetch API")}} as plain text
export function macroToText(name, args) {
  const n = name.toLowerCase(), a0 = args[0] || "", t = args[1] || a0;
  if (/xref$/.test(n) || /^(httpheader|httpmethod|httpstatus|event)$/.test(n)) return t ? "`" + t + "`" : "";
  if (/^(htmlelement|svgelement|mathmlelement)$/.test(n)) return a0 ? "`<" + a0.replace(/^<|>$/g, "") + ">`" : "";
  if (n === "htmlattrxref") return a0 ? "`" + a0 + "`" : "";
  if (n === "glossary") return t;
  if (n === "experimental_inline") return "*(Experimental)*";
  if (n === "deprecated_inline") return "*(Deprecated)*";
  if (n === "non-standard_inline") return "*(Non-standard)*";
  return "";
}

// The body of a page: macros, callouts and links; code blocks are left alone
export function cleanMdnBody(body) {
  return body.split(/(```[\s\S]*?```)/).map((part, i) => {
    if (i % 2) return part;
    return part
      .replace(/\{\{\s*([\w-]+)\s*(?:\(([\s\S]*?)\))?\s*\}\}/g, (_, name, inner = "") => {
        const args = [...inner.matchAll(/"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'/g)].map(m => m[1] ?? m[2]);
        return macroToText(name, args);
      })
      .replace(/^> \[!(\w+)\]\s*$/gm, (_, k) => `> **${k[0] + k.slice(1).toLowerCase()}:**`)
      .replace(/\]\(\/en-US\/docs\/([^)#\s]+)(#[^)]*)?\)/gi, "](#doc:$1)")             // other pages of the library
      .replace(/\]\(\/(?!\/)/g, "](https://developer.mozilla.org/")                      // any other site-relative link: the live site
      .replace(/\n{3,}/g, "\n\n");
  }).join("");
}

// title, slug and page type from the front matter at the top of a raw page
export function mdnFrontMatter(raw) {
  const out = {}, m = String(raw).match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?/);
  if (!m) return out;
  for (const l of m[1].split(/\r?\n/)) {
    const kv = l.match(/^([\w-]+):\s*(.*)$/);
    if (kv) out[kv[1]] = kv[2].trim().replace(/^["']|["']$/g, "");
  }
  return { title: out.title, slug: out.slug?.replace(/^\/+/, ""), pageType: out["page-type"] };
}

// The finished page: a heading, the cleaned body and the source and licence line
export function mdnPageText(title, slug, body) {
  const safe = String(title).replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `# ${safe}\n\n` + cleanMdnBody(body).trim() +
    `\n\n---\n*Source: [MDN Web Docs](https://developer.mozilla.org/en-US/docs/${slug}). ` +
    `Licensing: see the [mdn/content LICENSE](https://github.com/mdn/content/blob/main/LICENSE.md).*\n`;
}

/* ───────── page properties (type, library, api, documentation, tags) ───────── */

/**
 * The `type` property for an MDN page type (the `page-type` of the page's front matter).
 * @param {string} [pageType] For example `javascript-static-method`, `css-property`, `web-api-interface`.
 * @returns {string} `api-method`, `api-constructor`, `api-function`, `api-property`, `api-event`, `api-class`, `api-element`, `api-attribute`, `api-reference` (other reference pages) or `documentation` (guides, tutorials, glossary and anything unknown).
 * @example
 * mdnApiType("javascript-static-method");   // "api-method"
 * mdnApiType("guide");                      // "documentation"
 */
export function mdnApiType(pageType) {
  const t = String(pageType || "").toLowerCase();
  if (!/^(javascript|web-api|css|html|http|svg|webextension|mathml)-/.test(t)) return "documentation";
  if (/constructor/.test(t)) return "api-constructor";
  if (/method/.test(t)) return "api-method";
  if (/function/.test(t)) return "api-function";
  if (/property|accessor/.test(t)) return "api-property";
  if (/event/.test(t)) return "api-event";
  if (/(^|-)(class|interface)$/.test(t)) return "api-class";
  if (/-element$/.test(t)) return "api-element";
  if (/attribute/.test(t)) return "api-attribute";
  return "api-reference";
}

/**
 * The section of MDN a page belongs to.
 * @param {string} slug The page address, such as `Web/JavaScript/Reference/Global_Objects/Array/map`.
 * @returns {{ library: string, tag: string }} The library name (`JavaScript`, `CSS`, `Web APIs` …) and its topic tag; `MDN Web Docs` / `web` when the slug is in no known section.
 * @example
 * mdnSection("Web/API/Fetch_API");   // { library: "Web APIs", tag: "web-api" }
 */
export function mdnSection(slug) {
  const s = String(slug || "").toLowerCase();
  const hit = MDN_SECTIONS.find(x => s === x.path || s.startsWith(x.path + "/"));
  return hit ? { library: hit.library, tag: hit.tag } : { library: "MDN Web Docs", tag: "web" };
}

/**
 * The name of the thing a page documents, from the page title. MDN titles such as `Window: fetch() method` become `Window.fetch()`; `Array() constructor` becomes `new Array()`; other titles stay as they are.
 * @param {string} title
 * @returns {string}
 * @example
 * mdnApiName("Window: fetch() method");   // "Window.fetch()"
 * mdnApiName("Array.prototype.map()");    // "Array.prototype.map()"
 */
export function mdnApiName(title) {
  const t = String(title).trim();
  let m = /^([\w$.]+):\s*([\w$.]+)(\(\))?(?:\s+(?:static\s+|instance\s+)?(?:method|property|constructor))?$/.exec(t);
  if (m) return `${m[1]}.${m[2]}${m[3] || ""}`;
  m = /^([\w$.]+)\(\)\s+constructor$/.exec(t);
  return m ? `new ${m[1]}()` : t;
}

/**
 * The first line of the code block under the page's "Syntax" heading.
 * @param {string} body The page's Markdown.
 * @returns {string} The line, or `""` when the page has none.
 * @example
 * mdnSyntax("## Syntax\n\n```js\nmap(callbackFn)\nmap(callbackFn, thisArg)\n```");   // "map(callbackFn)"
 */
export function mdnSyntax(body) {
  const m = /^##\s+Syntax\s*\n+```[^\n]*\n([\s\S]*?)\n```/m.exec(String(body));
  return m ? (m[1].split("\n").map(l => l.trim()).find(Boolean) || "") : "";
}

/**
 * The `api` property: for a method or function the name with the parameters from its syntax (`Array.prototype.map(callbackFn)`), for a constructor its syntax line, otherwise the name.
 * @param {string} title The page title.
 * @param {string} body The page's Markdown.
 * @param {string} type The page's `type` from `mdnApiType`.
 * @returns {string} `""` for a page that does not document an API (a guide, for example).
 * @example
 * mdnApi("Array.prototype.map()", "## Syntax\n\n```js\nmap(callbackFn)\n```", "api-method");   // "Array.prototype.map(callbackFn)"
 */
export function mdnApi(title, body, type) {
  if (!type.startsWith("api-")) return "";
  const name = mdnApiName(title), line = mdnSyntax(body).replace(/;$/, "");
  if (type === "api-constructor" && /^new\s/.test(line)) return line.length > 120 ? line.slice(0, 117) + "…" : line;
  if (type === "api-method" || type === "api-function") {
    const call = /^(?:new\s+)?[\w$.]+(\(.*\))$/.exec(line);
    if (call) return name.replace(/\(\)$/, "") + (call[1].length > 100 ? "(…)" : call[1]);
  }
  return name;
}

/**
 * The properties of an MDN page in DocLab's API-page layout, for the importer to write at the top of the page.
 * @param {{ title: string, slug: string, pageType?: string, body: string }} page
 * @returns {{ type: string, library: string, api?: string, documentation: string, page_type?: string, slug: string, tags: string[] }}
 *   `documentation` is the page on developer.mozilla.org; `tags` holds the topic, `mdn`, `api` for API pages, and the MDN page type.
 * @example
 * mdnMeta({ title: "Array.from()", slug: "Web/JavaScript/Reference/Global_Objects/Array/from", pageType: "javascript-static-method", body: "## Syntax\n\n```js\nArray.from(arrayLike)\n```" });
 * // { type: "api-method", library: "JavaScript", api: "Array.from(arrayLike)", documentation: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/from",
 * //   page_type: "javascript-static-method", slug: "Web/JavaScript/Reference/Global_Objects/Array/from", tags: ["javascript", "mdn", "api", "javascript-static-method"] }
 */
export function mdnMeta({ title, slug, pageType, body }) {
  const type = mdnApiType(pageType), { library, tag } = mdnSection(slug), api = mdnApi(title, body, type);
  const tags = [...new Set([tag, "mdn", ...(type.startsWith("api-") ? ["api"] : []), pageType].filter(Boolean))];
  return { type, library, ...(api ? { api } : {}), documentation: `https://developer.mozilla.org/en-US/docs/${slug}`, ...(pageType ? { page_type: pageType } : {}), slug, tags };
}
