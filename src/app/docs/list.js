// Renders the document list.
import { $ } from "../core/dom.js";
import { labelOf } from "./layout.js";
import { ROW_CAP, isOpenKey, isSearching, keyOf, natural, openKeys, saveOpen, searchOverride, toggleKey } from "./openstate.js";
import { doMove, menuFor } from "./operations.js";
import { buildTree, graphOnly, matchSet } from "./tree.js";
import { show } from "./viewer.js";
import { state } from "../state.js";
import { showMenu } from "../ui/dialogs.js";

export function renderList() {
  const box = $("list");
  $("docCount").textContent = state.docs.length ? `${state.docs.length} pages` : "";
  const hits = matchSet($("search").value);
  const list = hits ? state.docs.filter(d => hits.has(d.name)) : state.docs;
  const roots = buildTree(list, !hits);
  box.innerHTML = "";
  let rows = 0, capped = false;

  const top = [...roots.values()]
    .filter(r => hits ? r.count > 0 : (r.gid || r.count || r.children.size))
    .sort((a, b) => (a.gid ? 0 : 1) - (b.gid ? 0 : 1) || natural(a.name, b.name));

  if (hits) {
    const info = document.createElement("div");
    info.className = "src"; info.style.padding = "2px 4px 6px";
    info.textContent = `${hits.size} matching page${hits.size === 1 ? "" : "s"}. Branches keep the open or closed state they had before the search; clearing it restores your tree.`;
    box.append(info);
  }
  if (!top.length) {
    const e = document.createElement("div");
    e.className = "src"; e.style.padding = "12px 4px";
    e.textContent = hits ? "No pages match your search." : "No documentation yet. Import files, use the documentation importer or save web results.";
    box.append(e);
    return;
  }

  const add = (n, depth, kind) => {
    if (rows >= ROW_CAP) { capped = true; return; }
    rows++;
    const gid = n.gid, key = keyOf(gid, n.path, kind === "group");
    const hasKids = n.children.size > 0;
    const open = isOpenKey(key, !!hits);
    const el = document.createElement("div");
    el.className = "tn " + kind + (n.doc && state.current === n.doc.name ? " on" : "");
    el.style.setProperty("--d", depth);
    el.dataset.key = key;

    const chev = document.createElement("button");
    chev.className = "chev"; chev.tabIndex = -1;
    chev.textContent = hasKids || kind === "group" ? (open ? "▾" : "▸") : "";
    const ico = document.createElement("span");
    ico.className = "ico"; ico.textContent = kind === "group" ? "🗂" : kind === "folder" ? "📁" : "📄";
    const lbl = document.createElement("span");
    lbl.className = "lbl";
    lbl.textContent = kind === "group" ? n.name : kind === "page" ? (graphOnly.has(n.doc.name) ? "✦ " : "") + labelOf(n.doc, n.seg) : n.seg;
    lbl.title = kind === "page" ? n.doc.name : lbl.textContent;
    const cnt = document.createElement("span");
    cnt.className = "cnt"; cnt.textContent = hasKids || kind === "group" ? n.count : "";
    const more = document.createElement("button");
    more.className = "more"; more.textContent = "⋯"; more.setAttribute("aria-label", "Actions");
    el.append(chev, ico, lbl, cnt, more);

    const toggle = () => { toggleKey(key); renderList(); };
    chev.onclick = e => { e.stopPropagation(); toggle(); };
    el.onclick = () => (kind === "page" ? show(n.doc.name) : toggle());
    more.onclick = e => {
      e.stopPropagation();
      const r = more.getBoundingClientRect();
      showMenu(menuFor(n, kind), r.left - 160, r.bottom + 4);
    };
    el.oncontextmenu = e => { e.preventDefault(); showMenu(menuFor(n, kind), e.clientX, e.clientY); };

    if (kind !== "group") {
      el.draggable = true;
      el.ondragstart = e => { state.dragN = { gid, path: n.path }; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", n.path); };
      el.ondragend = () => { state.dragN = null; };
    }
    if (kind === "group" || kind === "folder" || hasKids) {
      el.ondragover = e => { if (!state.dragN) return; e.preventDefault(); el.classList.add("dropok"); };
      el.ondragleave = () => el.classList.remove("dropok");
      el.ondrop = e => {
        el.classList.remove("dropok");
        if (!state.dragN) return;
        e.preventDefault(); e.stopPropagation();
        doMove(state.dragN, gid, kind === "group" ? "" : n.path);
        state.dragN = null;
      };
    }
    box.append(el);

    if (hasKids && open) {
      for (const c of [...n.children.values()].sort((a, b) => natural(
        a.doc ? labelOf(a.doc, a.seg) : a.seg, b.doc ? labelOf(b.doc, b.seg) : b.seg)))
        add(c, depth + 1, c.doc ? "page" : "folder");
    }
  };
  top.forEach(r => add(r, 0, "group"));

  if (capped) {
    const e = document.createElement("div");
    e.className = "src"; e.style.padding = "8px 4px";
    e.textContent = `Showing the first ${ROW_CAP} rows. Collapse groups or refine your search.`;
    box.append(e);
  }
  if (state.revealFlag) { box.querySelector(".tn.on")?.scrollIntoView({ block: "nearest" }); state.revealFlag = false; }
}
state.searchT = undefined;
export function setAll(open) {
  if (isSearching()) { searchOverride.clear(); state.searchBulk = open ? "open" : "closed"; return renderList(); }
  if (!open) openKeys.clear();
  else {
    buildTree(state.docs, true).forEach(r => {
      openKeys.add(keyOf(r.gid, "", true));
      const w = x => { for (const c of x.children.values()) if (c.children.size && openKeys.size < 3000) { openKeys.add(keyOf(c.gid, c.path, false)); w(c); } };
      w(r);
    });
  }
  saveOpen(); renderList();
}
