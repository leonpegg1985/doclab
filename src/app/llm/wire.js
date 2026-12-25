import { download } from "../chat/history-panel.js";
import { $, mkEl } from "../core/dom.js";
import { prefs, syncThinkUI } from "./device.js";
import { closeLocalModels, openLocalModels, pushLocalConfig, renderLocalModels } from "./local-models.js";
import { closeModelEditor, openModelEditor, renderModelEditor, saveModelEditor } from "./model-editor.js";
import { DEFAULT_MODELS, parseModelsJson, serializeModels } from "./models.js";
import { onRuntimeChange, switchModel } from "./switcher.js";
import { state } from "../state.js";
import { showBanner } from "../ui/banner.js";
import { ask, showMenu } from "../ui/dialogs.js";

prefs.showThink = localStorage.showThink !== "false";
prefs.budget = Number(localStorage.budget || 2048);
$("thinkMode").onchange = () => {
  const i = state.models.findIndex(x => x.id === state.models[state.active].pair);
  if (i >= 0) switchModel(i); else syncThinkUI();
};
$("showThink").onchange = e => {
  prefs.showThink = e.target.checked;
  localStorage.showThink = prefs.showThink;
  syncThinkUI();
};
$("budget").oninput = e => {
  prefs.budget = Number(e.target.value);
  localStorage.budget = prefs.budget;
  $("budgetVal").textContent = prefs.budget;
};
$("device").onchange = onRuntimeChange;
$("dtype").onchange = onRuntimeChange;
$("edit").onclick = openModelEditor;
$("meClose").onclick = () => closeModelEditor();
$("meCancel").onclick = () => closeModelEditor();
$("mePanel").onclick = e => { if (e.target === $("mePanel")) closeModelEditor(); };
$("meSave").onclick = saveModelEditor;
$("meAdd").onclick = () => {
  state.meDraft.push({ label: "", id: "", thinking: false, pair: "" });
  renderModelEditor();
  const card = $("meList").lastElementChild;
  card?.scrollIntoView({ block: "nearest" });
  card?.querySelector("input")?.focus();
};
$("meMenu").onclick = e => {
  const r = e.currentTarget.getBoundingClientRect();
  showMenu([
    { label: "Restore built-in models", run: async () => {
        if (!(await ask({ title: "Restore built-in models?", message: "The list below is replaced with the defaults. Nothing changes until you press Save.", ok: "Restore", danger: true }))) return;
        state.meDraft = DEFAULT_MODELS.map(m => ({ label: m.label, id: m.id, thinking: !!m.thinking, pair: m.pair || "" }));
        renderModelEditor();
      } },
    { label: "Import from JSON file…", run: () => $("meFile").click() },
    { label: "Export as JSON file", run: () => download("doclab-models.json", serializeModels(state.meDraft)) },
  ], r.right - 230, r.bottom + 4);
};
$("meFile").onchange = async e => {
  const f = e.target.files[0];
  e.target.value = "";
  if (!f) return;
  try {
    const { list, dropped } = parseModelsJson(await f.text());
    state.meDraft = list.map(m => ({ label: m.label, id: m.id, thinking: m.thinking, pair: m.pair || "" }));
    renderModelEditor();
    showBanner({ level: dropped ? "warn" : "info", title: "Models imported", message: `${list.length} loaded${dropped ? `, ${dropped} entries skipped` : ""}. Review them, then press Save.`, timeout: 7000 });
  } catch (err) { showBanner({ level: "error", title: "Couldn't import models", message: err.message }); }
};
pushLocalConfig();
{
  const btn = mkEl("button", "", "📦 Local models & export");
  btn.style.flex = "1"; btn.onclick = openLocalModels;
  const row = mkEl("div", "row"); row.append(btn);
  const anchor = $("extBtn").closest(".row") || $("extBtn").parentElement;
  anchor.insertAdjacentElement("afterend", row);
}
$("lmClose").onclick = closeLocalModels;
$("lmRefresh").onclick = () => renderLocalModels();
$("lmPanel").onclick = e => { if (e.target === $("lmPanel")) closeLocalModels(); };
