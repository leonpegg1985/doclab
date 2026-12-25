// doclab-source-folder: a DocLab extension (see manifest.json). It registers with doclab-importer when that is active, in any start-up order.
let scope = null;
function install(scope, util, ctx) {
  const { normalizePath } = util;
  scope.registerSource({
    id: "folder", label: "Folder on this device",
    description: "Imports Markdown files from a folder you choose (needs a browser that can pick folders, such as desktop Chrome, Edge or Safari).",
    fields: [{ id: "files", label: "Folder", type: "directory" }, { id: "path", label: "Subfolder (optional)", placeholder: "whole folder" }],
    describe: cfg => ({ label: cfg.files?.[0]?.webkitRelativePath?.split("/")[0] || "Local folder", path: normalizePath(cfg.path || "") }),
    resyncable: () => false,
    persist: ({ files, ...rest }) => rest,
    async list(cfg) {
      const all = Array.from(cfg.files || []);
      if (!all.length) throw new Error("Choose a folder first.");
      const files = all.map(f => ({ path: normalizePath((f.webkitRelativePath || f.name).split("/").slice(1).join("/") || f.name), size: f.size, _f: f }))
        .filter(f => !/(^|\/)(\.git|node_modules)(\/|$)/.test(f.path));
      return { files, root: normalizePath(cfg.path || ""), meta: {} };
    },
    async read(cfg, file) { return (await file._f.text()).replace(/^\uFEFF/, ""); },
  });
}

export function activate(ctx) {
  const take = importer => { scope?.dispose(); scope = importer.scope(ctx.id); install(scope, importer.util, ctx); };
  // event names must start with "ext:" (names starting with "doc" would need the docs.read permission)
  ctx.on("ext:doclab-importer:ready", take);                            // the importer starts (or restarts) later…
  ctx.on("ext:doclab-importer:gone", () => { scope?.dispose(); scope = null; });
  if (globalThis.DocLabImporter) take(globalThis.DocLabImporter);       // …or is already running
}
export function deactivate() { scope?.dispose(); scope = null; }
