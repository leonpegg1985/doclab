const FOCUSABLE = 'a[href], button, input:not([type="hidden"]), select, textarea, summary, [tabindex], [contenteditable=""], [contenteditable="true"]';

function usable(el: HTMLElement): boolean {
  if (el.matches(":disabled") || el.hasAttribute("inert") || el.closest("[inert]")) return false;
  const tab = el.getAttribute("tabindex");
  if (tab !== null && Number(tab) < 0) return false;
  return el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";
}

/**
 * The elements in `root` that the Tab key stops at, in order, as the browser sees them: this follows the "flat tree", so it goes into shadow roots and
 * through slots (an element given to a slot counts where the slot is, not where it was written). Hidden, disabled and tabindex="-1" elements are left out.
 */
export function focusableIn(root: Element | ShadowRoot): HTMLElement[] {
  const found: HTMLElement[] = [];
  const children = (node: Element | ShadowRoot): void => { for (const child of node.children) visit(child); };
  const visit = (el: Element): void => {
    if (el instanceof HTMLSlotElement) { for (const assigned of el.assignedElements({ flatten: true })) visit(assigned); return; }
    if (!(el instanceof HTMLElement) || el.hidden) return;
    if (el.matches(FOCUSABLE) && usable(el)) found.push(el);
    if (el.shadowRoot) children(el.shadowRoot); else children(el);
  };
  if (root instanceof ShadowRoot) children(root); else visit(root);
  return found;
}

/** The element that has the focus, looking inside shadow roots (document.activeElement stops at the outermost host). */
export function deepActiveElement(): Element | null {
  let active: Element | null = document.activeElement;
  while (active?.shadowRoot?.activeElement) active = active.shadowRoot.activeElement;
  return active;
}

/**
 * Keeps the Tab key inside `container` while the signal is not aborted: Tab on the last focusable element goes to the first and Shift+Tab on the first goes to the
 * last, and if the focus is somewhere else (outside the container) Tab brings it in. The container may contain slots and shadow roots.
 */
export function trapFocus(container: HTMLElement, signal: AbortSignal): void {
  document.addEventListener("keydown", event => {
    if (event.key !== "Tab" || event.defaultPrevented) return;
    const items = focusableIn(container);
    if (!items.length) { event.preventDefault(); return; }
    const active = deepActiveElement(), at = active ? items.findIndex(el => el === active || el.contains(active)) : -1;
    const inside = at >= 0;
    const edge = event.shiftKey ? at <= 0 : at === items.length - 1;
    if (inside && !edge) return;                       // the browser's own Tab order is right
    event.preventDefault();
    (event.shiftKey ? items.at(-1)! : items[0]!).focus();
  }, { signal, capture: true });
}

/** Remembers the element that has the focus now; the function it returns puts the focus back there (if that element is still in the page). */
export function rememberFocus(): () => void {
  const previous = deepActiveElement();
  return () => { if (previous instanceof HTMLElement && previous.isConnected) previous.focus(); };
}
