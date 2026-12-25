// The importer API: registries for sources, processors and presets, the hook points, and the import pipeline. No DOM.
import { createHooks } from "./hooks.js";
import { normalizePath, splitPath, stripPrefix, defaultName, parseGlobs, composePage, rewriteLinks, parseFrontMatter, makeContext, pool, RateLimitError, firstHeading, baseName, asList } from "./core.js";

// Lifecycle hooks, in the order they fire during an import. "filter" hooks receive the current value and return a new one.
export const HOOK_POINTS = {
  "import:start":     "emit    { info, source, processors }                       an import is about to list files",
  "import:listed":    "filter  value = files[] ({path,size})                      change the file list (add, drop, rename)",
  "file:accept":      "filter  value = boolean (default: Markdown files)          take or skip a file (ctx.path, ctx.file)",
  "file:name":        "filter  value = page name (default: prefix + path)         choose the DocLab page name (ctx.path)",
  "file:text":        "filter  value = the file's text                            fix the raw text before it is parsed (ctx.path, ctx.name)",
  "page:process":     "filter  value = draft {title,text,tags,aliases,meta}       convert the page; return false to skip it; ctx.addPage(draft) adds extra pages",
  "pages:ready":      "filter  value = drafts[] (all pages, with .name)           look at every page at once (indexes, cross references)",
  "page:beforeSave":  "filter  value = record {name,text,title,...}               last chance to change a page; return false to skip it",
  "import:done":      "emit    result                                             finished (also after a preview as import:previewed)",
  "import:error":     "emit    error                                              the import failed or was cancelled",
};
const DEFAULT_ACCEPT = p => /\.(md|markdown|mdx)$/i.test(p);

function validateSource(p) {
  if (!p || typeof p !== "object") throw new Error("A source must be an object.");
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(p.id || "")) throw new Error('A source needs an "id" (letters, digits, - _ .).');
  if (!p.label) throw new Error(`Source "${p.id}" needs a label.`);
  for (const fn of ["describe", "list", "read"]) if (typeof p[fn] !== "function") throw new Error(`Source "${p.id}" needs a ${fn}() function.`);
}
function validateProcessor(p) {
  if (!p || typeof p !== "object") throw new Error("A processor must be an object.");
  if (!/^[a-z0-9][a-z0-9._-]*$/i.test(p.id || "")) throw new Error('A processor needs an "id" (letters, digits, - _ .).');
  if (!p.label) throw new Error(`Processor "${p.id}" needs a label.`);
  for (const [n, h] of Object.entries(p.hooks || {})) if (typeof (h?.fn || h) !== "function") throw new Error(`Processor "${p.id}": hook "${n}" must be a function.`);
}

export function createImporter() {
  const sources = new Map(), processors = new Map(), presets = new Map(), subs = new Set(), hooks = createHooks();
  const procHooks = new Map();   // processor id -> unsubscribe functions
  const changed = () => subs.forEach(f => { try { f(); } catch {} });

  const api = {
    version: "1.0",
    HOOK_POINTS,
    hooks,
    util: { normalizePath, splitPath, stripPrefix, defaultName, parseGlobs, composePage, rewriteLinks, parseFrontMatter, firstHeading, baseName, asList, RateLimitError },

    registerSource(p, owner = "") {
      validateSource(p);
      sources.set(p.id, { ...p, owner });
      changed();
      return () => { if (sources.get(p.id)?.owner === owner) { sources.delete(p.id); changed(); } };
    },
    registerProcessor(p, owner = "") {
      validateProcessor(p);
      procHooks.get(p.id)?.forEach(off => off());
      const offs = Object.entries(p.hooks || {}).map(([name, h]) => hooks.on(name, h.fn || h, { id: `${p.id}:${name}`, owner: p.id, priority: h.priority ?? 0, when: ctx => !!ctx.processors?.has(p.id) }));
      procHooks.set(p.id, offs);
      processors.set(p.id, { ...p, owner });
      changed();
      return () => { procHooks.get(p.id)?.forEach(off => off()); procHooks.delete(p.id); if (processors.get(p.id)?.owner === owner) { processors.delete(p.id); changed(); } };
    },
    registerPreset(p, owner = "") {
      if (!p?.id || !p.label || !p.source) throw new Error("A preset needs id, label and source.");
      presets.set(p.id, { processors: [], cfg: {}, ...p, owner });
      changed();
      return () => { presets.delete(p.id); changed(); };
    },
    // handlers that run for every import (use a processor's hooks to run only for matching sources)
    on: (name, fn, opts) => hooks.on(name, fn, opts),
    // everything an extension registers through a scope is removed by dispose(), so deactivating cleans up
    scope(owner) {
      const offs = new Set(), track = off => { offs.add(off); return () => { off(); offs.delete(off); }; };
      return {
        owner,
        registerSource: p => track(api.registerSource(p, owner)),
        registerProcessor: p => track(api.registerProcessor(p, owner)),
        registerPreset: p => track(api.registerPreset(p, owner)),
        on: (n, f, o) => track(api.on(n, f, { ...o, owner })),
        dispose() { for (const off of [...offs]) off(); offs.clear(); },
      };
    },
    sources: () => [...sources.values()],
    processors: () => [...processors.values()],
    presets: () => [...presets.values()],
    source: id => sources.get(id) || null,
    // the choices for a "combo" field of a source (for example the branches and tags of a repository), read through the source's own fetch
    async loadOptions(sourceId, fieldId, cfg, opts = {}) {
      const src = sources.get(sourceId), f = src?.fields?.find(x => x.id === fieldId);
      if (!f?.load) return [];
      return f.load(cfg, makeContext({ signal: opts.signal, fetchImpl: opts.fetchImpl || src.fetch, delay: opts.delay }));
    },
    processor: id => processors.get(id) || null,
    onChange(f) { subs.add(f); return () => subs.delete(f); },
    // processors ranked by how well they fit a source description
    suggest(info) {
      return [...processors.values()].map(p => { let score = 0; try { score = Number(p.match?.(info)) || 0; } catch {} return { processor: p, score }; })
        .sort((a, b) => b.score - a.score);
    },
    run: opts => runImport(api, opts),
  };
  return api;
}

// opts: { sourceId, cfg, processors:[ids], options:{[id]:{}}, prefix, group, include, exclude, prune, overwrite, importId, store, signal, onProgress, dryRun, fetchImpl, delay }
// store: { existing(names) -> Map(name -> {text, importId}), owned(importId) -> names[], saveMany(records), remove(names) }
async function runImport(api, opts) {
  const { cfg = {}, store, importId = "import" } = opts, hooks = api.hooks;
  const src = api.source(opts.sourceId);
  if (!src) throw new Error(`The source “${opts.sourceId}” isn't installed.`);
  const active = new Set(opts.processors || []);
  for (const id of active) if (!api.processor(id)) throw new Error(`The processor “${id}” isn't installed.`);
  const procs = [...active].map(id => api.processor(id));
  const optionsOf = id => { const p = api.processor(id); return { ...Object.fromEntries((p?.options || []).map(o => [o.id, o.default])), ...(opts.options?.[id] || {}) }; };

  // requests made while listing and reading go through the source extension's own fetch (so its manifest "hosts" apply)
  const base = makeContext({ signal: opts.signal, onProgress: opts.onProgress, fetchImpl: opts.fetchImpl || src.fetch, delay: opts.delay });
  const ctx = Object.assign(base, { processors: active, optionsOf, util: api.util, importId });
  try {
    ctx.progress("Listing files…");
    const listing = await src.list(cfg, ctx);
    for (const w of listing.warnings || []) ctx.warn(w);
    const root = normalizePath(listing.root ?? cfg.path ?? "");
    const info = { ...src.describe(cfg, listing.meta || {}), source: src.id };
    ctx.info = info;
    ctx.prefix = (opts.prefix ?? "").trim() || procs.find(p => p.defaultPrefix)?.defaultPrefix || "";
    await hooks.emit("import:start", { info, source: src.id, processors: [...active] }, ctx);

    const files0 = await hooks.filter("import:listed", listing.files, ctx);
    const inc = parseGlobs(opts.include), exc = parseGlobs(opts.exclude), skipped = { type: 0, filter: 0, large: 0 };
    const files = [];
    for (const f of Array.isArray(files0) ? files0 : listing.files) {
      const np = normalizePath(f.path), rel = stripPrefix(np, root);
      if (root && np !== root && !np.startsWith(root + "/")) { skipped.filter++; continue; }
      const fctx = { ...ctx, path: rel, file: f };
      if (!(await hooks.filter("file:accept", DEFAULT_ACCEPT(rel), fctx))) { skipped.type++; continue; }
      if ((inc.length && !inc.some(r => r.test(rel))) || exc.some(r => r.test(rel))) { skipped.filter++; continue; }
      if (f.size > 3e6) { skipped.large++; ctx.warn(`${rel} is larger than 3 MB and was skipped.`); continue; }
      files.push({ ...f, rel });
    }
    // page names (made unique) and the path -> name map used to rewrite links
    const used = new Map(), names = new Map();
    for (const f of files) {
      let nm = await hooks.filter("file:name", defaultName(f.rel, ctx.prefix), { ...ctx, path: f.rel, file: f });
      if (typeof nm !== "string" || !nm.trim()) nm = defaultName(f.rel, ctx.prefix);
      const k = nm.toLowerCase(), n = (used.get(k) || 0) + 1;
      used.set(k, n);
      if (n > 1) nm = `${nm} (${n})`;
      f.name = nm;
      names.set(normalizePath(f.path).toLowerCase(), nm);
    }
    const head = { warnings: ctx.warnings, skipped, info, total: files.length, root, prefix: ctx.prefix };
    if (opts.dryRun) {
      const r = { ...head, plan: files.map(f => ({ path: f.rel, name: f.name, size: f.size })) };
      await hooks.emit("import:previewed", r, ctx);
      return r;
    }

    const pages = [], errors = [];
    let done = 0;
    await pool(files, opts.concurrency || 6, async f => {
      try {
        const fctx = { ...ctx, path: f.rel, file: f, name: f.name };
        let text = await src.read(cfg, f, ctx);
        text = await hooks.filter("file:text", text, fctx);
        const { data, body } = parseFrontMatter(String(text).replace(/\r\n/g, "\n"));
        const { title, tags, aliases, ...rest } = data;
        const extra = [];
        const draft0 = { title: String(title || firstHeading(body) || baseName(f.rel)), tags: asList(tags), aliases: asList(aliases), meta: rest, text: body };
        const draft = await hooks.filter("page:process", draft0, { ...fctx, text, addPage: d => extra.push(d) }, { stopWhen: v => v === false || v === null });
        const out = [];
        if (draft && typeof draft === "object") out.push({ ...draft, name: f.name });
        extra.forEach((d, i) => out.push({ ...d, name: d.name || `${f.name} (${i + 2})` }));
        for (const p of out) {
          if (typeof p.text !== "string") continue;
          if (p.rewriteLinks !== false) p.text = rewriteLinks(p.text, { from: normalizePath(f.path), names, info });
          pages.push({ ...p, srcPath: f.rel, srcFull: f.path });
        }
      } catch (e) {
        if (e.name === "AbortError" || e instanceof RateLimitError) throw e;
        errors.push(`${f.rel}: ${e.message}`);
      }
      ctx.progress(`Processing… ${f.rel}`, ++done, files.length);
    }, ctx.check);

    let all = await hooks.filter("pages:ready", pages, ctx);
    if (!Array.isArray(all)) all = pages;
    all = all.filter(p => p && typeof p.text === "string" && p.name).sort((a, b) => a.name.localeCompare(b.name));

    const group = (opts.group || "").trim() || procs.find(p => p.defaultGroup)?.defaultGroup || info.label;
    const existing = await store.existing(all.map(p => p.name)), toWrite = [], res = { added: 0, updated: 0, unchanged: 0, conflicts: [], removed: 0, skipped: 0 }, seen = new Set();
    for (const p of all) {
      seen.add(p.name);
      const url = p.srcFull ? info.web?.blob?.(p.srcFull) : undefined;
      let rec = { name: p.name, text: composePage(p, { sourceUrl: url, label: info.label, library: info.repo ? String(info.repo).split("/").pop() : info.label }), title: p.title, source: "import:" + importId, group, ...(url ? { url } : {}) };
      rec = await hooks.filter("page:beforeSave", rec, { ...ctx, draft: p }, { stopWhen: v => v === false || v === null });
      if (!rec) { res.skipped++; continue; }
      const old = existing.get(rec.name);
      if (old && old.text === rec.text) { res.unchanged++; continue; }
      if (old && old.importId !== importId && (opts.overwrite || "ours") !== "all") { res.conflicts.push(rec.name); continue; }
      old ? res.updated++ : res.added++;
      toWrite.push(rec);
    }
    ctx.check();
    if (toWrite.length) { ctx.progress("Saving…"); await store.saveMany(toWrite); }
    if (opts.prune) {
      const gone = (await store.owned(importId)).filter(n => !seen.has(n));
      if (gone.length) { await store.remove(gone); res.removed = gone.length; }
    }
    const result = { ...head, ...res, errors, names: all.map(p => p.name) };
    await hooks.emit("import:done", result, ctx);
    return result;
  } catch (e) {
    await hooks.emit("import:error", e, ctx);
    throw e;
  }
}
