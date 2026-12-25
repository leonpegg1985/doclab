// The importer's user interface: one panel, built with plain DOM calls, styles injected on first use.
// It only talks to the app through the DocLab bridge object (docs, meta, ui) passed in as `host`.
const CSS = `
#dlimPanel{position:fixed;inset:0;z-index:35;background:rgba(0,0,0,.55);display:flex;justify-content:center;align-items:flex-start;padding:max(env(safe-area-inset-top),12px) 10px 10px}
#dlimPanel[hidden]{display:none}
#dlimCard{background:var(--panel,#171a21);color:var(--fg,#e6e8ee);border:1px solid var(--line,#2a2f3a);border-radius:14px;width:min(100%,700px);max-height:calc(100dvh - 24px);display:flex;flex-direction:column;padding:12px;box-shadow:0 20px 50px rgba(0,0,0,.5)}
#dlimBody{overflow:auto;min-height:0;flex:1}
#dlimProg{border:1px solid var(--line,#2a2f3a);border-radius:10px;padding:8px 10px;margin:0 0 10px;background:var(--bg,#0f1115)}
#dlimProg[hidden]{display:none}
#dlimProg .bar{height:6px;background:#1b1f27;border-radius:99px;overflow:hidden}
#dlimProg .bar i{display:block;height:100%;width:0;background:#6ea8ff;transition:width .2s}
#dlimProg .bar i.indet{animation:dlimPulse 1.2s ease-in-out infinite}
@keyframes dlimPulse{50%{opacity:.4}}
.dlim-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.dlim-sec{margin:0 0 16px}
.dlim-sec h4{margin:10px 0 4px;font-size:12px;letter-spacing:.06em;text-transform:uppercase;color:var(--mut,#8b93a5)}
.dlim-note{font-size:12px;color:var(--mut,#8b93a5);overflow-wrap:anywhere}
.dlim-field{display:flex;flex-direction:column;gap:3px;margin:8px 0;font-size:12px;color:var(--mut,#8b93a5)}
.dlim-field input[type=text],.dlim-field input[type=password],.dlim-field select,.dlim-field textarea{font-size:15px;color:var(--fg,#e6e8ee);width:100%}
.dlim-combo{display:flex;flex-direction:column;gap:6px}.dlim-combo button{align-self:flex-start}.dlim-field.dlim-check{flex-direction:row;align-items:center;gap:8px;font-size:14px;color:var(--fg,#e6e8ee)}
.dlim-item{display:flex;align-items:center;gap:8px;padding:8px 0;border-top:1px solid #1d222b;flex-wrap:wrap}
.dlim-item .dlim-main{flex:1;min-width:180px;overflow-wrap:anywhere}
.dlim-item button,#dlimPanel .dlim-row button{min-height:36px;padding:2px 14px}
.dlim-danger{color:#ff8da0}
.dlim-result{margin:10px 0;padding:10px;border:1px solid var(--line,#2a2f3a);border-radius:10px;background:var(--bg,#0f1115)}
.dlim-list{max-height:180px;overflow:auto;margin-top:6px;font-family:ui-monospace,monospace;white-space:pre}
.dlim-err{color:#ff8da0;font-size:12px;margin-top:4px;overflow-wrap:anywhere}
.dlim-badge{font-size:11px;color:#9ad0a4;border:1px solid #2c4a35;border-radius:99px;padding:0 6px;margin-left:6px}
`;

const el = (tag, cls = "", text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const when = t => (t ? new Date(t).toLocaleString() : "never");

export function mountUI(importer, host) {
  const style = el("style"); style.id = "dlimCss"; style.textContent = CSS; document.head.append(style);
  const panel = el("div"); panel.id = "dlimPanel"; panel.hidden = true;
  panel.innerHTML = `<div id="dlimCard" role="dialog" aria-label="Import documentation">
    <div class="dlim-row" style="margin:0 0 6px"><b style="flex:1;font-size:16px">Import documentation</b><button id="dlimClose" aria-label="Close">✕</button></div>
    <div id="dlimProg" hidden><div class="dlim-row" style="margin:0 0 6px"><span id="dlimProgText" class="dlim-note" style="flex:1"></span><button id="dlimCancel">Cancel</button></div><div class="bar"><i id="dlimProgBar"></i></div></div>
    <div id="dlimBody"></div></div>`;
  document.body.append(panel);
  const $ = id => panel.querySelector("#" + id);

  const st = { sourceId: "", cfg: {}, procs: new Set(), procAuto: true, options: {}, prefix: "", group: "", include: "", exclude: "", prune: false, overwrite: "ours", scan: null, result: null, run: null, saved: [] };
  const store = host.store;
  const owned = id => host.docs.list().filter(d => d.source === "import:" + id);
  const close = () => { if (st.run) return host.ui.banner({ level: "warn", title: "An import is running", message: "Cancel it first.", timeout: 3000 }); panel.hidden = true; };
  const open = async presetId => {
    host.ui.closeDrawers?.();
    if (!st.saved.length) st.saved = (await host.meta.get("imports")) || [];
    panel.hidden = false;
    if (presetId) applyPreset(importer.presets().find(p => p.id === presetId));
    render();
  };
  const onKey = e => { if (e.key === "Escape" && !panel.hidden && !document.querySelector("dialog[open]")) { close(); e.stopPropagation(); } };
  document.addEventListener("keydown", onKey, true);
  panel.addEventListener("click", e => { if (e.target === panel) close(); });
  $("dlimClose").onclick = close;
  $("dlimCancel").onclick = () => st.run?.abort();
  const offChange = importer.onChange(() => { if (!panel.hidden) render(); });
  const offEntry = host.ui.addEntry?.(() => open());

  const defaults = p => Object.fromEntries((p?.options || []).map(o => [o.id, o.default]));
  function applyPreset(p) {
    if (!p) return;
    Object.assign(st, { sourceId: p.source, cfg: { ...p.cfg }, procs: new Set(p.processors || []), procAuto: false, prefix: p.prefix || "", include: "", exclude: "", prune: false, scan: null, result: null });
    st.options = Object.fromEntries((p.processors || []).map(id => [id, defaults(importer.processor(id))]));
  }
  const infoOf = src => { try { return { ...src.describe(st.cfg, {}), source: src.id }; } catch { return { source: src?.id }; } };
  function autoProcessors(src) {
    if (!st.procAuto || !src) return;
    const next = new Set(importer.suggest(infoOf(src)).filter(s => s.score >= 0.3).map(s => s.processor.id));
    for (const id of next) if (!st.options[id]) st.options[id] = defaults(importer.processor(id));
    st.procs = next;
  }

  function section(parent, title, note) {
    const s = el("section", "dlim-sec"); s.append(el("h4", "", title));
    if (note) s.append(el("div", "dlim-note", note));
    parent.append(s); return s;
  }
  function item(parent, title, sub, buttons = []) {
    const r = el("div", "dlim-item"), m = el("div", "dlim-main");
    m.append(el("b", "", title)); if (sub) m.append(el("div", "dlim-note", sub));
    r.append(m);
    for (const [label, fn, cls] of buttons) {
      const b = el("button", cls || "", label);
      b.onclick = async () => { b.disabled = true; try { await fn(); } catch (e) { host.ui.banner({ level: "error", title: "Action failed", message: e.message }); } finally { b.disabled = false; } };
      r.append(b);
    }
    parent.append(r);
  }
  function select(opts, value, onChange) {
    const s = el("select");
    for (const [v, l] of opts) { const o = el("option", "", l); o.value = v; s.append(o); }
    s.value = value; s.onchange = () => onChange(s.value); return s;
  }
  // A "combo" field: a drop-down filled by the source's load(cfg, ctx) -> [{ value, label, group }], plus "Other…" to type a value
  // (a commit, say). Without a list (loading failed, nothing to ask yet) it is a plain text box.
  function fillCombo(box, f, src) {
    const CUSTOM = "\u0000other", cur = st.cfg[f.id] || "", key = (f.dependsOn || []).map(k => st.cfg[k] || "").join("\n");
    const typeBox = value => {
      const i = el("input"); i.type = "text"; i.value = value; i.placeholder = f.placeholder || ""; i.spellcheck = false; i.autocapitalize = "off";
      i.oninput = () => { st.cfg[f.id] = i.value; st.scan = null; };
      return i;
    };
    box.replaceChildren();
    if (f.ready && !f.ready(st.cfg)) { box.append(typeBox(cur)); return; }
    let e = (st.opts ||= {})[f.id];
    if (!e || e.key !== key) {
      const mine = e = st.opts[f.id] = { key, status: "loading", items: [] };
      importer.loadOptions(src.id, f.id, st.cfg).then(items => { mine.status = "ready"; mine.items = items; }, err => { mine.status = "error"; mine.error = err?.message || String(err); })
        .finally(() => { if (st.opts[f.id] === mine && box.isConnected) fillCombo(box, f, src); });
    }
    if (e.status === "loading") { const s = el("select"); s.disabled = true; s.append(el("option", "", "Loading…")); box.append(s); return; }
    if (e.status === "error") {
      const retry = el("button", "", "Try again"); retry.type = "button"; retry.onclick = () => { delete st.opts[f.id]; fillCombo(box, f, src); };
      box.append(typeBox(cur), el("div", "dlim-note", `Couldn't load the list (${e.error}). Type a value instead.`), retry);
      return;
    }
    const s = el("select"); let group = null, grpEl = null;
    for (const it of e.items) {
      const o = el("option", "", it.label ?? it.value); o.value = it.value;
      if (it.group && it.group !== group) { group = it.group; grpEl = el("optgroup"); grpEl.label = group; s.append(grpEl); }
      (it.group ? grpEl : s).append(o);
    }
    const other = el("option", "", "Other… (a commit or another name)"); other.value = CUSTOM; s.append(other);
    s.value = e.items.some(it => it.value === cur) ? cur : CUSTOM;
    const extra = el("div");
    const sync = focus => { extra.replaceChildren(); if (s.value === CUSTOM) { const t = typeBox(e.items.some(it => it.value === st.cfg[f.id]) ? "" : st.cfg[f.id] || ""); extra.append(t); if (focus) t.focus(); } };
    s.onchange = () => { st.scan = null; st.cfg[f.id] = s.value === CUSTOM ? "" : s.value; sync(true); };
    sync(false);
    box.append(s, extra);
  }
  function field(f, src) {
    const wrap = el(f.type === "combo" ? "div" : "label", "dlim-field");
    let input;
    if (f.type === "boolean") {
      input = el("input"); input.type = "checkbox"; input.checked = st.cfg[f.id] ?? f.default ?? false;
      input.onchange = () => { st.cfg[f.id] = input.checked; };
      wrap.className = "dlim-field dlim-check"; wrap.append(input, el("span", "", f.label));
    } else if (f.type === "file" || f.type === "directory") {
      wrap.append(el("span", "", f.label));
      input = el("input"); input.type = "file";
      if (f.type === "directory") { input.webkitdirectory = true; input.multiple = true; } else if (f.accept) input.accept = f.accept;
      input.onchange = () => { st.cfg[f.id] = f.type === "directory" ? [...input.files] : input.files[0] || null; st.scan = null; autoProcessors(src); render(); };
      wrap.append(input);
      const cur = st.cfg[f.id];
      if (cur) wrap.append(el("div", "dlim-note", f.type === "directory" ? `${cur.length} files selected` : cur.name));
    } else if (f.type === "combo") {
      wrap.append(el("span", "", f.label));
      const box = el("div", "dlim-combo"); wrap.append(box);
      fillCombo(box, f, src);
    } else {
      wrap.append(el("span", "", f.label + (f.required ? " *" : "")));
      input = el("input"); input.type = f.type === "password" ? "password" : "text"; input.value = st.cfg[f.id] ?? "";
      input.placeholder = f.placeholder || ""; input.spellcheck = false; input.autocapitalize = "off"; if (f.secret) input.autocomplete = "off";
      input.oninput = () => { st.cfg[f.id] = input.value; st.scan = null; };
      input.onchange = () => {   // a pasted link fills in the other fields; redraw only when something else changed, so tabbing keeps focus
        const parsed = f === src.fields[0] && src.parse && /[:/]/.test(input.value) ? src.parse(input.value) : null, before = [...st.procs].join();
        if (parsed && f === src.fields[0]) Object.assign(st.cfg, parsed);
        autoProcessors(src);
        const feeds = src.fields.some(x => x.type === "combo" && (x.dependsOn || []).includes(f.id));   // a list that depends on this field needs reloading
        if (parsed || feeds || [...st.procs].join() !== before) render();
      };
      wrap.append(input);
    }
    if (f.help) wrap.append(el("div", "dlim-note", f.help));
    return wrap;
  }

  function render() {
    const body = $("dlimBody"), keep = body.scrollTop;
    body.innerHTML = "";
    const sources = importer.sources(), procs = importer.processors(), busy = !!st.run;
    if (!sources.length) {
      const s = section(body, "No sources installed", "Each source is a separate DocLab extension. Install at least one of: doclab-source-github, doclab-source-gitlab, doclab-source-zip, doclab-source-folder.");
      return void (body.scrollTop = keep, s);
    }
    if (!importer.source(st.sourceId)) { st.sourceId = sources[0].id; st.cfg = {}; st.procAuto = true; }
    const src = importer.source(st.sourceId);
    autoProcessors(src);

    const presets = importer.presets();
    if (presets.length) {
      const q = section(body, "Quick start", "Ready-made imports: the source and the processing extension that fit are chosen for you.");
      const row = el("div", "dlim-row");
      for (const p of presets) { const ok = !!importer.source(p.source), b = el("button", "", p.label); b.title = ok ? p.note : `${p.note} (needs the “${p.source}” source extension)`; b.disabled = busy || !ok; b.onclick = () => { applyPreset(p); render(); }; row.append(b); }
      q.append(row);
    }

    const s1 = section(body, "1 · Source", src.description);
    const lab = el("label", "dlim-field"); lab.append(el("span", "", "Where from"));
    lab.append(select(sources.map(s => [s.id, s.label]), st.sourceId, v => { st.sourceId = v; st.cfg = {}; st.scan = null; st.result = null; st.procAuto = true; render(); }));
    s1.append(lab);
    for (const f of src.fields || []) s1.append(field(f, src));

    const sugg = importer.suggest(infoOf(src));
    const s2 = section(body, "2 · Processing", procs.length ? "Processing extensions convert the imported Markdown for DocLab. The ones that fit this source are ticked." : "No processing extensions installed: pages are imported as plain Markdown (links between imported pages are still fixed).");
    for (const p of procs) {
      const score = sugg.find(x => x.processor.id === p.id)?.score || 0;
      const wrap = el("div"), l = el("label", "dlim-field dlim-check"), c = el("input");
      c.type = "checkbox"; c.checked = st.procs.has(p.id);
      c.onchange = () => { c.checked ? st.procs.add(p.id) : st.procs.delete(p.id); st.options[p.id] ||= defaults(p); st.procAuto = false; st.scan = null; render(); };
      const t = el("span", "", p.label); if (score >= 0.3) t.append(el("span", "dlim-badge", "fits this source"));
      l.append(c, t); wrap.append(l);
      if (p.description) wrap.append(el("div", "dlim-note", p.description));
      if (st.procs.has(p.id)) for (const o of p.options || []) {
        const ol = el("label", "dlim-field dlim-check"), oc = el("input"); oc.type = "checkbox";
        const cur = (st.options[p.id] ||= defaults(p)); oc.checked = cur[o.id] ?? o.default ?? false; oc.onchange = () => { cur[o.id] = oc.checked; };
        ol.style.marginLeft = "22px"; ol.append(oc, el("span", "", o.label)); wrap.append(ol);
      }
      s2.append(wrap);
    }
    const defPrefix = procs.filter(p => st.procs.has(p.id)).find(p => p.defaultPrefix)?.defaultPrefix;
    const text = (label, key, ph, area) => { const l = el("label", "dlim-field"); l.append(el("span", "", label)); const i = el(area ? "textarea" : "input"); if (area) i.rows = 2; else i.type = "text"; i.value = st[key]; i.placeholder = ph; i.spellcheck = false; i.oninput = () => { st[key] = i.value; st.scan = null; }; l.append(i); return l; };
    const defGroup = procs.filter(p => st.procs.has(p.id)).find(p => p.defaultGroup)?.defaultGroup;
    s2.append(text("Put pages under", "prefix", defPrefix ? `${defPrefix} (default)` : "top level"),
      text("Group in the document tree", "group", defGroup ? `${defGroup} (default)` : "the source name (default)"),
      text("Only these files (optional)", "include", "e.g. docs/**, *.md", true), text("Skip these files (optional)", "exclude", "e.g. **/drafts/**, CHANGELOG.md", true));
    const pr = el("label", "dlim-field dlim-check"), pc = el("input"); pc.type = "checkbox"; pc.checked = st.prune; pc.onchange = () => { st.prune = pc.checked; };
    pr.append(pc, el("span", "", "Remove pages from an earlier run that are no longer in the source")); s2.append(pr);
    const ow = el("label", "dlim-field"); ow.append(el("span", "", "If a page of yours has the same name"), select([["ours", "Keep my page"], ["all", "Replace it"]], st.overwrite, v => { st.overwrite = v; })); s2.append(ow);

    const s3 = section(body, "3 · Import");
    const ar = el("div", "dlim-row"), scan = el("button", "", "Preview"), go = el("button", "", "Import");
    scan.disabled = go.disabled = busy; scan.onclick = () => run(true); go.onclick = () => run(false);
    ar.append(scan, go); s3.append(ar);
    if (st.scan) showScan(s3, st.scan);
    if (st.result) showResult(s3, st.result);
    renderSaved(body);
    renderInstalled(body, sources, procs);
    body.scrollTop = keep;
  }

  function showScan(parent, r) {
    const box = el("div", "dlim-result");
    box.append(el("b", "", `${r.total} page${r.total === 1 ? "" : "s"} would be imported from ${r.info.label}`));
    box.append(el("div", "dlim-note", `Skipped: ${r.skipped.type} other file types, ${r.skipped.filter} filtered out${r.skipped.large ? `, ${r.skipped.large} too large` : ""}.`));
    for (const w of r.warnings) box.append(el("div", "dlim-err", w));
    const t = el("div", "dlim-list");
    for (const p of r.plan.slice(0, 40)) t.append(el("div", "dlim-note", `${p.path}  →  ${p.name}`));
    if (r.plan.length > 40) t.append(el("div", "dlim-note", `…and ${r.plan.length - 40} more`));
    box.append(t); parent.append(box);
  }
  function showResult(parent, r) {
    const box = el("div", "dlim-result");
    box.append(el("b", "", `Done: ${r.added} added, ${r.updated} updated, ${r.unchanged} unchanged${r.removed ? `, ${r.removed} removed` : ""}${r.skipped ? `, ${r.skipped} skipped by extensions` : ""}`));
    if (r.conflicts.length) box.append(el("div", "dlim-err", `${r.conflicts.length} page${r.conflicts.length === 1 ? "" : "s"} of yours kept (same name): ${r.conflicts.slice(0, 5).join(", ")}${r.conflicts.length > 5 ? "…" : ""}`));
    for (const w of r.warnings.slice(0, 5)) box.append(el("div", "dlim-err", w));
    for (const e of r.errors.slice(0, 8)) box.append(el("div", "dlim-err", e));
    if (r.errors.length > 8) box.append(el("div", "dlim-note", `…and ${r.errors.length - 8} more errors`));
    parent.append(box);
  }
  function progress(show, text, frac) {
    $("dlimProg").hidden = !show;
    if (!show) return;
    $("dlimProgText").textContent = text || "";
    $("dlimProgBar").style.width = frac == null ? "100%" : Math.round(frac * 100) + "%";
    $("dlimProgBar").classList.toggle("indet", frac == null);
  }
  const keyOf = (src, cfg) => JSON.stringify([src.id, src.persist ? src.persist({ ...cfg }) : cfg, (() => { try { return src.describe(cfg, {}).label; } catch { return ""; } })()]);

  async function run(dry) {
    if (st.run) return;
    const src = importer.source(st.sourceId), ctl = (st.run = new AbortController());
    render(); progress(true, "Starting…", null);
    try {
      const key = keyOf(src, st.cfg), prev = st.saved.find(s => s.key === key), importId = prev?.id || Date.now().toString(36), processors = [...st.procs].filter(id => importer.processor(id));
      const res = await importer.run({ sourceId: st.sourceId, cfg: st.cfg, processors, options: st.options, prefix: st.prefix, group: st.group, include: st.include, exclude: st.exclude,
        prune: st.prune, overwrite: st.overwrite, importId, store, signal: ctl.signal, dryRun: dry, onProgress: p => progress(true, p.message, p.total ? p.done / p.total : null) });
      if (dry) { st.scan = res; st.result = null; }
      else {
        st.scan = null; st.result = res;
        const entry = { id: importId, key, label: res.info.label, source: st.sourceId, cfg: src.resyncable?.(st.cfg) ? (src.persist ? src.persist({ ...st.cfg }) : { ...st.cfg }) : null,
          processors, options: JSON.parse(JSON.stringify(st.options)), prefix: st.prefix, group: st.group, include: st.include, exclude: st.exclude, prune: st.prune, overwrite: st.overwrite,
          lastRun: Date.now(), pages: res.names.length };
        st.saved = [...st.saved.filter(s => s.id !== importId), entry].sort((a, b) => b.lastRun - a.lastRun);
        await host.meta.put("imports", st.saved);
        host.ui.banner({ level: "info", title: "Documentation imported", message: `${res.added} added, ${res.updated} updated, ${res.unchanged} unchanged.`, timeout: 6000 });
      }
    } catch (e) {
      if (e.name === "AbortError") host.ui.banner({ level: "info", title: "Import cancelled", message: "Pages saved before cancelling are kept.", timeout: 5000 });
      else host.ui.banner({ level: "error", title: dry ? "Couldn't read the source" : "Import failed", message: e.message });
    } finally { st.run = null; progress(false); render(); }
  }

  function loadEntry(e) {
    Object.assign(st, { sourceId: e.source, cfg: { ...e.cfg }, procs: new Set(e.processors || []), procAuto: false, options: JSON.parse(JSON.stringify(e.options || {})), prefix: e.prefix, group: e.group || "", include: e.include, exclude: e.exclude, prune: e.prune, overwrite: e.overwrite, scan: null, result: null });
  }
  function renderSaved(body) {
    const s = section(body, "Imported documentation", st.saved.length ? "Update re-reads the source and only changes pages that differ." : "Nothing imported yet.");
    for (const e of st.saved) {
      const count = owned(e.id).length;
      item(s, e.label, `${count} page${count === 1 ? "" : "s"} · ${importer.source(e.source)?.label || e.source}${(e.processors || []).length ? " + " + e.processors.map(id => importer.processor(id)?.label || id).join(", ") : ""} · last run ${when(e.lastRun)}`, [
        ...(e.cfg ? [["Update", async () => { loadEntry(e); await run(false); }], ["Edit", () => { loadEntry(e); render(); $("dlimBody").scrollTop = 0; }]] : []),
        ["Delete…", async () => {
          if (!(await host.ui.ask({ title: "Delete imported pages?", message: `${count} page${count === 1 ? "" : "s"} from “${e.label}” will be removed. Pages you wrote yourself are not touched.`, ok: "Delete", danger: true }))) return;
          await store.remove(owned(e.id).map(x => x.name));
          st.saved = st.saved.filter(x => x.id !== e.id); await host.meta.put("imports", st.saved);
          render();
        }, "dlim-danger"],
      ]);
    }
  }
  function renderInstalled(body, sources, procs) {
    const s = section(body, "Installed extensions", "Each source and each processor is its own DocLab extension. Install or remove them in the extension manager.");
    for (const p of sources) item(s, p.label, `source · ${p.id}${p.owner ? " · " + p.owner : ""}`);
    for (const p of procs) item(s, p.label, `processing · ${p.id}${p.owner ? " · " + p.owner : ""}`);
    const hooks = el("details"); hooks.append(el("summary", "dlim-note", "Hooks other extensions can use"));
    for (const [n, d] of Object.entries(importer.HOOK_POINTS)) hooks.append(el("div", "dlim-note", `${n} — ${d}`));
    s.append(hooks);
  }

  return { open, close, render, dispose() { offChange(); offEntry?.(); document.removeEventListener("keydown", onKey, true); panel.remove(); style.remove(); } };
}
