import { DlElement } from "../element";
import "../button";
import "../checkbox";
import "../icon-button";
import "../input";
import "../select";
import "../textarea";
import { PROP_TYPES, convert, listOf, typeOf } from "./values";
import type { PropType } from "./values";
import html from "./properties.html?raw";
import css from "./properties.css?raw";

export type PropertyMap = Record<string, unknown>;
type Control = HTMLElement & { value: string; checked?: boolean; suggestions?: readonly string[] };

/**
 * <dl-properties></dl-properties>   properties.value = { title: "Notes", tags: ["a", "b"], done: false, due: "2026-12-25" }
 * An editor for a page's properties (front matter): one row per property with its name, a type, the value editor that fits the type, and a remove button.
 * Types: text, list (comma separated), number, checkbox, date, datetime and object (shown read-only as JSON). The type of an existing value is detected;
 * changing the type converts the value as far as it can. Names can be changed, and tags/tag lists drop a leading # from each entry.
 * Properties: value (a plain object; reading it gives a copy, setting it replaces everything and redraws), count, suggestions (property names offered while typing a name). Methods: add(name?, value?), removeProperty(name).
 * Attributes: readonly (nothing can be edited), no-add (hide the "Add property" button), label (accessible name of the list).
 * Events: dl-change with { key, value } after every edit (value is the whole object), dl-reject with { key, name, reason: "exists" | "invalid" } when a rename is refused,
 * so the app can explain why. Parts: list, add, add-button.
 */
export class DlProperties extends DlElement {
  static override tag = "dl-properties";
  static override html = html;
  static override css = css;
  static override observed = ["readonly", "no-add", "label"] as const;

  #data: PropertyMap = {};
  #suggestions: readonly string[] = [];

  get value(): PropertyMap { return { ...this.#data }; }
  set value(next: PropertyMap) {
    this.#data = Object.fromEntries(Object.entries(next ?? {}));
    if (this.rendered) this.#render();
  }
  get suggestions(): readonly string[] { return this.#suggestions; }
  set suggestions(list: readonly string[]) { this.#suggestions = [...list]; if (this.rendered) this.#render(); }
  get count(): number { return Object.keys(this.#data).length; }
  get readOnly(): boolean { return this.bool("readonly"); }
  set readOnly(on: boolean) { this.setBool("readonly", on); }

  /** Adds a property (a free name such as "property" or "property2" when none is given) and puts the cursor in its name. Returns the name used. */
  add(name = "property", value: unknown = ""): string {
    let key = name.trim() || "property", n = 2;
    while (key === "__proto__" || Object.hasOwn(this.#data, key)) key = `${name.trim() || "property"}${n++}`;
    this.#data[key] = value;
    this.#changed(key);
    this.#render({ key, part: "name" });
    return key;
  }
  removeProperty(name: string): void {
    if (!Object.hasOwn(this.#data, name)) return;
    delete this.#data[name];
    this.#changed(name);
    this.#render();
  }

  override ready(): void { this.$(".addBtn").addEventListener("click", () => this.add()); }
  override update(): void {
    this.$(".add").hidden = this.bool("no-add") || this.readOnly;
    this.$(".props").setAttribute("aria-label", this.str("label", "Properties"));
    this.#render();
  }

  #changed(key: string): void { this.emit("dl-change", { key, value: this.value }); }

  #render(focus?: { key: string; part: "name" | "type" | "value" }): void {
    const box = this.$(".props"), keys = Object.keys(this.#data);
    box.replaceChildren(...keys.map(key => this.#row(key)));
    if (!keys.length) { const e = document.createElement("div"); e.className = "empty"; e.textContent = "No properties."; box.append(e); }
    if (focus) {
      const row = [...box.querySelectorAll<HTMLElement>(".row")].find(r => r.dataset["key"] === focus.key);
      row?.querySelector<HTMLElement>(`[data-part="${focus.part}"]`)?.focus();
    }
  }

  #row(key: string): HTMLElement {
    const value = this.#data[key], type = typeOf(value), ro = this.readOnly;
    const row = document.createElement("div");
    row.className = "row"; row.dataset["key"] = key; row.setAttribute("role", "listitem");

    const name = document.createElement("dl-input") as Control;
    name.dataset["part"] = "name"; name.setAttribute("label", "Property name"); name.setAttribute("value", key);
    if (ro) name.setAttribute("readonly", "");
    name.suggestions = this.#suggestions;
    name.addEventListener("change", () => this.#rename(key, name));

    const kind = document.createElement("dl-select") as Control;
    kind.dataset["part"] = "type"; kind.setAttribute("label", "Property type"); kind.setAttribute("value", type);
    for (const t of PROP_TYPES) { const o = document.createElement("option"); o.value = t; o.textContent = t; kind.append(o); }
    if (ro) kind.setAttribute("disabled", "");
    kind.addEventListener("change", () => {
      this.#data[key] = convert(this.#data[key], kind.value as PropType);
      this.#changed(key);
      this.#render({ key, part: "type" });
    });

    const cell = document.createElement("div");
    cell.className = "val";
    cell.append(this.#editor(key, value, type, ro));

    const del = document.createElement("dl-icon-button");
    del.setAttribute("icon", "close"); del.setAttribute("label", "Remove property"); del.setAttribute("size", "sm");
    if (ro) del.setAttribute("disabled", "");
    del.addEventListener("click", () => this.removeProperty(key));

    row.append(name, kind, cell, del);
    return row;
  }

  #rename(key: string, field: Control): void {
    const next = field.value.trim();
    if (!next || next === key) { field.value = key; return; }
    if (next === "__proto__" || Object.hasOwn(this.#data, next)) {
      field.value = key;
      this.emit("dl-reject", { key, name: next, reason: next === "__proto__" ? "invalid" : "exists" });
      return;
    }
    this.#data = Object.fromEntries(Object.entries(this.#data).map(([k, v]) => [k === key ? next : k, v]));
    this.#changed(next);
    this.#render();
  }

  #editor(key: string, value: unknown, type: PropType, readonly: boolean): HTMLElement {
    const set = (next: unknown) => { this.#data[key] = next; this.#changed(key); };
    let el: Control;
    if (type === "checkbox") {
      el = document.createElement("dl-checkbox") as Control;
      if (value) el.setAttribute("checked", "");
      el.addEventListener("change", () => set(el.checked));
    } else if (type === "object") {
      el = document.createElement("dl-textarea") as Control;
      el.setAttribute("readonly", ""); el.setAttribute("rows", "2"); el.setAttribute("value", JSON.stringify(value)); el.title = "Nested values are edited in the raw text";
    } else {
      el = document.createElement("dl-input") as Control;
      const input = (kind: string, text: string) => { el.setAttribute("type", kind); el.setAttribute("value", text); };
      if (type === "number") { input("number", String(value ?? "")); el.setAttribute("step", "any"); el.addEventListener("input", () => set(el.value === "" ? null : Number(el.value))); }
      else if (type === "date") { input("date", String(value ?? "")); el.addEventListener("input", () => set(el.value)); }
      else if (type === "datetime") { input("datetime-local", String(value ?? "").replace(" ", "T").slice(0, 16)); el.addEventListener("input", () => set(el.value)); }
      else if (type === "list") {
        input("text", ((value as unknown[] | null) ?? []).join(", ")); el.setAttribute("placeholder", "a, b, c");
        el.addEventListener("input", () => set(listOf(el.value).map(x => (/^tags?$/i.test(key) ? x.replace(/^#/, "") : x))));
      } else { input("text", String(value ?? "")); el.addEventListener("input", () => set(el.value)); }
    }
    el.dataset["part"] = "value";
    el.setAttribute("label", `Value of ${key}`);
    if (readonly) el.setAttribute(type === "checkbox" ? "disabled" : "readonly", "");
    return el;
  }
}

DlProperties.define();
