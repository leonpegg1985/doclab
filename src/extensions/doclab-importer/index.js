// doclab-importer: imports documentation from sources, with lifecycle hooks for processing it.
// Sources and processors are separate extensions that register with this one (see README):
//   - they find it through globalThis.DocLabImporter, or by listening for the "ext:doclab-importer:ready" event
//   - it announces "ext:doclab-importer:gone" when it is switched off, so they can remove what they added
import { createImporter } from "./api.js";
import { mountUI } from "./ui.js";

let importer = null, ui = null;

export async function activate(ctx) {
  importer = createImporter();
  Object.defineProperty(importer, "__id", { value: ctx.id });
  globalThis.DocLabImporter = importer;

  const importIdOf = source => (typeof source === "string" && source.startsWith("import:") ? source.slice(7) : undefined);
  const store = {
    // the pages that already exist under these names (to leave unchanged ones alone and never overwrite the user's own)
    async existing(names) {
      const have = new Map(ctx.docs.list().map(d => [d.name, d.source]));
      const out = new Map();
      for (const n of names) if (have.has(n)) out.set(n, { text: ctx.docs.get(n)?.text ?? "", importId: importIdOf(have.get(n)) });
      return out;
    },
    owned: async importId => ctx.docs.list().filter(d => d.source === "import:" + importId).map(d => d.name),
    saveMany: records => ctx.docs.saveMany(records),
    remove: names => ctx.docs.removeMany(names),
  };
  const host = {
    store,
    docs: { list: () => ctx.docs.list() },
    meta: { get: k => ctx.storage.get(k), put: (k, v) => ctx.storage.set(k, v) },
    ui: {
      banner: o => ctx.ui.banner(o),
      ask: o => ctx.ui.prompt(o),
      listen: (t, type, fn, o) => ctx.ui.listen(t, type, fn, o),
      addStyle: css => ctx.ui.addStyle(css),
      // a command-palette entry (Ctrl/Cmd+K) and a button at the top of the documents list
      addEntry(open) {
        ctx.commands.register({ id: "open", title: "Import documentation…", run: open });
        ctx.ui.add("docs-top", el => {
          const b = document.createElement("button");
          b.textContent = "⬇ Import documentation…"; b.title = "Import documentation from GitHub, GitLab, a ZIP file or a folder";
          b.style.cssText = "width:100%;margin:6px 0";
          b.onclick = open; el.append(b);
        }, { id: "button" });
        return () => ctx.ui.remove("button");
      },
    },
  };
  ui = mountUI(importer, host);
  importer.openUI = presetId => ui.open(presetId);
  await ctx.emit("ext:doclab-importer:ready", importer);
}

export async function deactivate(ctx) {
  await ctx.emit("ext:doclab-importer:gone", {});
  ui?.dispose(); ui = null;
  if (globalThis.DocLabImporter === importer) delete globalThis.DocLabImporter;
  importer = null;
}
