import { DlButton } from "../button";
import "../icon";
import html from "./icon-button.html?raw";
import css from "./icon-button.css?raw";

/**
 * <dl-icon-button icon="close" label="Close"></dl-icon-button>
 * A square button with an icon and no visible text. It works like <dl-button> (disabled, type submit/reset, variant) and needs a label, which is its accessible name.
 * Attributes: icon (a dl-icon name), label, size ("sm" 28px, "lg" 44px; default 36px), variant ("primary", "danger", "default" for a visible border; the plain look is transparent),
 * disabled, type, toggle (a click flips `pressed` and sends change), pressed, aria-expanded, aria-haspopup and aria-controls (passed on to the button). The default slot takes extra content (a short text or a counter). Parts: button, icon.
 */
export class DlIconButton extends DlButton {
  static override tag = "dl-icon-button";
  static override html = html;
  static override css = css;
  static override observed = [...DlButton.observed, "icon", "label", "pressed", "toggle", "aria-expanded", "aria-haspopup", "aria-controls"] as const;

  get icon(): string { return this.str("icon"); }
  set icon(value: string) { this.setStr("icon", value); }
  get label(): string { return this.str("label"); }
  set label(value: string) { this.setStr("label", value); }
  get pressed(): boolean { return this.bool("pressed"); }
  set pressed(on: boolean) { this.setBool("pressed", on); }

  override ready(): void {
    super.ready();
    this.$("button").addEventListener("click", () => {
      if (this.disabled || !this.bool("toggle")) return;
      this.pressed = !this.pressed;
      this.dispatchEvent(new Event("change", { bubbles: true }));
    });
  }

  override update(): void {
    super.update();
    const button = this.$("button"), icon = this.$("dl-icon");
    if (this.icon) icon.setAttribute("name", this.icon); else icon.removeAttribute("name");
    if (this.label) button.setAttribute("aria-label", this.label); else button.removeAttribute("aria-label");
    if (this.bool("toggle")) button.setAttribute("aria-pressed", String(this.pressed)); else button.removeAttribute("aria-pressed");
    for (const name of ["aria-expanded", "aria-haspopup", "aria-controls"]) {      // these describe the button, so they go on the real button inside
      const value = this.getAttribute(name);
      if (value === null) button.removeAttribute(name); else button.setAttribute(name, value);
    }
  }
}

DlIconButton.define();
