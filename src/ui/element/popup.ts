/**
 * Pop-ups (menus, tooltips, toast stacks) are drawn in the browser's top layer with the popover attribute, so no scrolling container clips them and they
 * stay above dialogs. Browsers without the popover API get a fixed-position fallback with a high z-index (a data-open attribute shows it). These helpers hide that difference.
 * The element needs popover="manual" in its template and, for the fallback, the style `[data-fallback]:not([data-open]) { display: none }`.
 */

/** Call once when the element is ready: switches to the fallback when the browser has no popover support. */
export function initPopup(el: HTMLElement): void {
  if (typeof el.showPopover !== "function") { el.removeAttribute("popover"); el.setAttribute("data-fallback", ""); }
}

/** Is the pop-up showing? */
export function isPopupOpen(el: HTMLElement): boolean {
  return el.hasAttribute("data-fallback") ? el.hasAttribute("data-open") : el.matches(":popover-open");
}

/** Shows the pop-up. With `toFront` a pop-up that is already open is shown again, which puts it above everything opened since. */
export function openPopup(el: HTMLElement, toFront = false): void {
  if (el.hasAttribute("data-fallback")) { el.setAttribute("data-open", ""); return; }
  const open = el.matches(":popover-open");
  if (open && !toFront) return;
  if (open) el.hidePopover();
  el.showPopover();
}

/** Hides the pop-up (nothing happens when it is already hidden). */
export function closePopup(el: HTMLElement): void {
  if (el.hasAttribute("data-fallback")) el.removeAttribute("data-open");
  else if (el.matches(":popover-open")) el.hidePopover();
}
