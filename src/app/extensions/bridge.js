// The API the extension host uses to reach the app.
import { openChats } from "../chat/history-panel.js";
import { addMsg, setBusy } from "../chat/render.js";
import { send } from "../chat/send.js";
import { chat, newChat } from "../chat/session.js";
import { $ } from "../core/dom.js";
import { DOMPurify, marked } from "../core/libs.js";
import { txs } from "../db/idb.js";
import { openEditor } from "../docs/editor/editor.js";
import { openKg } from "../docs/graph-view.js";
import { labelOf, lastSeg, metaOf } from "../docs/layout.js";
import { refresh } from "../docs/library.js";
import { deletePages, opNewGroup, opNewPage } from "../docs/operations.js";
import { saveDoc, saveDocs } from "../docs/save.js";
import { retrieve } from "../docs/search.js";
import { show } from "../docs/viewer.js";
import { createExtensionHost } from "./host.js";
import { openLocalModels } from "../llm/local-models.js";
import { loadModel, renderModels, switchModel } from "../llm/switcher.js";
import { call } from "../llm/worker-client.js";
import { createOrUpdateProject } from "../project/create.js";
import { openWeb } from "../search/panel.js";
import { webPrefs, webProviders } from "../search/web.js";
import { openExplorer } from "../settings/data-explorer.js";
import { exportLibraries } from "../settings/library-cache.js";
import { openSettings } from "../settings/storage-panel.js";
import { state } from "../state.js";
import { showBanner } from "../ui/banner.js";
import { ask } from "../ui/dialogs.js";
import { openDrawer } from "../ui/drawers.js";
import { setView } from "../ui/views.js";

function addExtModel(def) {
  if (!def?.id || !def?.label) throw new Error("models.add needs { label, id }");
  const m = { thinking: false, ...def, ext: true };
  const aid = state.models[state.active]?.id;
  state.models.push(m);
  state.active = Math.max(0, state.models.findIndex(x => x.id === aid));
  renderModels();
  return () => {
    const cur = state.models[state.active]?.id, i = state.models.indexOf(m);
    if (i >= 0) state.models.splice(i, 1);
    state.active = Math.max(0, state.models.findIndex(x => x.id === cur));
    renderModels();
  };
}
state.ext = { decorateMessage() {}, start: async () => {}, openPalette() {} };   // replaced by makeExt() after startup
export const makeExt = () => createExtensionHost({
  version: "1.0",
  DOMPurify,
  store: {
    all: () => txs("ext", "readonly", s => s.getAll()),
    put: r => txs("ext", "readwrite", s => { s.put(r); }),
    del: id => txs("ext", "readwrite", s => { s.delete(id); }),
  },
  showBanner, ask,
  coreCommands: () => [
    { title: "Open extension manager", run: () => $("extBtn").click() },
    { title: "Open documents", run: () => openDrawer("docs") },
    { title: "Open model settings", run: () => openDrawer("models") },
    { title: "Toggle debug panel", run: () => $("openDebug").click() },
    { title: "Storage", run: () => openSettings() },
    { title: "Local models & export", run: () => openLocalModels() },
    { title: "Libraries: export for project", run: () => exportLibraries() },
    { title: "Explore app data", run: () => openExplorer() },
    { title: "Knowledge graph", run: () => openKg() },
    { title: "New chat", run: () => newChat() },
    { title: "Create project from this chat", run: () => createOrUpdateProject(chat) },
    { title: "Open project", run: () => setView("project") },
    { title: "Chat history", run: () => openChats() },
    { title: "New page", run: () => opNewPage(null, "") },
    { title: "Edit current page", run: () => state.current && openEditor(state.current) },
    { title: "New group", run: opNewGroup },
    { title: "Web search", run: openWeb },
    { title: "New chat", run: () => newChat() },
  ],
  docs: {
    list: () => state.docs.map(d => ({ name: d.name, title: labelOf(d, lastSeg(d.name)), source: d.source || "user" })),
    get: n => { const d = state.byName.get(n); return d ? { name: d.name, title: d.title || labelOf(d, lastSeg(d.name)), text: d.text, meta: metaOf(d), source: d.source, url: d.url } : null; },
    current: () => state.current,
    search: (q, k = 4) => retrieve(q, k),
    open: n => show(n),
    save: async d => {
      if (!d || !d.name || typeof d.text !== "string") throw new Error("docs.save needs { name, text }");
      await saveDoc(d);
      await refresh();
    },
    remove: n => deletePages([n]),
    saveMany: async list => {
      if (!Array.isArray(list) || list.some(d => !d || !d.name || typeof d.text !== "string")) throw new Error("docs.saveMany needs a list of { name, text }");
      const n = await saveDocs(list);
      await refresh();
      return n;
    },
    removeMany: names => deletePages([...names]),
  },
  chat: {
    send: async t => { $("q").value = t; await send(); },
    addMessage: (role, content) => {
      const el = addMsg(role === "user" ? "user" : "bot");
      role === "user" ? (el.textContent = content) : (el.innerHTML = DOMPurify.sanitize(marked.parse(String(content))));
      return el;
    },
    history: () => state.history.map(m => ({ ...m })),
    clear: () => newChat(),
  },
  models: {
    list: () => state.models.map(m => ({ label: m.label, id: m.id, thinking: !!m.thinking, ext: !!m.ext })),
    active: () => ({ label: state.models[state.active]?.label, id: state.models[state.active]?.id, loaded: state.loadedId === state.models[state.active]?.id }),
    select: async id => {
      const i = state.models.findIndex(m => m.id === id);
      if (i < 0) throw new Error("Unknown model " + id);
      await switchModel(i);
    },
    add: addExtModel,
  },
  llm: {
    async generate(messages, o = {}) {
      if (state.generating || state.loading) throw new Error("The model is busy.");
      await loadModel();
      let out = "";
      setBusy(true);
      try { await call({ type: "generate", messages, maxTokens: o.maxTokens || 512 }, d => { out += d.text; o.onToken?.(d.text, out); }); }
      finally { setBusy(false); }
      return out.replace(/<think>[\s\S]*?(<\/think>|$)/, "").replace(/<\|im_end\|>|<\|endoftext\|>/g, "").trim();
    },
  },
  web: {
    registerProvider(def) {
      if (!def?.id || typeof def.search !== "function") throw new Error("registerProvider needs { id, search }");
      webProviders.set(def.id, def);
      return () => {
        webProviders.delete(def.id);
        if (webPrefs.provider === def.id) { webPrefs.provider = "wikipedia"; localStorage.webProvider = "wikipedia"; }
      };
    },
  },
});
