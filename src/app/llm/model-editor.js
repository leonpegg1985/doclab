// The model list editor.
import { $, mkEl } from "../core/dom.js";
import { DEFAULT_MODELS, cleanModel, hasErrors, moveItem, validateModels } from "./models.js";
import { renderModels } from "./switcher.js";
import { call } from "./worker-client.js";
import { state } from "../state.js";
import { showBanner } from "../ui/banner.js";
import { ask } from "../ui/dialogs.js";
import { closeDrawers } from "../ui/drawers.js";

state.meDraft = [], state.meSnap = "";
const meClean = () => state.meDraft.map(cleanModel);
const meDirty = () => JSON.stringify(meClean()) !== state.meSnap;
export function openModelEditor() {
  closeDrawers();
  state.meDraft = state.models.filter(m => !m.ext).map(m => ({ label: m.label, id: m.id, thinking: !!m.thinking, pair: m.pair || "" }));
  state.meSnap = JSON.stringify(meClean());
  $("mePanel").hidden = false;
  renderModelEditor();
}
export async function closeModelEditor(force = false) {
  if (!force && meDirty() && !(await ask({ title: "Discard changes?", message: "Your edits to the model list haven't been saved.", ok: "Discard", danger: true }))) return;
  $("mePanel").hidden = true;
}
function fillPair(sel, i) {
  const cur = state.meDraft[i].pair || "";
  sel.innerHTML = "";
  const opts = [["", "None"], ...state.meDraft.filter((m, j) => j !== i && m.id.trim()).map(m => [m.id.trim(), m.label.trim() || m.id.trim()])];
  for (const [v, l] of opts) { const o = mkEl("option", "", l); o.value = v; sel.append(o); }
  if (cur && !opts.some(([v]) => v === cur)) { const o = mkEl("option", "", cur + " (not in list)"); o.value = cur; sel.append(o); }
  sel.value = cur;
}
// updates messages, badges and the Save button without rebuilding the inputs (so typing keeps its focus)
function refreshEditorState() {
  const errs = validateModels(state.meDraft);
  document.querySelectorAll("#meList .mecard").forEach((c, i) => {
    if (!state.meDraft[i]) return;
    c.classList.toggle("bad", errs[i].length > 0);
    c.querySelector(".meerr").textContent = errs[i].join(" ");
    c.querySelector(".mehead b").textContent = state.meDraft[i].label.trim() || "New model";
    c.querySelector(".mebadge").textContent = state.cachedSet.has(state.meDraft[i].id.trim()) ? "downloaded" : "";
    fillPair(c.querySelector("select"), i);
  });
  $("meSave").disabled = !state.meDraft.length || errs.some(e => e.length);
}
export function renderModelEditor() {
  const box = $("meList");
  box.innerHTML = "";
  state.meDraft.forEach((m, i) => {
    const c = mkEl("div", "mecard"), head = mkEl("div", "mehead");
    const up = mkEl("button", "", "↑"), down = mkEl("button", "", "↓"), del = mkEl("button", "danger", "✕");
    up.title = "Move up"; down.title = "Move down"; del.title = "Remove this model";
    up.disabled = i === 0; down.disabled = i === state.meDraft.length - 1;
    up.onclick = () => { moveItem(state.meDraft, i, -1); renderModelEditor(); };
    down.onclick = () => { moveItem(state.meDraft, i, 1); renderModelEditor(); };
    del.onclick = () => {
      const gone = state.meDraft.splice(i, 1)[0];
      state.meDraft.forEach(x => { if (x.pair === gone.id) x.pair = ""; });
      renderModelEditor();
    };
    head.append(up, down, mkEl("b"), mkEl("span", "tag ok mebadge"), del);

    const field = (text, el) => { const f = mkEl("label", "mefield"); f.append(mkEl("span", "", text), el); return f; };
    const label = mkEl("input"); label.type = "text"; label.value = m.label; label.placeholder = "Name shown in the model list";
    label.oninput = () => { m.label = label.value; refreshEditorState(); };
    const id = mkEl("input"); id.type = "text"; id.value = m.id; id.placeholder = "owner/repository"; id.setAttribute("list", "meIds");
    id.autocapitalize = "off"; id.spellcheck = false;
    id.oninput = () => { m.id = id.value; refreshEditorState(); };
    const think = mkEl("input"); think.type = "checkbox"; think.checked = !!m.thinking; think.onchange = () => { m.thinking = think.checked; };
    const thinkLabel = mkEl("label", "mecheck"); thinkLabel.append(think, document.createTextNode("Thinking model (writes a reasoning trace first)"));
    const pair = mkEl("select"); pair.onchange = () => { m.pair = pair.value; refreshEditorState(); };
    c.append(head, field("Name", label), field("Hugging Face model ID", id), thinkLabel,
      field("Pairs with (used by the Thinking mode switch)", pair), mkEl("div", "meerr"));
    box.append(c);
  });
  const ext = state.models.filter(m => m.ext);
  $("meExt").innerHTML = "";
  if (ext.length) $("meExt").append(mkEl("div", "src", "Added by extensions (managed there): " + ext.map(m => m.label).join(", ")));
  const dl = $("meIds");
  dl.innerHTML = "";
  for (const v of new Set([...DEFAULT_MODELS.map(m => m.id), ...state.meDraft.map(m => m.id.trim())])) if (v) { const o = mkEl("option"); o.value = v; dl.append(o); }
  refreshEditorState();
}
export function saveModelEditor() {
  if (hasErrors(state.meDraft)) return;
  const list = meClean(), prevActive = state.models[state.active]?.id;
  state.models = [...list, ...state.models.filter(m => m.ext)];
  localStorage.models = JSON.stringify(list);
  state.active = Math.max(0, state.models.findIndex(m => m.id === prevActive));
  localStorage.sel = state.active;
  if (state.loadedId && !state.models.some(m => m.id === state.loadedId)) { state.loadedId = null; state.loadedRuntime = ""; call({ type: "dispose" }).catch(() => {}); }
  renderModels();
  closeModelEditor(true);
  showBanner({ level: "info", title: "Model list saved", message: `${list.length} model${list.length === 1 ? "" : "s"}.`, timeout: 4000 });
}
