import { DlElement } from "../element";
import { closePopup, initPopup, isPopupOpen, openPopup } from "../element/popup";
import type { DlToast, ToastLevel } from "../toast";
import "../toast";
import "../button";
import html from "./toast-region.html?raw";
import css from "./toast-region.css?raw";

export type ToastPosition = "bottom-end" | "bottom-start" | "bottom" | "top-end" | "top-start" | "top";
export interface ToastOptions {
  level?: ToastLevel;
  heading?: string;
  message?: string;
  /** Milliseconds until it closes itself; 0 keeps it. Default: the region's timeout (5000). */
  timeout?: number;
  /** false hides the ✕ button. */
  closable?: boolean;
  /** A button on the toast; run is called when it is clicked, and the toast closes. */
  action?: { label: string; run: () => void };
}

/**
 * <dl-toast-region position="bottom-end" max="4" timeout="5000"></dl-toast-region>
 * region.show({ level: "error", heading: "Download failed", message: "Check your connection.", action: { label: "Retry", run: retry } })
 * The corner of the screen where <dl-toast> messages stack up. Put one in the page and call show(); it returns the toast. Messages are plain text.
 * The region is drawn in the browser's top layer, so toasts appear above open dialogs and drawers. (A modal dialog blocks clicks on everything outside it, so a toast
 * that appears over one can be read but not clicked until the dialog closes; it still closes itself after its timeout.)
 * Attributes: position ("bottom-end" default, "bottom-start", "bottom", "top-end", "top-start", "top"), max (toasts shown at once, default 4; the oldest closes first),
 * timeout (default for toasts, milliseconds, default 5000), label (accessible name, "Notifications").
 * Methods: show(options), clear(). Property: toasts. Parts: stack.
 */
export class DlToastRegion extends DlElement {
  static override tag = "dl-toast-region";
  static override html = html;
  static override css = css;
  static override observed = ["max", "label"] as const;

  #watcher = new MutationObserver(() => this.#sync());

  get position(): ToastPosition {
    const p = this.str("position", "bottom-end");
    return (["bottom-start", "bottom", "top-end", "top-start", "top"].includes(p) ? p : "bottom-end") as ToastPosition;
  }
  set position(value: ToastPosition) { this.setStr("position", value); }
  /** The toasts on screen, oldest first (ones that are closing are left out). */
  get toasts(): DlToast[] { return [...this.children].filter((el): el is DlToast => el.localName === "dl-toast" && !el.hasAttribute("leaving")); }

  show(options: ToastOptions = {}): DlToast {
    const toast = document.createElement("dl-toast") as DlToast;
    toast.setAttribute("level", options.level ?? "info");
    if (options.heading) toast.setAttribute("heading", options.heading);
    toast.setAttribute("timeout", String(options.timeout ?? this.num("timeout", 5000)));
    if (options.closable === false) toast.setAttribute("closable", "false");
    toast.textContent = options.message ?? "";
    const action = options.action;
    if (action) {
      const button = document.createElement("dl-button");
      button.setAttribute("slot", "action");
      button.setAttribute("variant", "ghost");
      button.textContent = action.label;
      toast.append(button);
      toast.addEventListener("dl-action", () => action.run());
    }
    for (const older of this.toasts) older.setAttribute("seen", "");      // moving the stack to the front must not replay their entrance
    this.append(toast);
    const over = this.toasts.length - this.num("max", 4);
    if (over > 0) this.toasts.slice(0, over).forEach(old => old.dismiss());
    this.#sync(true);
    return toast;
  }
  /** Closes every toast at once. */
  clear(): void { for (const toast of [...this.children]) if (toast.localName === "dl-toast") toast.remove(); this.#sync(); }

  override ready(): void {
    initPopup(this.$(".stack"));
    this.setAttribute("role", "region");
  }
  override connected(): void { this.#watcher.observe(this, { childList: true }); this.#sync(); }
  override disconnected(): void { this.#watcher.disconnect(); }
  override update(): void { this.setAttribute("aria-label", this.str("label", "Notifications")); }

  /** Shows the stack while there are toasts and hides it when there are none. A new toast moves the stack to the front of the top layer, above anything opened since. */
  #sync(bringToFront = false): void {
    const stack = this.$(".stack"), any = [...this.children].some(el => el.localName === "dl-toast");
    if (any && (!isPopupOpen(stack) || bringToFront)) openPopup(stack, bringToFront);
    else if (!any) closePopup(stack);
  }
}

DlToastRegion.define();
