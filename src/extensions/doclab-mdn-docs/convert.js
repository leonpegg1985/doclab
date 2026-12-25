// Converts MDN Web Docs content (github.com/mdn/content, en-US) to plain Markdown. No DOM, no network.

// Folders of mdn/content that are offered as import presets
export const MDN_REPO = "mdn/content";
export const MDN_SECTIONS = [
  { path: "web/javascript", label: "JavaScript" },
  { path: "web/css", label: "CSS" },
  { path: "web/html", label: "HTML" },
  { path: "web/api", label: "Web APIs (large)" },
  { path: "web/http", label: "HTTP" },
  { path: "web/svg", label: "SVG" },
  { path: "web/accessibility", label: "Accessibility" },
  { path: "learn_web_development", label: "Learn web development" },
  { path: "glossary", label: "Glossary" },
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
