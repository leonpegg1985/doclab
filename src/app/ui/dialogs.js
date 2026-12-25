// Generic dialog and context menu.
import { $ } from "../core/dom.js";
import { showBanner } from "./banner.js";

export function ask({ title, message = "", fields = [], ok = "Save", danger = false, setup }) {
  return new Promise(res => {
    const dlg = $("ctxDlg"), form = $("ctxForm");
    $("ctxTitle").textContent = title;
    $("ctxMsg").textContent = message;
    form.innerHTML = "";
    for (const f of fields) {
      const wrap = document.createElement("label");
      wrap.className = "fld" + (f.type === "check" ? " chk" : "");
      const cap = document.createElement("span");
      cap.textContent = f.label;
      let el;
      if (f.type === "select") {
        el = document.createElement("select");
        f.options.forEach(([v, l]) => { const o = document.createElement("option"); o.value = v; o.textContent = l; el.append(o); });
        el.value = f.value ?? "";
      } else if (f.type === "check") {
        el = document.createElement("input"); el.type = "checkbox"; el.checked = !!f.value;
      } else {
        el = document.createElement("input"); el.type = "text"; el.value = f.value ?? "";
        if (f.list) el.setAttribute("list", "ctxList");
        if (f.placeholder) el.placeholder = f.placeholder;
      }
      el.name = f.id;
      f.type === "check" ? wrap.append(el, cap) : wrap.append(cap, el);
      form.append(wrap);
    }
    $("ctxOk").textContent = ok;
    $("ctxOk").classList.toggle("danger", danger);
    setup?.(form);
    let settled = false;
    const finish = v => { if (settled) return; settled = true; if (dlg.open) dlg.close(); res(v); };
    const values = () => Object.fromEntries([...form.elements].filter(x => x.name).map(x => [x.name, x.type === "checkbox" ? x.checked : x.value]));
    $("ctxOk").onclick = () => finish(values());
    $("ctxCancel").onclick = () => finish(null);
    dlg.oncancel = () => finish(null);
    dlg.onclose = () => finish(null);
    form.onsubmit = e => { e.preventDefault(); finish(values()); };
    dlg.showModal();
    form.querySelector("input[type=text]")?.focus();
  });
}
export function showMenu(items, x, y) {
  const m = $("ctxMenu");
  m.innerHTML = "";
  for (const it of items) {
    if (it.sep) { m.append(document.createElement("hr")); continue; }
    const b = document.createElement("button");
    b.textContent = it.label;
    if (it.danger) b.className = "danger";
    b.onclick = () => { hideMenu(); it.run(); };
    m.append(b);
  }
  // a modal panel makes everything outside it unusable, so the menu goes inside the top-most open panel
  const home = [...document.querySelectorAll("dl-panel")].filter(p => p.open).at(-1) ?? $("app");
  if (m.parentElement !== home) home.append(m);
  m.hidden = false;
  const r = m.getBoundingClientRect();
  m.style.left = Math.max(8, Math.min(x, innerWidth - r.width - 8)) + "px";
  m.style.top = Math.max(8, Math.min(y, innerHeight - r.height - 8)) + "px";
}
export const hideMenu = () => { $("ctxMenu").hidden = true; };
export const warn = (title, message) => showBanner({ level: "warn", title, message, timeout: 6000 });
