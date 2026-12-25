// The extension host: installs, activates and sandboxes (by permission) extensions and builds the ctx object they receive.
import { readZip } from "../core/zip.js";
import { hooks } from "../core/hooks.js";
import { API_VERSION, PERMISSIONS, FILES_CACHE, permForHook, mime, normalizePackage } from "./manifest.js";

/* ───────────── host ───────────── */
export function createExtensionHost(bridge) {
  const $ = id => document.getElementById(id);
  const store = bridge.store;
  const records = new Map();   // id -> record
  const active = new Map();    // id -> { rec, ctx, entry, disposers }
  const cmds = new Map();      // "ext:id" -> { title, run, ext }
  const msgActions = new Map();
  const sanitize = html => bridge.DOMPurify.sanitize(String(html));

  const baseUrl = rec => new URL(`ext/${rec.id}-r${rec.rev}/`, document.baseURI);
  const extUrl = (rec, path) => new URL(path, baseUrl(rec)).href;

  async function writeFiles(rec, files) {
    const c = await caches.open(FILES_CACHE);
    for (const [p, data] of files) await c.put(new Request(extUrl(rec, p)), new Response(data, { headers: { "Content-Type": mime(p) } }));
  }
  async function deleteFiles(rec) {
    const c = await caches.open(FILES_CACHE), prefix = baseUrl(rec).href;
    for (const r of await c.keys()) if (r.url.startsWith(prefix)) await c.delete(r);
  }

  /* ── per-extension context ── */
  function makeContext(st) {
    const rec = st.rec, rid = rec.id, man = rec.manifest, perms = new Set(man.permissions);
    const need = p => { if (!perms.has(p)) throw new Error(`Extension "${rid}" needs the "${p}" permission.`); };
    const track = fn => { st.disposers.push(fn); return fn; };
    const elId = id => `ext-${rid}-${id}`;
    const byId = id => document.getElementById(elId(id));
    const lskey = k => `ext:${rid}:${k}`;

    function setContent(el, c) {
      if (typeof c === "string") el.innerHTML = sanitize(c);
      else if (typeof c === "function") { el.replaceChildren(); c(el); }
      else if (c instanceof Node) el.replaceChildren(c);
    }
    function applySpec(e, s, undo) {
      const rec2 = fn => undo?.push(fn);
      if (s.text !== undefined) { const o = e.textContent; e.textContent = s.text; rec2(() => { e.textContent = o; }); }
      if (s.html !== undefined) { const o = e.innerHTML; e.innerHTML = sanitize(s.html); rec2(() => { e.innerHTML = o; }); }
      if (s.attrs) for (const [k, v] of Object.entries(s.attrs)) {
        if (/^on/i.test(k)) continue;
        const had = e.hasAttribute(k), o = e.getAttribute(k);
        v === null || v === false ? e.removeAttribute(k) : e.setAttribute(k, v === true ? "" : String(v));
        rec2(() => (had ? e.setAttribute(k, o) : e.removeAttribute(k)));
      }
      if (s.style) {
        const o = e.style.cssText;
        typeof s.style === "string" ? (e.style.cssText += ";" + s.style) : Object.assign(e.style, s.style);
        rec2(() => { e.style.cssText = o; });
      }
      if (s.addClass) { const l = [].concat(s.addClass).filter(c => !e.classList.contains(c)); e.classList.add(...l); rec2(() => e.classList.remove(...l)); }
      if (s.removeClass) { const l = [].concat(s.removeClass).filter(c => e.classList.contains(c)); e.classList.remove(...l); rec2(() => e.classList.add(...l)); }
      if (s.hidden !== undefined) { const o = e.hidden; e.hidden = !!s.hidden; rec2(() => { e.hidden = o; }); }
    }
    const kvRead = () => { try { return JSON.parse(localStorage.getItem(lskey("settings")) || "{}"); } catch { return {}; } };
    const defaults = Object.fromEntries((man.settings || []).map(s => [s.key, s.default]));
    const settingListeners = new Set();

    const ctx = {
      id: rid, manifest: man,
      app: { version: bridge.version, apiVersion: API_VERSION, online: () => navigator.onLine },
      log: { info: (...a) => console.info(`[ext:${rid}]`, ...a), warn: (...a) => console.warn(`[ext:${rid}]`, ...a), error: (...a) => console.error(`[ext:${rid}]`, ...a) },

      on(name, fn, o = {}) {
        const p = permForHook(name); if (p) need(p);
        return track(hooks.on(name, fn, rid, o.priority ?? 10));
      },
      emit(name, payload) {
        if (!name.startsWith(rid + ":") && !name.startsWith("ext:")) throw new Error(`Custom events must start with "${rid}:" or "ext:".`);
        return hooks.emit(name, payload);
      },

      ui: {
        slots: () => [...document.querySelectorAll("[data-slot]")].map(e => e.dataset.slot),
        add(slot, content, o = {}) {
          need("ui");
          const host = document.querySelector(`[data-slot="${slot}"]`);
          if (!host) throw new Error(`Unknown slot "${slot}". Available: ${[...document.querySelectorAll("[data-slot]")].map(e => e.dataset.slot).join(", ")}`);
          const id = o.id || Math.random().toString(36).slice(2, 8);
          byId(id)?.remove();
          const el = document.createElement(o.tag || "div");
          el.id = elId(id); el.dataset.ext = rid;
          setContent(el, content);
          o.position === "start" ? host.prepend(el) : host.append(el);
          track(() => el.remove());
          return el;
        },
        update(id, spec) {
          need("ui");
          const el = byId(id);
          if (!el) throw new Error(`No element "${id}" in extension ${rid}.`);
          if (typeof spec === "string" || typeof spec === "function" || spec instanceof Node) setContent(el, spec);
          else applySpec(el, spec, null);
          return el;
        },
        remove(id) { need("ui"); byId(id)?.remove(); },
        patch(selector, spec) {
          need("ui");
          const els = [...document.querySelectorAll(selector)];
          if (!els.length) throw new Error(`No element matches "${selector}".`);
          const undo = [];
          els.forEach(e => applySpec(e, spec, undo));
          const revert = () => { while (undo.length) { try { undo.pop()(); } catch {} } };
          track(revert);
          return revert;
        },
        hide(selector, hidden = true) { return ctx.ui.patch(selector, { hidden }); },
        query: sel => { need("ui"); return document.querySelector(sel); },
        queryAll: sel => { need("ui"); return [...document.querySelectorAll(sel)]; },
        listen(target, type, fn, opts) {
          need("ui");
          const t = typeof target === "string" ? document.querySelector(target) : target;
          if (!t) throw new Error("listen: target not found");
          t.addEventListener(type, fn, opts);
          return track(() => t.removeEventListener(type, fn, opts));
        },
        addStyle(css) {
          need("ui");
          const s = document.createElement("style"); s.dataset.ext = rid; s.textContent = css;
          document.head.append(s);
          return track(() => s.remove());
        },
        addMessageAction({ id, label, title, run }) {
          need("ui");
          const key = `${rid}:${id}`;
          msgActions.set(key, { label, title, run, ext: rid });
          return track(() => msgActions.delete(key));
        },
        banner: o => bridge.showBanner(o),
        modal: ({ title, message = "", content, ok = "Close" }) => { need("ui"); return bridge.ask({ title, message, ok, fields: [], setup: form => content && setContent(form, content) }); },
        prompt: o => { need("ui"); return bridge.ask(o); },
      },

      commands: {
        register({ id, title, run }) {
          need("commands");
          const key = `${rid}:${id}`;
          cmds.set(key, { title, run, ext: man.name });
          return track(() => cmds.delete(key));
        },
        list: () => [...cmds.values()].map(c => c.title),
      },

      docs: {
        list: () => { need("docs.read"); return bridge.docs.list(); },
        get: n => { need("docs.read"); return bridge.docs.get(n); },
        current: () => { need("docs.read"); return bridge.docs.current(); },
        search: (q, k) => { need("docs.read"); return bridge.docs.search(q, k); },
        open: n => { need("docs.read"); return bridge.docs.open(n); },
        save: d => { need("docs.write"); return bridge.docs.save({ source: "extension:" + rid, ...d }); },
        remove: n => { need("docs.write"); return bridge.docs.remove(n); },
        saveMany: list => { need("docs.write"); if (!Array.isArray(list)) throw new Error("docs.saveMany needs a list of { name, text }"); return bridge.docs.saveMany(list.map(d => ({ source: "extension:" + rid, ...d }))); },
        removeMany: names => { need("docs.write"); if (!Array.isArray(names)) throw new Error("docs.removeMany needs a list of names"); return bridge.docs.removeMany(names); },
      },
      chat: {
        send: t => { need("chat"); return bridge.chat.send(t); },
        addMessage: (role, content) => { need("chat"); return bridge.chat.addMessage(role, content); },
        history: () => { need("chat"); return bridge.chat.history(); },
        clear: () => { need("chat"); return bridge.chat.clear(); },
      },
      models: {
        list: () => { need("models"); return bridge.models.list(); },
        active: () => { need("models"); return bridge.models.active(); },
        select: id => { need("models"); return bridge.models.select(id); },
        add(def) { need("models"); return track(bridge.models.add(def)); },
      },
      llm: { generate: (messages, o) => { need("llm"); return bridge.llm.generate(messages, o); } },
      web: { registerProvider(def) { need("web"); return track(bridge.web.registerProvider(def)); } },
      net: {
        fetch(url, init) {
          need("network");
          const u = new URL(url, location.href);
          const ok = (man.hosts || []).some(h => (h.startsWith("*.") ? u.hostname.endsWith(h.slice(1)) : u.hostname === h));
          if (!ok) throw new Error(`Host ${u.hostname} is not listed in this extension's manifest "hosts".`);
          return fetch(u, init);
        },
      },

      storage: {
        get: (k, d) => { try { const v = localStorage.getItem(lskey("kv:" + k)); return v === null ? d : JSON.parse(v); } catch { return d; } },
        set: (k, v) => localStorage.setItem(lskey("kv:" + k), JSON.stringify(v)),
        remove: k => localStorage.removeItem(lskey("kv:" + k)),
        keys: () => Object.keys(localStorage).filter(k => k.startsWith(lskey("kv:"))).map(k => k.slice(lskey("kv:").length)),
      },
      settings: {
        get: k => ({ ...defaults, ...kvRead() })[k],
        all: () => ({ ...defaults, ...kvRead() }),
        set(k, v) { const cur = kvRead(); cur[k] = v; localStorage.setItem(lskey("settings"), JSON.stringify(cur)); settingListeners.forEach(f => f(k, v)); },
        onChange(fn) { settingListeners.add(fn); return track(() => settingListeners.delete(fn)); },
      },
      assets: {
        url: p => extUrl(rec, p),
        text: async p => (await fetch(extUrl(rec, p))).text(),
        json: async p => (await fetch(extUrl(rec, p))).json(),
        blob: async p => (await fetch(extUrl(rec, p))).blob(),
      },
      setTimeout: (fn, ms) => { const t = setTimeout(fn, ms); track(() => clearTimeout(t)); return t; },
      setInterval: (fn, ms) => { const t = setInterval(fn, ms); track(() => clearInterval(t)); return t; },
    };
    return ctx;
  }

  /* ── lifecycle ── */
  async function activate(rec, flags = {}) {
    if (active.has(rec.id)) return;
    const st = { rec, disposers: [], entry: {}, ctx: null };
    st.ctx = makeContext(st);
    active.set(rec.id, st);
    rec.error = null;
    try {
      for (const css of rec.manifest.styles) {
        const link = document.createElement("link");
        link.rel = "stylesheet"; link.href = extUrl(rec, css); link.dataset.ext = rec.id;
        document.head.append(link);
        st.disposers.push(() => link.remove());
      }
      if (rec.manifest.main) {
        const mod = await import(/* @vite-ignore */ extUrl(rec, rec.manifest.main));
        st.entry = { ...mod, ...(mod.default && typeof mod.default === "object" ? mod.default : {}) };
        if (flags.installed) await st.entry.install?.(st.ctx);
        if (flags.updatedFrom) await st.entry.update?.(st.ctx, flags.updatedFrom);
        await st.entry.activate?.(st.ctx);
      }
      console.info(`[ext] activated ${rec.id}@${rec.manifest.version}`);
      hooks.emit("ext:activated", { id: rec.id });
    } catch (e) {
      rec.error = e?.message || String(e);
      console.error(`[ext] ${rec.id} failed to activate:`, e);
      await deactivate(rec.id, { silent: true });
      rec.error = e?.message || String(e);
    }
    renderManager();
  }

  async function deactivate(id, { silent } = {}) {
    const st = active.get(id);
    if (!st) return;
    try { if (!silent) await st.entry.deactivate?.(st.ctx); } catch (e) { console.error(`[ext] ${id} deactivate failed:`, e); }
    hooks.off(id);
    for (const d of st.disposers.splice(0).reverse()) { try { d(); } catch {} }
    active.delete(id);
    hooks.emit("ext:deactivated", { id });
  }

  async function install(manifest, files, prev) {
    const rec = {
      id: manifest.id, manifest, enabled: prev ? prev.enabled : true, rev: (prev?.rev || 0) + 1,
      installedAt: prev?.installedAt || Date.now(), updatedAt: Date.now(), error: null,
      size: [...files.values()].reduce((a, b) => a + b.length, 0), count: files.size,
    };
    if (prev) await deactivate(prev.id);
    await writeFiles(rec, files);
    await store.put(rec);
    records.set(rec.id, rec);
    if (prev) await deleteFiles(prev);
    if (rec.enabled) await activate(rec, { installed: !prev, updatedFrom: prev?.manifest.version });
    renderManager();
    return rec;
  }

  async function uninstall(id) {
    const rec = records.get(id);
    if (!rec) return;
    const st = active.get(id);
    try { await st?.entry.uninstall?.(st.ctx); } catch (e) { console.error(`[ext] ${id} uninstall hook failed:`, e); }
    await deactivate(id);
    await deleteFiles(rec);
    await store.del(id);
    Object.keys(localStorage).filter(k => k.startsWith(`ext:${id}:`)).forEach(k => localStorage.removeItem(k));
    records.delete(id);
    renderManager();
  }

  async function setEnabled(id, on) {
    const rec = records.get(id);
    rec.enabled = on;
    await store.put(rec);
    on ? await activate(rec) : await deactivate(id);
    renderManager();
  }

  async function installFromFile(file) {
    if (!navigator.serviceWorker?.controller)
      throw new Error("Reload the page once so the service worker can serve extension files, then try again.");
    const { manifest, files } = normalizePackage(await readZip(await file.arrayBuffer()));
    const prev = records.get(manifest.id);
    const lines = [`${manifest.name} v${manifest.version}${manifest.author ? " by " + manifest.author : ""}`, manifest.description, ""];
    lines.push(manifest.permissions.length ? "Permissions requested:" : "No special permissions requested.");
    manifest.permissions.forEach(p => lines.push(`  • ${PERMISSIONS[p]}`));
    if (manifest.hosts.length) lines.push(`Network hosts: ${manifest.hosts.join(", ")}`);
    if (prev) {
      lines.push("", `Replaces version ${prev.manifest.version}.`);
      const added = manifest.permissions.filter(p => !prev.manifest.permissions.includes(p));
      if (added.length) lines.push(`New permissions: ${added.join(", ")}`);
    }
    lines.push("", "Extensions run with full access to this app and its data. Install only if you trust the source.");
    const ok = await bridge.ask({ title: prev ? "Update extension?" : "Install extension?", message: lines.join("\n"), ok: prev ? "Update" : "Install", danger: !!manifest.permissions.length });
    if (!ok) return null;
    return install(manifest, files, prev);
  }

  /* ── message actions ── */
  function decorateMessage(el, info) {
    if (!msgActions.size) return;
    const bar = document.createElement("div");
    bar.className = "msg-actions";
    bar.slot = "actions";                         // <dl-message> shows what is in its "actions" slot under the answer
    for (const a of msgActions.values()) {
      const b = document.createElement("dl-button");
      b.textContent = a.label; if (a.title) b.title = a.title;
      b.onclick = async () => { try { await a.run({ ...info, el }); } catch (e) { bridge.showBanner({ level: "error", title: `${a.ext}: action failed`, message: e.message }); } };
      bar.append(b);
    }
    el.append(bar);
  }

  /* ── command palette ── */
  async function runCmd(c) {
    try { await c.run(); } catch (e) { bridge.showBanner({ level: "error", title: "Command failed", message: e.message, timeout: 6000 }); }
  }
  // The palette is a <dl-panel> holding a filterable <dl-listbox>: typing filters, Arrow keys move, Enter or a click runs the command.
  let paletteCmds = [], paletteWired = false;
  function openPalette() {
    const panel = $("cmdDlg"), list = $("cmdList");
    if (!paletteWired) {
      paletteWired = true;
      list.addEventListener("dl-select", e => { const c = paletteCmds[Number(e.detail.value)]; panel.close(); if (c) runCmd(c); });
    }
    paletteCmds = [...bridge.coreCommands(), ...cmds.values()];
    list.clear();                                    // first, so the highlight starts at the top again
    list.items = paletteCmds.map((c, i) => ({ value: String(i), label: c.title, hint: c.ext || "" }));
    panel.show();
    list.focus();
  }
  addEventListener("keydown", e => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") { e.preventDefault(); openPalette(); } });

  /* ── manager UI ── */
  function renderManager() {
    const box = $("extList");
    if (!box) return;
    box.innerHTML = "";
    if (!records.size) {
      const n = document.createElement("div");
      n.className = "src"; n.style.padding = "12px 0"; n.textContent = "No extensions installed.";
      box.append(n); return;
    }
    for (const r of [...records.values()].sort((a, b) => a.manifest.name.localeCompare(b.manifest.name))) {
      const m = r.manifest, card = document.createElement("div");
      card.className = "xcard";
      const status = r.error ? "error" : active.has(r.id) ? "active" : r.enabled ? "starting" : "disabled";
      card.innerHTML = `<div class="xhead"><b></b><span class="tag"></span></div><div class="src xmeta"></div><div class="xdesc"></div><div class="xperms"></div><div class="xerr"></div><div class="row xbtns"></div>`;
      card.querySelector("b").textContent = m.name;
      const tag = card.querySelector(".tag"); tag.textContent = status; tag.classList.add(status === "active" ? "ok" : status === "error" ? "bad" : "x");
      card.querySelector(".xmeta").textContent = `v${m.version}${m.author ? " · " + m.author : ""} · ${(r.size / 1024).toFixed(0)} KB · ${m.id}`;
      card.querySelector(".xdesc").textContent = m.description;
      m.permissions.forEach(p => { const t = document.createElement("span"); t.className = "tag"; t.textContent = p; t.title = PERMISSIONS[p]; card.querySelector(".xperms").append(t, " "); });
      if (r.error) card.querySelector(".xerr").textContent = "Error: " + r.error;
      const btns = card.querySelector(".xbtns");
      const mk = (label, fn, cls) => { const b = document.createElement("button"); b.textContent = label; if (cls) b.className = cls; b.onclick = fn; btns.append(b); };
      mk(r.enabled ? "Disable" : "Enable", () => setEnabled(r.id, !r.enabled));
      if (m.settings.length) mk("Settings", () => openSettings(r));
      mk("Remove", async () => {
        const v = await bridge.ask({ title: `Remove ${m.name}?`, message: "Its files and settings are deleted.", ok: "Remove", danger: true });
        if (v) uninstall(r.id);
      }, "danger");
      box.append(card);
    }
  }

  async function openSettings(rec) {
    const m = rec.manifest, cur = { ...Object.fromEntries(m.settings.map(s => [s.key, s.default])), ...JSON.parse(localStorage.getItem(`ext:${rec.id}:settings`) || "{}") };
    const v = await bridge.ask({
      title: `${m.name} settings`, ok: "Save",
      fields: m.settings.map(s => ({
        id: s.key, label: s.label, value: cur[s.key],
        type: s.type === "boolean" ? "check" : s.type === "select" ? "select" : "text",
        options: s.type === "select" ? s.options.map(o => (Array.isArray(o) ? o : [o, o])) : undefined,
      })),
    });
    if (!v) return;
    const next = {};
    for (const s of m.settings) next[s.key] = s.type === "number" ? Number(v[s.key]) : v[s.key];
    localStorage.setItem(`ext:${rec.id}:settings`, JSON.stringify(next));
    active.get(rec.id)?.ctx && Object.entries(next).forEach(([k, val]) => { if (cur[k] !== val) hooks.emit(`${rec.id}:setting`, { key: k, value: val }); });
  }

  const wire = () => {
    $("extBtn")?.addEventListener("click", () => { renderManager(); $("extDlg").showModal(); });
    $("extClose")?.addEventListener("click", () => $("extDlg").close());
    $("extCmds")?.addEventListener("click", () => { $("extDlg").close(); openPalette(); });
    $("extInstall")?.addEventListener("click", () => $("extFile").click());
    $("extFile")?.addEventListener("change", async e => {
      const f = e.target.files[0]; e.target.value = "";
      if (!f) return;
      try {
        const rec = await installFromFile(f);
        if (rec) bridge.showBanner({ level: rec.error ? "warn" : "info", title: `${rec.manifest.name} ${rec.error ? "installed with errors" : "installed"}`, message: rec.error || `Version ${rec.manifest.version} is active.`, timeout: 6000 });
      } catch (err) { bridge.showBanner({ level: "error", title: "Couldn't install extension", message: err.message }); }
    });
  };
  wire();

  return {
    async start({ safe = false } = {}) {
      for (const r of await store.all()) records.set(r.id, r);
      renderManager();
      if (safe) { bridge.showBanner({ level: "warn", title: "Safe mode", message: "Extensions are disabled for this session. Remove ?safe from the URL to re-enable them." }); return; }
      for (const r of [...records.values()].filter(x => x.enabled))
        await Promise.race([activate(r), new Promise(res => setTimeout(() => { r.error ||= "Activation timed out"; res(); }, 8000))]);
    },
    decorateMessage, openPalette,
    _ctxFor: rec => { const st = { rec, disposers: [], entry: {}, ctx: null }; st.ctx = makeContext(st); return st; },
    list: () => [...records.values()],
    installFromFile, uninstall, setEnabled,
  };
}
