import { DlElement } from "../element";
import { icons } from "./icons";
import html from "./icon.html?raw";
import css from "./icon.css?raw";

const registry = new Map<string, string>(Object.entries(icons));

/**
 * <dl-icon name="close"></dl-icon>
 * A small SVG icon that takes the text colour and scales with the text (1.25em). Attributes: name, size (a number of pixels, or any CSS length), label
 * (when given the icon is announced to screen readers with that text; without it the icon is decorative and hidden from them), spin, flip.
 * Parts: svg. Icons are 24x24 SVG shapes drawn with a stroke. Add your own with DlIcon.register("name", '<path d="…"/>'); list them with DlIcon.names.
 */
export class DlIcon extends DlElement {
  static override tag = "dl-icon";
  static override html = html;
  static override css = css;
  static override observed = ["name", "size", "label"] as const;

  /** Adds or replaces an icon. `markup` is the inside of a 24x24 SVG (paths use the current colour as their stroke). */
  static register(name: string, markup: string): void { registry.set(name, markup); }
  static has(name: string): boolean { return registry.has(name); }
  static get names(): string[] { return [...registry.keys()]; }

  get name(): string { return this.str("name"); }
  set name(value: string) { this.setStr("name", value); }
  get label(): string { return this.str("label"); }
  set label(value: string) { this.setStr("label", value); }

  override update(): void {
    const markup = registry.get(this.name) ?? "";
    this.$("svg").innerHTML = markup;
    this.toggleAttribute("data-missing", this.name !== "" && markup === "");
    const size = this.str("size");
    if (size) this.style.setProperty("--dl-icon-size", /^\d+(\.\d+)?$/.test(size) ? `${size}px` : size); else this.style.removeProperty("--dl-icon-size");
    if (this.label) { this.setAttribute("role", "img"); this.setAttribute("aria-label", this.label); this.removeAttribute("aria-hidden"); }
    else { this.removeAttribute("role"); this.removeAttribute("aria-label"); this.setAttribute("aria-hidden", "true"); }
  }
}

DlIcon.define();
