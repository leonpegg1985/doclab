export type Side = "top" | "bottom" | "left" | "right";
export type Align = "start" | "center" | "end";

export interface Box { left: number; top: number; width: number; height: number }
export interface Size { width: number; height: number }

export interface PlaceOptions {
  /** Which side of the anchor the popup goes on (default "bottom"). */
  side?: Side;
  /** How it lines up with the anchor along that side: "start" (left or top edges), "center" (default) or "end". */
  align?: Align;
  /** Space between the anchor and the popup (default 6). */
  gap?: number;
  /** The least space kept free at the window's edges (default 8). */
  margin?: number;
  /** Move to the opposite side when the preferred one has no room and the opposite one has (default true). */
  flip?: boolean;
}
export interface Placed { x: number; y: number; side: Side }

const OPPOSITE: Record<Side, Side> = { top: "bottom", bottom: "top", left: "right", right: "left" };

/**
 * Works out where a popup of `size` goes next to `anchor` (all in window coordinates): on the preferred side, or the opposite side when only that one has room,
 * lined up as asked and kept inside the window. Returns the popup's top left corner and the side it ended on. A pure function: nothing is measured or changed.
 */
export function computePlacement(anchor: Box, size: Size, viewport: Size, options: PlaceOptions = {}): Placed {
  const gap = options.gap ?? 6, margin = options.margin ?? 8, align = options.align ?? "center";
  let side = options.side ?? "bottom";
  const room: Record<Side, number> = {
    top: anchor.top - margin,
    bottom: viewport.height - (anchor.top + anchor.height) - margin,
    left: anchor.left - margin,
    right: viewport.width - (anchor.left + anchor.width) - margin,
  };
  const need = (s: Side): number => (s === "top" || s === "bottom" ? size.height : size.width) + gap;
  if ((options.flip ?? true) && room[side] < need(side) && room[OPPOSITE[side]] >= need(OPPOSITE[side])) side = OPPOSITE[side];
  let x: number, y: number;
  if (side === "top" || side === "bottom") {
    x = align === "start" ? anchor.left : align === "end" ? anchor.left + anchor.width - size.width : anchor.left + anchor.width / 2 - size.width / 2;
    y = side === "top" ? anchor.top - size.height - gap : anchor.top + anchor.height + gap;
  } else {
    y = align === "start" ? anchor.top : align === "end" ? anchor.top + anchor.height - size.height : anchor.top + anchor.height / 2 - size.height / 2;
    x = side === "left" ? anchor.left - size.width - gap : anchor.left + anchor.width + gap;
  }
  const clamp = (v: number, span: number, total: number): number => Math.min(Math.max(v, margin), Math.max(margin, total - span - margin));
  return { x: clamp(x, size.width, viewport.width), y: clamp(y, size.height, viewport.height), side };
}

/**
 * Puts a popup (position: fixed) next to an anchor element or box. Measures the popup and the window, sets the popup's left and top, and records the side
 * it ended on in its data-side attribute. The popup must be showing so that it has a size.
 */
export function placePopup(popup: HTMLElement, anchor: Element | Box, options: PlaceOptions = {}): Placed {
  const box = anchor instanceof Element ? anchor.getBoundingClientRect() : anchor;
  const placed = computePlacement(box, { width: popup.offsetWidth, height: popup.offsetHeight }, { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }, options);
  popup.style.left = `${placed.x}px`;
  popup.style.top = `${placed.y}px`;
  popup.style.right = "";
  popup.style.bottom = "";
  popup.dataset["side"] = placed.side;
  return placed;
}
