// doclab-docusaurus-docs: a DocLab extension (see manifest.json). It registers with doclab-importer when that is active, in any start-up order.
let scope = null;
// Docusaurus / MDX documentation. Selected automatically for the facebook/docusaurus repository and for folders named docs.
const mapOutsideFences = (text, fn) => text.split(/(^(?:```|~~~)[^\n]*\n[\s\S]*?^(?:```|~~~)[ \t]*$)/m).map((p, i) => (i % 2 ? p : fn(p))).join("");
const firstHeading = t => (/^#\s+(.+?)\s*#*\s*$/m.exec(t) || [])[1]?.replace(/[`*_]/g, "").trim();

function convertAdmonitions(text) {
  const out = [];
  let inFence = false, depth = 0;
  for (const line of text.split("\n")) {
    if (/^\s*(```|~~~)/.test(line)) inFence = !inFence;
    const open = !inFence && /^:::\s*(\w+)(?:\[([^\]]*)\]|\s+(.+))?\s*$/.exec(line);
    if (open) { depth++; const kind = open[1][0].toUpperCase() + open[1].slice(1), title = (open[2] || open[3] || "").trim(); out.push(`> **${kind}${title ? ": " + title : ""}**`, ">"); continue; }
    if (!inFence && depth && /^:::\s*$/.test(line)) { depth--; continue; }
    out.push(depth ? (line ? "> " + line : ">") : line);
  }
  return out.join("\n");
}

function install(scope, util, ctx) {
  scope.registerProcessor({
    id: "docusaurus", label: "Docusaurus / MDX",
    description: "For Docusaurus sites and other MDX documentation. Removes import/export lines and JSX wrappers, turns admonitions (:::note) into quotes and tab items into headings, and writes type, library, documentation and tags as a yaml properties block at the top.",
    defaultPrefix: "",
    defaultGroup: "Docusaurus docs",
    match: info => (/docusaurus/i.test(info.repo || "") ? 0.9 : /(^|\/)(website\/)?docs(\/|$)/.test(info.path || "") ? 0.3 : 0),
    hooks: {
      "file:accept": (accepted, ctx) => accepted && /\.(md|mdx)$/i.test(ctx.path) && !/(^|\/)_[^/]*$/.test(ctx.path),
      "page:process": (draft, ctx) => {
        let t = mapOutsideFences(draft.text, seg => seg
          .replace(/^import\s+[\w{},*\s]+\s+from\s+['"][^'"]+['"];?\s*$/gm, "")
          .replace(/^export\s+(?:const|let|default|\{)[^\n]*$/gm, "")
          .replace(/<TabItem\b([^>]*)>/g, (_, attrs) => { const l = /label="([^"]+)"/.exec(attrs)?.[1] || /value="([^"]+)"/.exec(attrs)?.[1]; return l ? `\n#### ${l}\n` : ""; })
          .replace(/<\/?(?:Tabs|TabItem)\b[^>]*>/g, "")
          .replace(/^\s*<[A-Z]\w*(?:\s[^>]*)?\/>\s*$/gm, ""));
        t = convertAdmonitions(t).replace(/\n{3,}/g, "\n\n").trim();
        const fm = ctx.util.parseFrontMatter(ctx.text).data;   // the original front matter: title, sidebar_label, description, slug …
        // the properties block (type, library, documentation …) is written by composePage in doclab-importer; the library is the repository's name
        const library = ctx.info?.repo ? String(ctx.info.repo).split("/").pop() : ctx.info?.label;
        return {
          ...draft, title: String(fm.title || fm.sidebar_label || firstHeading(t) || draft.title), text: t,
          tags: [...new Set(["docusaurus", ...draft.tags])],
          meta: { type: "documentation", library, description: fm.description, slug: fm.slug },
        };
      },
    },
  });
  scope.registerPreset({ id: "docusaurus-docs", label: "Docusaurus documentation", note: "GitHub · facebook/docusaurus · website/docs", source: "github", cfg: { repo: "facebook/docusaurus", path: "website/docs" }, processors: ["docusaurus"], prefix: "Docusaurus" });
}

export function activate(ctx) {
  const take = importer => { scope?.dispose(); scope = importer.scope(ctx.id); install(scope, importer.util, ctx); };
  // event names must start with "ext:" (names starting with "doc" would need the docs.read permission)
  ctx.on("ext:doclab-importer:ready", take);                            // the importer starts (or restarts) later…
  ctx.on("ext:doclab-importer:gone", () => { scope?.dispose(); scope = null; });
  if (globalThis.DocLabImporter) take(globalThis.DocLabImporter);       // …or is already running
}
export function deactivate() { scope?.dispose(); scope = null; }
