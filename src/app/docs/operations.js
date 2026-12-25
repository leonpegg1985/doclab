// Page, folder and group operations (new, rename, move, delete).
import { $ } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { slugify, today } from "../core/util.js";
import { delDocs } from "../db/idb.js";
import { folder } from "./folder-storage.js";
import { openEditor } from "./editor/editor.js";
import { gOf, groupIds, joinP, labelOf, lastSeg, norm, parentOf, saveLayout, setPlace, uid, vpOf } from "./layout.js";
import { refresh } from "./library.js";
import { renderList } from "./list.js";
import { composeDoc } from "./meta.js";
import { keyOf, openKeys, saveOpen } from "./openstate.js";
import { buildTree, dissolveFolder, docsUnder, folderGid, rebase, under } from "./tree.js";
import { show } from "./viewer.js";
import { state } from "../state.js";
import { ask, warn } from "../ui/dialogs.js";
import { applyView } from "../ui/views.js";

const changed = () => { saveLayout(); renderList(); };
/** "New group": asks for a name (refusing one that exists, ignoring case) and adds the group, opened, to the tree. */
export async function opNewGroup() {
  const v = await ask({ title: "New group", fields: [{ id: "name", label: "Group name" }], ok: "Create" });
  const name = v?.name.trim();
  if (!name) return;
  if (state.layout.groups.some(g => g.name.toLowerCase() === name.toLowerCase())) return warn("Group exists", `A group named “${name}” already exists.`);
  const id = uid();
  state.layout.groups.push({ id, name });
  openKeys.add(keyOf(id, "", true)); saveOpen();
  changed();
}
async function opRenameGroup(gid) {
  const g = state.layout.groups.find(x => x.id === gid);
  const v = await ask({ title: "Rename group", fields: [{ id: "name", label: "Group name", value: g.name }] });
  const name = v?.name.trim();
  if (!name) return;
  g.name = name; changed();
}
async function opDeleteGroup(gid) {
  const g = state.layout.groups.find(x => x.id === gid);
  const members = state.docs.filter(d => gOf(d, groupIds()) === gid);
  const v = await ask({
    title: `Delete group “${g.name}”?`,
    message: members.length ? `It contains ${members.length} page(s). By default they move to Ungrouped.` : "The group is empty.",
    fields: members.length ? [{ id: "pages", type: "check", label: `Also permanently delete its ${members.length} pages${folder.status === "connected" ? " (and their files in the folder)" : ""}`, value: false }] : [],
    ok: "Delete", danger: true,
  });
  if (!v) return;
  if (v.pages) {
    state.layout.folders = state.layout.folders.filter(f => f.g !== gid);
    state.layout.groups = state.layout.groups.filter(x => x.id !== gid);
    return deletePages(members.map(d => d.name));
  }
  for (const d of members) setPlace(d, null, vpOf(d));
  state.layout.folders = state.layout.folders.map(f => (f.g === gid ? { g: null, path: f.path } : f));
  state.layout.groups = state.layout.groups.filter(x => x.id !== gid);
  changed();
}
/**
 * "New folder": asks for a name and adds an (empty) folder inside a group or another folder.
 * @param {string | null} gid The group, or `null` for Ungrouped.
 * @param {string} parent The folder it goes in (`""` for the top of the group).
 */
export async function opNewFolder(gid, parent) {
  const v = await ask({ title: parent ? `New folder in “${lastSeg(parent)}”` : "New folder", fields: [{ id: "name", label: "Folder name" }], ok: "Create" });
  const name = norm(v?.name || "");
  if (!name) return;
  state.layout.folders.push({ g: gid, path: joinP(parent, name) });
  openKeys.add(keyOf(gid, parent, !parent)); saveOpen();
  changed();
}
async function opRenameFolder(n) {
  const v = await ask({ title: "Rename folder", fields: [{ id: "name", label: "Folder name", value: n.seg }] });
  const name = norm(v?.name || "").replace(/\//g, "-");
  if (!name || name === n.seg) return;
  rebase(n.gid, n.path, n.gid, joinP(parentOf(n.path), name));
  changed();
}
async function opRenamePage(d, seg) {
  const v = await ask({ title: "Rename page", message: "Changes the title shown in the index.", fields: [{ id: "t", label: "Title", value: labelOf(d, seg) }] });
  const t = v?.t.trim();
  if (!t) return;
  (state.layout.assign[d.name] ||= {}).title = t; changed();
}
async function opMove(n) {
  const roots = buildTree(state.docs, true);
  const folderPaths = g => {
    const out = [], r = roots.get(g || null);
    const walkF = x => {
      for (const c of x.children.values()) {
        if (g === n.gid && under(c.path, n.path)) continue;
        if (c.children.size && out.length < 2000) { out.push(c.path); walkF(c); }
      }
    };
    if (r) walkF(r);
    return out;
  };
  const v = await ask({
    title: `Move “${n.doc ? labelOf(n.doc, n.seg) : n.seg}”`,
    message: n.children.size ? "Its subpages move with it." : "",
    fields: [
      { id: "group", type: "select", label: "Group", value: n.gid || "", options: [["", "Ungrouped"], ...state.layout.groups.map(g => [g.id, g.name])] },
      { id: "folder", label: "Folder path (optional, e.g. Guides/Intro)", list: true, placeholder: "top level" },
    ],
    ok: "Move",
    setup: form => {
      const sel = form.elements.group;
      const upd = () => {
        $("ctxList").innerHTML = "";
        folderPaths(sel.value || null).forEach(p => { const o = document.createElement("option"); o.value = p; $("ctxList").append(o); });
      };
      sel.onchange = upd; upd();
    },
  });
  if (!v) return;
  doMove({ gid: n.gid, path: n.path }, v.group || null, norm(v.folder));
}
/**
 * Moves a folder or page node to another group and/or folder, refusing to move a folder into itself. Pages inside move with it.
 * @param {{ gid: string | null, path: string }} src What to move.
 * @param {string | null} toGid The group it goes to.
 * @param {string} toParent The folder it goes in (`""` for the top of the group).
 */
export function doMove(src, toGid, toParent) {
  const nb = joinP(toParent, lastSeg(src.path));
  if (toGid === src.gid && under(toParent, src.path)) return warn("Can't move there", "A folder can't be moved into itself.");
  if (toGid === src.gid && nb === src.path) return;
  rebase(src.gid, src.path, toGid, nb);
  openKeys.add(keyOf(toGid, toParent, !toParent)); saveOpen();
  changed();
}
/**
 * Deletes pages for good (from the database and, when a folder is connected, from the folder), forgets their place in the tree, announces `doc:deleted`,
 * closes the page if it was open and reloads the library. Callers ask the user first.
 * @param {string[]} names The pages' names.
 * @returns {Promise<void>}
 */
export async function deletePages(names) {
  await delDocs(names);
  names.forEach(n => delete state.layout.assign[n]);
  saveLayout();
  hooks.emit("doc:deleted", { names });
  if (names.includes(state.current)) { state.current = null; applyView(); }
  await refresh();
}
async function opDeleteSubtree(n, label) {
  const names = docsUnder(n.gid, n.path).map(d => d.name);
  const v = await ask({ title: `Delete ${label}?`, message: `${names.length} page(s) will be permanently deleted from your library${folder.status === "connected" ? ` and from the folder “${folder.name}” on your computer` : ""}.`, ok: "Delete", danger: true });
  if (!v) return;
  const ids = groupIds();
  state.layout.folders = state.layout.folders.filter(f => !(folderGid(f, ids) === n.gid && under(norm(f.path), n.path)));
  await deletePages(names);
}
/**
 * The right-click / ⋯ menu entries for a tree node.
 * @param {object} n The node from `buildTree`.
 * @param {"group" | "folder" | "page"} kind
 * @returns {Array<{ label: string, danger?: boolean, run: () => void }>} Entries for `showMenu`: rename, new page or folder, move, open, edit, delete (with confirmations).
 */
export function menuFor(n, kind) {
  const gid = n.gid;
  if (kind === "group") return gid ? [
    { label: "Rename group", run: () => opRenameGroup(gid) },
    { label: "New page here", run: () => opNewPage(gid, "") },
    { label: "New folder", run: () => opNewFolder(gid, "") },
    { label: "Delete group…", danger: true, run: () => opDeleteGroup(gid) },
  ] : [{ label: "New page here", run: () => opNewPage(null, "") }, { label: "New folder", run: () => opNewFolder(null, "") }];
  if (kind === "folder") return [
    { label: "Rename folder", run: () => opRenameFolder(n) },
    { label: "New page here", run: () => opNewPage(gid, n.path) },
    { label: "New subfolder", run: () => opNewFolder(gid, n.path) },
    { label: "Move…", run: () => opMove(n) },
    { label: "Remove folder (keep pages)", run: () => { dissolveFolder(gid, n.path); changed(); } },
    { label: "Delete folder and pages…", danger: true, run: () => opDeleteSubtree(n, `folder “${n.seg}”`) },
  ];
  const items = [
    { label: "Open", run: () => show(n.doc.name) },
    { label: "Edit", run: () => openEditor(n.doc.name) },
    { label: "Rename", run: () => opRenamePage(n.doc, n.seg) },
    { label: "Move…", run: () => opMove(n) },
  ];
  if (n.children.size) {
    items.push({ label: "New subfolder", run: () => opNewFolder(gid, n.path) });
    items.push({ label: "Delete page and subpages…", danger: true, run: () => opDeleteSubtree(n, `“${labelOf(n.doc, n.seg)}” and its subpages`) });
  }
  items.push({ label: "Delete page", danger: true, run: async () => {
    const v = await ask({ title: "Delete page?", message: labelOf(n.doc, n.seg) + (folder.status === "connected" ? `\nIts file in the folder “${folder.name}” is deleted too.` : ""), ok: "Delete", danger: true });
    if (v) deletePages([n.doc.name]);
  } });
  return items;
}
/**
 * "New page": asks for a title, picks a free name from it (`title`, `title-2`, …) and opens the editor with a starter page (title, created date, empty tags, a heading).
 * The page is only stored when the editor saves it.
 * @param {string | null} gid The group it will be in.
 * @param {string} [folderPath] The folder it will be in.
 */
export async function opNewPage(gid, folderPath = "") {
  const v = await ask({ title: "New page", fields: [{ id: "title", label: "Title" }], ok: "Create" });
  const title = v?.title.trim();
  if (!title) return;
  const slug = slugify(title);
  let name = joinP(folderPath, slug), n = 2;
  while (state.byName.has(name)) name = joinP(folderPath, `${slug}-${n++}`);
  openEditor(name, { isNew: true, text: composeDoc({ title, created: today(), tags: [] }, `# ${title}\n\n`), place: { gid, path: name } });
}
