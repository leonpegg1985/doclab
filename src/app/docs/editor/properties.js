// Page property editor.
import { $, mkEl } from "../../core/dom.js";
import { today } from "../../core/util.js";
import { ed, markDirty } from "./state.js";
import { listOf } from "../meta.js";
import { warn } from "../../ui/dialogs.js";

/* properties form */
const PROP_TYPES = ["text", "list", "number", "checkbox", "date", "datetime", "object"];
function typeOfVal(v) {
  if (Array.isArray(v)) return v.every(x => x === null || typeof x !== "object") ? "list" : "object";
  if (typeof v === "boolean") return "checkbox";
  if (typeof v === "number") return "number";
  if (v && typeof v === "object") return "object";
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v)) return "date";
  if (typeof v === "string" && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(v)) return "datetime";
  return "text";
}
function convertVal(v, type) {
  const s = Array.isArray(v) ? v.join(", ") : v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v);
  switch (type) {
    case "list": return Array.isArray(v) ? v : listOf(s);
    case "checkbox": return /^(true|yes|1)$/i.test(s);
    case "number": return Number.isFinite(Number(s)) && s !== "" ? Number(s) : 0;
    case "date": return /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : today();
    case "datetime": return /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s) ? s.replace(" ", "T").slice(0, 16) : new Date().toISOString().slice(0, 16);
    case "object": return v;
    default: return s;
  }
}
export const touchProps = () => { ed.propsTouched = true; markDirty(); };
function valueEditor(k, v, type) {
  const set = nv => { ed.meta[k] = nv; touchProps(); };
  const i = mkEl("input");
  if (type === "checkbox") { i.type = "checkbox"; i.checked = !!v; i.onchange = () => set(i.checked); return i; }
  if (type === "number") { i.type = "number"; i.step = "any"; i.value = v; i.oninput = () => set(i.value === "" ? null : Number(i.value)); return i; }
  if (type === "date") { i.type = "date"; i.value = v; i.oninput = () => set(i.value); return i; }
  if (type === "datetime") { i.type = "datetime-local"; i.value = String(v).replace(" ", "T").slice(0, 16); i.oninput = () => set(i.value); return i; }
  if (type === "list") {
    i.value = (v || []).join(", "); i.placeholder = "a, b, c";
    i.oninput = () => set(listOf(i.value).map(x => (/^tags?$/i.test(k) ? x.replace(/^#/, "") : x)));
    return i;
  }
  if (type === "object") {
    const t = mkEl("textarea"); t.readOnly = true; t.rows = 2; t.value = JSON.stringify(v); t.title = "Nested values are edited in Raw mode";
    return t;
  }
  i.value = v ?? ""; i.oninput = () => set(i.value);
  return i;
}
export function renderPropForm() {
  const box = $("edPropList");
  box.innerHTML = "";
  const keys = Object.keys(ed.meta);
  $("edPropsSum").textContent = `Properties (${keys.length})`;
  for (const k of keys) {
    const v = ed.meta[k], type = typeOfVal(v), row = mkEl("div", "pf");
    const key = mkEl("input"); key.value = k; key.setAttribute("list", "propKeys"); key.setAttribute("aria-label", "Property name");
    key.onchange = () => {
      const nk = key.value.trim();
      if (!nk || nk === k) { key.value = k; return; }
      if (nk === "__proto__" || Object.hasOwn(ed.meta, nk)) { warn("Property exists", `There is already a property named “${nk}”.`); key.value = k; return; }
      ed.meta = Object.fromEntries(Object.entries(ed.meta).map(([a, b]) => [a === k ? nk : a, b]));
      touchProps(); renderPropForm();
    };
    const sel = mkEl("select"); sel.setAttribute("aria-label", "Property type");
    PROP_TYPES.forEach(tp => { const o = mkEl("option", "", tp); o.value = tp; sel.append(o); });
    sel.value = type;
    sel.onchange = () => { ed.meta[k] = convertVal(ed.meta[k], sel.value); touchProps(); renderPropForm(); };
    const val = mkEl("div", "pfv"); val.append(valueEditor(k, v, type));
    const del = mkEl("button", "", "✕"); del.title = "Remove property";
    del.onclick = () => { delete ed.meta[k]; touchProps(); renderPropForm(); };
    row.append(key, sel, val, del);
    box.append(row);
  }
}
