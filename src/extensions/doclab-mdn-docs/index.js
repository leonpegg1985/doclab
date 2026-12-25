// doclab-mdn-docs: a DocLab extension (see manifest.json). It registers with doclab-importer when that is active, in any start-up order.
// A processor for MDN Web Docs plus one import preset per MDN section; the files themselves come from the GitHub source.
import { MDN_REPO, MDN_SECTIONS, mdnFrontMatter, mdnMeta, mdnPageText } from "./convert.js";

let scope = null;

// (not named install: the extension host calls an exported install() as a lifecycle hook)
export function registerMdnDocs(scope) {
  scope.registerProcessor({
    id: "mdn", label: "MDN Web Docs",
    description: "For files/en-us in mdn/content. Takes each page's index.md, turns MDN macros into plain text, points links at your own pages, names pages after their MDN address (Web/JavaScript/Reference/…), adds the source and licence line and writes type, library, api, documentation and tags as a yaml properties block at the top.",
    defaultGroup: "MDN Web Docs",
    match: info => (info.source === "github" && info.repo?.toLowerCase() === MDN_REPO ? 1 : 0),
    hooks: {
      "file:accept": (accepted, ctx) => accepted && /(^|\/)index\.md$/.test(ctx.path),
      "page:process": (draft, ctx) => {
        const fm = mdnFrontMatter(ctx.text);
        const slug = fm.slug || ctx.path.replace(/\/?index\.md$/, "") || draft.title;
        const title = fm.title || slug.split("/").pop();
        // type, library, api, documentation and tags go into the page's properties (see composePage in doclab-importer)
        const { tags, ...meta } = mdnMeta({ title, slug, pageType: fm.pageType, body: draft.text });
        return { ...draft, title, slug, text: mdnPageText(title, slug, draft.text), aliases: [], tags, meta };
      },
      // the page name is the MDN address, which has capital letters that the file path does not
      "pages:ready": (pages, ctx) => {
        const seen = new Set(), out = [];
        for (const p of pages) {
          const name = p.slug || p.name, key = name.toLowerCase();
          if (seen.has(key)) { ctx.warn(`${p.srcPath}: another page is already called ${name}`); continue; }
          seen.add(key);
          out.push({ ...p, name });
        }
        return out;
      },
    },
  });
  for (const s of MDN_SECTIONS) {
    const path = "files/en-us/" + s.path;
    scope.registerPreset({ id: "mdn-" + s.path.replace(/\W+/g, "-"), label: `MDN: ${s.label}`, note: `GitHub · ${MDN_REPO} · ${path}`, source: "github", cfg: { repo: MDN_REPO, path }, processors: ["mdn"] });
  }
}

export function activate(ctx) {
  const take = importer => { scope?.dispose(); scope = importer.scope(ctx.id); registerMdnDocs(scope); };
  // event names must start with "ext:" (names starting with "doc" would need the docs.read permission)
  ctx.on("ext:doclab-importer:ready", take);                            // the importer starts (or restarts) later…
  ctx.on("ext:doclab-importer:gone", () => { scope?.dispose(); scope = null; });
  if (globalThis.DocLabImporter) take(globalThis.DocLabImporter);       // …or is already running
}
export function deactivate() { scope?.dispose(); scope = null; }
