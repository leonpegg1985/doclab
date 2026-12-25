// Renders the document list.
import { $ } from "../core/dom.js";
import { labelOf, parentOf } from "./layout.js";
import { ROW_CAP, isOpenKey, isSearching, keyOf, natural, openKeys, saveOpen, searchOverride, toggleKey } from "./openstate.js";
import { doMove, menuFor } from "./operations.js";
import { buildTree, graphOnly, matchSet } from "./tree.js";
import { show } from "./viewer.js";
import { state } from "../state.js";
import { showMenu } from "../ui/dialogs.js";

const nodes = new Map();         // tree item value (the open-state key) -> { n, kind } for the rows now on screen

/**
 * Draws the document tree in `#list` from the pages, the layout and the search box. With a search it shows only matching pages (and says how many); without one it shows every group,
 * its folders and pages. Rows use `<dl-tree-item>`s, built detached so opening branches sends no events; at most `ROW_CAP` rows are drawn. The keyboard focus stays on the same item
 * across redraws, and dragging an item sends it through `doMove`. Call it after anything that changes pages, layout, open state or search.
 */
export function renderList() {
  const tree = $("list"), info = $("listInfo"), note = $("listNote");
  $("docCount").textContent = state.docs.length ? `${state.docs.length} pages` : "";
  const hits = matchSet($("search").value);
  const list = hits ? state.docs.filter(d => hits.has(d.name)) : state.docs;
  const roots = buildTree(list, !hits);
  const focused = document.activeElement?.closest?.("dl-tree-item");
  const focusKey = focused && tree.contains(focused) ? focused.value : null;
  const frag = document.createDocumentFragment();     // built detached, so creating open branches sends no events
  nodes.clear();
  info.textContent = ""; note.textContent = "";
  let rows = 0, capped = false;

  const top = [...roots.values()]
    .filter(r => hits ? r.count > 0 : (r.gid || r.count || r.children.size))
    .sort((a, b) => (a.gid ? 0 : 1) - (b.gid ? 0 : 1) || natural(a.name, b.name));

  if (hits) info.textContent = `${hits.size} matching page${hits.size === 1 ? "" : "s"}. Branches keep the open or closed state they had before the search; clearing it restores your tree.`;
  if (!top.length) {
    note.textContent = hits ? "No pages match your search." : "No documentation yet. Import files, use the documentation importer or save web results.";
    tree.replaceChildren();
    return;
  }

  const add = (n, kind, parent) => {
    if (rows >= ROW_CAP) { capped = true; return; }
    rows++;
    const gid = n.gid, key = keyOf(gid, n.path, kind === "group");
    const hasKids = n.children.size > 0;
    const open = isOpenKey(key, !!hits);
    const text = kind === "group" ? n.name : kind === "page" ? (graphOnly.has(n.doc.name) ? "✦ " : "") + labelOf(n.doc, n.seg) : n.seg;
    const el = document.createElement("dl-tree-item");
    el.setAttribute("value", key);
    el.setAttribute("label", text);
    el.dataset.kind = kind;
    el.toggleAttribute("expanded", open);
    el.toggleAttribute("selected", !!n.doc && state.current === n.doc.name);
    el.toggleAttribute("lazy", hasKids || kind === "group");      // the expander shows even when the children are not drawn (closed)
    if (kind !== "page") el.setAttribute("toggle-only", "");     // a click on a group or folder opens or closes it
    if (kind === "group") el.setAttribute("no-drag", "");
    nodes.set(key, { n, kind });

    const ico = document.createElement("span");
    ico.slot = "icon"; ico.textContent = kind === "group" ? "🗂" : kind === "folder" ? "📁" : "📄";
    const lbl = document.createElement("span");
    lbl.slot = "label"; lbl.textContent = text; lbl.title = kind === "page" ? n.doc.name : text;
    const cnt = document.createElement("span");
    cnt.slot = "count"; cnt.textContent = hasKids || kind === "group" ? n.count : "";
    const more = document.createElement("button");
    more.slot = "actions"; more.className = "more"; more.textContent = "⋯"; more.setAttribute("aria-label", "Actions");
    more.onclick = e => {
      e.stopPropagation();
      const r = more.getBoundingClientRect();
      showMenu(menuFor(n, kind), r.left - 160, r.bottom + 4);
    };
    el.append(ico, lbl, cnt, more);
    parent.append(el);

    if (hasKids && open) {
      for (const c of [...n.children.values()].sort((a, b) => natural(
        a.doc ? labelOf(a.doc, a.seg) : a.seg, b.doc ? labelOf(b.doc, b.seg) : b.seg)))
        add(c, c.doc ? "page" : "folder", el);
    }
  };
  top.forEach(r => add(r, "group", frag));
  tree.replaceChildren(frag);

  if (capped) note.textContent = `Showing the first ${ROW_CAP} rows. Collapse groups or refine your search.`;
  if (focusKey) tree.querySelector(`dl-tree-item[value="${CSS.escape(focusKey)}"]`)?.focus({ preventScroll: true });
  if (state.revealFlag) { tree.querySelector("dl-tree-item[selected]")?.scrollIntoView({ block: "nearest" }); state.revealFlag = false; }
}

const itemOf = e => e.composedPath().find(n => n.localName === "dl-tree-item");
const fromChevron = e => e.composedPath().some(n => n instanceof Element && n.classList.contains("chev"));
{
  const tree = $("list");
  // The tree opens and closes branches itself; the app keeps the open state and redraws, because closed branches have no children in the page.
  tree.addEventListener("dl-toggle", e => {
    const el = e.target, x = el instanceof Element && nodes.get(el.getAttribute("value"));
    if (!x || el.expanded === isOpenKey(el.getAttribute("value"))) return;
    toggleKey(el.getAttribute("value"));
    queueMicrotask(renderList);
  });
  // A page opens on every click (also when it is already the current one) and on Enter or Space.
  tree.addEventListener("click", e => {
    const el = itemOf(e), x = el && nodes.get(el.getAttribute("value"));
    if (x?.kind === "page" && !el.disabled && !fromChevron(e)) show(x.n.doc.name);
  });
  tree.addEventListener("keydown", e => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const x = e.target.localName === "dl-tree-item" && nodes.get(e.target.getAttribute("value"));
    if (x?.kind === "page") show(x.n.doc.name);
  });
  tree.addEventListener("contextmenu", e => {
    const el = itemOf(e), x = el && nodes.get(el.getAttribute("value"));
    if (!x) return;
    e.preventDefault();
    showMenu(menuFor(x.n, x.kind), e.clientX, e.clientY);
  });
  // Dragging (or Alt+arrow keys) asks to move an item; the layout data decides, then the list is redrawn from it.
  tree.addEventListener("dl-move", e => {
    e.preventDefault();
    const { item, target, position } = e.detail;
    const src = nodes.get(item.getAttribute("value")), dst = nodes.get(target.getAttribute("value"));
    if (!src || !dst || src.kind === "group") return;
    let toParent;
    if (dst.kind === "group") { if (position !== "inside") return; toParent = ""; }
    else if (position === "inside" && (dst.kind === "folder" || dst.n.children.size)) toParent = dst.n.path;
    else toParent = parentOf(dst.n.path);                    // beside the target: into the same folder
    doMove({ gid: src.n.gid, path: src.n.path }, dst.n.gid, toParent);
  });
}
state.searchT = undefined;
/**
 * "Expand all" / "Collapse all". During a search it only changes the temporary state (so clearing the search restores the tree); otherwise it changes and remembers
 * the open state of every group and folder (up to 3000 open nodes).
 * @param {boolean} open `true` to expand, `false` to collapse.
 */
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
