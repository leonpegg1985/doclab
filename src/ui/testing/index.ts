// Helpers for tests of the library's elements. They use the DOM emulator in ./dom (installed by ./setup, which a test file imports first).
// Nothing here lays anything out: every element has a zero-sized box until a test gives it one with box() or resize().
import { ResizeObserver, setMedia, clearMedia } from "./dom/window";

type Init = Record<string, unknown>;
const doc = () => document;

/** Puts the markup (or element) in the page and returns the first element. Custom elements are upgraded and connected, as they would be in a browser. */
export function mount<T extends Element = HTMLElement>(content: string | Node): T {
  const host = doc().body;
  if (typeof content === "string") {
    const tpl = doc().createElement("template");
    tpl.innerHTML = content;
    const first = tpl.content.firstElementChild as T;
    host.append(tpl.content);
    return first;
  }
  host.append(content);
  return content as unknown as T;
}
/** Empties the page, so the next test starts clean (call it in a finally block or between tests). */
export function cleanup(): void {
  const d = doc() as unknown as { _focused: unknown; _modals: unknown[] };
  doc().body.replaceChildren();
  doc().head.replaceChildren();
  d._focused = null; d._modals = [];
  localStorage.clear();
  clearMedia();
}
/** Lets pending microtasks (slot changes, mutation observers, toggle events) and 0ms timers run. */
export async function settle(rounds = 3): Promise<void> {
  for (let i = 0; i < rounds; i++) { await Promise.resolve(); await new Promise<void>(r => setTimeout(r, 0)); }
}
/** Waits for the next animation frame. */
export function frame(): Promise<void> { return new Promise(r => requestAnimationFrame(() => r())); }

/** Gives an element a size and position (there is no layout), so code that reads clientWidth or getBoundingClientRect has something to read. */
export function box(el: Element, size: { x?: number; y?: number; width?: number; height?: number; scrollWidth?: number | null; scrollHeight?: number | null }): void {
  Object.assign((el as unknown as { _box: object })._box, size);
}
/** Gives an element a size and tells every ResizeObserver that watches it. */
export function resize(el: Element, size: { width: number; height: number }): void { ResizeObserver.notify(el, size); }
/** Makes a media query match (or not), and sends "change" to the lists made with matchMedia for it. */
export function media(query: string, matches: boolean): void { setMedia(query, matches); }

export function click(el: Element, init: Init = {}): boolean {
  return el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true, detail: 1, ...init }));
}
export function pointer(el: Element, type: string, init: Init = {}): boolean {
  return el.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, composed: true, pointerId: 1, ...init }));
}
export function wheel(el: Element, init: Init = {}): boolean {
  return el.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, composed: true, ...init }));
}
/** Presses and releases a key on an element, with the default actions a browser has for it: Enter or Space on a button, summary or link clicks it; Space toggles a checkbox. */
export function press(el: Element, key: string, init: Init = {}): boolean {
  const opts = { key, code: key.length === 1 ? (key === " " ? "Space" : `Key${key.toUpperCase()}`) : key, bubbles: true, cancelable: true, composed: true, ...init };
  const go = el.dispatchEvent(new KeyboardEvent("keydown", opts));
  if (go && key === "Enter" && /^(button|a|summary)$/.test(el.localName) && (el.localName !== "a" || el.hasAttribute("href"))) (el as HTMLElement).click();
  const up = el.dispatchEvent(new KeyboardEvent("keyup", opts));
  if (go && up && key === " " && (/^(button|summary)$/.test(el.localName) || (el.localName === "input" && /^(checkbox|radio)$/.test((el as HTMLInputElement).type)))) (el as HTMLElement).click();
  return go;
}
/** What typing does to a native text control: focuses it, then adds the text one character at a time (input events as it goes; use change() to commit). */
export function type(control: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  control.focus();
  const c = control as unknown as { _edited: boolean };
  for (const ch of text) {
    c._edited = true;
    const [s, e] = [control.selectionStart ?? control.value.length, control.selectionEnd ?? control.value.length];
    control.setRangeText(ch, s, e, "end");
    control.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, data: ch, inputType: "insertText" }));
  }
}
/** Replaces the whole value the way the user does (select all, type): one input event. */
export function enter(control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement, value: string): void {
  control.focus();
  (control as unknown as { _edited: boolean })._edited = true;
  control.value = value;
  control.dispatchEvent(new InputEvent("input", { bubbles: true, composed: true, inputType: "insertReplacementText" }));
}
/** The change event a browser sends when the user leaves a control whose value changed. */
export function commit(control: Element): void { control.dispatchEvent(new Event("change", { bubbles: true })); }
/** The elements inside an element's shadow DOM, by selector (the usual way to reach a part of a component). */
export function inner<T extends Element = HTMLElement>(host: Element, selector: string): T {
  const root = (host as unknown as { root?: ShadowRoot }).root ?? host.shadowRoot;
  const found = root?.querySelector<T>(selector);
  if (!found) throw new Error(`${host.localName} has no "${selector}" in its shadow DOM`);
  return found;
}
/** The text of an element's shadow DOM, with white space collapsed. */
export function shadowText(host: Element): string { return ((host as unknown as { root: ShadowRoot }).root.textContent ?? "").replace(/\s+/g, " ").trim(); }
/** Collects the events of one type sent from an element. */
export function record(el: EventTarget, type: string): Event[] {
  const seen: Event[] = [];
  el.addEventListener(type, e => { seen.push(e); });
  return seen;
}
/** The text that the emulated clipboard holds, and a way to make writing to it fail like a browser that refuses permission. */
export const clipboard = {
  get text(): string { return (navigator.clipboard as unknown as { _text: string })._text; },
  set fail(on: boolean) { (navigator.clipboard as unknown as { _fail: boolean })._fail = on; },
};
