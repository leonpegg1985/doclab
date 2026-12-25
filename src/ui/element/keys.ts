export type Orientation = "vertical" | "horizontal" | "both";

export interface NavigateOptions {
  /** The key that was pressed (KeyboardEvent.key). */
  key: string;
  /** The index that has the focus or highlight now, or -1 when there is none. */
  current: number;
  /** How many items there are. */
  count: number;
  /** Which arrow keys move: "vertical" (Up and Down, the default), "horizontal" (Left and Right) or "both". */
  orientation?: Orientation;
  /** Whether moving past an end goes round to the other end (default true). */
  wrap?: boolean;
  /** How far Page Up and Page Down jump. Without it those keys are not used. */
  page?: number;
  /** Items that cannot be chosen are skipped. */
  isDisabled?: (index: number) => boolean;
}

const FORWARD: Record<Orientation, readonly string[]> = { vertical: ["ArrowDown"], horizontal: ["ArrowRight"], both: ["ArrowDown", "ArrowRight"] };
const BACKWARD: Record<Orientation, readonly string[]> = { vertical: ["ArrowUp"], horizontal: ["ArrowLeft"], both: ["ArrowUp", "ArrowLeft"] };

/**
 * Where the focus or highlight goes when a navigation key is pressed in a list of items: the next or previous enabled item for the arrow keys (going round
 * at the ends when `wrap` is on), the first and last enabled for Home and End, and a jump of `page` for Page Up and Down. Returns the new index (which
 * is `current` when nothing can move), or null when the key is not one this list uses, so the caller can leave it alone.
 */
export function navigate(o: NavigateOptions): number | null {
  const { key, current, count } = o, orientation = o.orientation ?? "vertical", wrap = o.wrap ?? true, disabled = o.isDisabled ?? (() => false);
  const forward = FORWARD[orientation].includes(key), backward = BACKWARD[orientation].includes(key);
  const paged = (o.page ?? 0) > 0 && (key === "PageDown" || key === "PageUp");
  if (!forward && !backward && !paged && key !== "Home" && key !== "End") return null;
  if (count <= 0) return current;
  const first = (): number => { for (let i = 0; i < count; i++) if (!disabled(i)) return i; return current; };
  const last = (): number => { for (let i = count - 1; i >= 0; i--) if (!disabled(i)) return i; return current; };
  if (key === "Home") return first();
  if (key === "End") return last();
  if (paged) {
    const page = o.page!, down = key === "PageDown";
    let i = down ? Math.min(count - 1, Math.max(current, 0) + page) : Math.max(0, current - page);
    const dir = down ? -1 : 1;
    for (; i >= 0 && i < count; i += dir) if (!disabled(i)) return i;
    return current;
  }
  if (current < 0) return forward ? first() : last();
  const dir = forward ? 1 : -1;
  for (let k = 1; k <= count; k++) {
    let i = current + dir * k;
    if (wrap) i = ((i % count) + count) % count; else if (i < 0 || i >= count) return current;
    if (!disabled(i)) return i;
  }
  return current;
}

/** True for a key that types a character (not a shortcut such as Ctrl+C). */
export function isPrintable(event: { key: string; ctrlKey: boolean; metaKey: boolean; altKey: boolean }): boolean {
  return event.key.length === 1 && !event.ctrlKey && !event.metaKey && !event.altKey;
}

/**
 * Type-ahead for menus and lists: typing letters moves to the next item whose label starts with what has been typed in the last `timeout` milliseconds.
 * Pressing the same letter again and again cycles through the items that start with it.
 */
export class TypeAhead {
  readonly timeout: number;
  #typed = "";
  #last = 0;

  constructor(timeout = 700) { this.timeout = timeout; }

  reset(): void { this.#typed = ""; }

  /** The index of the match for the key just typed, or -1. `current` is the item that has the focus now (-1 for none). */
  search(key: string, labels: readonly string[], current: number, now = Date.now()): number {
    if (now - this.#last > this.timeout) this.#typed = "";
    this.#last = now;
    this.#typed += key.toLowerCase();
    const first = this.#typed[0] ?? "", same = [...this.#typed].every(ch => ch === first);
    const prefix = same ? first : this.#typed, from = same ? current + 1 : Math.max(current, 0), n = labels.length;
    for (let k = 0; k < n; k++) {
      const i = (from + k) % n;
      if ((labels[i] ?? "").trim().toLowerCase().startsWith(prefix)) return i;
    }
    return -1;
  }
}
