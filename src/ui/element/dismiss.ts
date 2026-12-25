export type DismissReason = "outside" | "escape";

export interface DismissOptions {
  /** Which event outside the element counts as dismissing: "pointerdown" (default) or "click". */
  outside?: "pointerdown" | "click" | false;
  /** Whether the Escape key dismisses (default true). */
  escape?: boolean;
  /** Says whether dismissing applies right now (for example whether the pop-up is open). When it applies, Escape is stopped from reaching other listeners. */
  when?: () => boolean;
}

/**
 * Calls `onDismiss` when the user presses outside `host` or hits Escape, until the signal is aborted. "Outside" understands shadow DOM: a press anywhere inside
 * the host, its shadow root or its slotted content is inside. `when` lets the owner say whether it is open right now.
 */
export function dismissOn(host: Element, onDismiss: (reason: DismissReason) => void, signal: AbortSignal, options: DismissOptions = {}): void {
  const active = options.when ?? (() => true), type = options.outside ?? "pointerdown";
  if (type) document.addEventListener(type, event => { if (active() && !event.composedPath().includes(host)) onDismiss("outside"); }, { signal });
  if (options.escape ?? true) document.addEventListener("keydown", event => { if (event.key === "Escape" && active()) { event.stopPropagation(); onDismiss("escape"); } }, { signal, capture: true });
}
