import { DlElement } from "../element";
import { radialLayout } from "./layout";
import type { GraphEdge, GraphNode, Point } from "./layout";
import "../icon-button";
import html from "./graph.html?raw";
import css from "./graph.css?raw";

export type { GraphEdge, GraphNode, Point } from "./layout";
export { radialLayout } from "./layout";
export interface EdgeStyle { color: string; dash?: number[] }

const DEFAULT_EDGES: Record<string, EdgeStyle> = { similar: { color: "#3a4a66", dash: [4, 4] }, "part of": { color: "#4a6a4a" } };
const EDGE_FALLBACK: EdgeStyle = { color: "#3a4150" };
const LABEL_MAX = 24;

/**
 * <dl-graph focus="d:intro" style="height: 320px"></dl-graph>   graph.nodes = [{ id, label, type }]; graph.edges = [{ a, b, kind }]
 * A small node-and-link picture drawn on a canvas, for showing the neighbourhood of one page or concept. The focus node (the one in the `focus` attribute, else the first)
 * is drawn larger with a ring and, unless you give positions, placed in the middle with the others around it. Hovering a node shows a pointer cursor and its full name;
 * clicking it sends dl-node-select. A hidden list of buttons mirrors the nodes so the graph works with the keyboard and screen readers (Tab to a node, Enter to choose it).
 * The view can be moved and zoomed: drag to pan, turn the mouse wheel to zoom around the pointer, double-click (or the ⟲ button) to reset; +, − and 0 work from the node buttons.
 * Attributes no-zoom (a fixed view) and no-controls (hide the three buttons) turn this off. Property: view ({ k, x, y }); methods zoomBy(factor), resetView(); event dl-view with the new view.
 * Properties: size (the drawing area, { w, h } in pixels, measured now: use it to lay the nodes out yourself), nodes, edges, positions (a Map or an object of id to {x, y} in pixels, when you do your own layout), nodeColors (type to colour; "doc" accent and anything else amber by default),
 * edgeStyles (edge kind to { color, dash }). Attributes: focus, label (accessible name). Methods: redraw().
 * Events: dl-node-select with { id, node }. CSS custom properties: --dl-graph-height (default 300px). Parts: graph, canvas, nodes.
 */
export class DlGraph extends DlElement {
  static override tag = "dl-graph";
  static override html = html;
  static override css = css;
  static override observed = ["focus", "label", "no-zoom"] as const;

  #nodes: readonly GraphNode[] = [];
  #edges: readonly GraphEdge[] = [];
  #positions: Map<string, Point> | null = null;
  #auto = new Map<string, Point>();
  #colors: Record<string, string> = {};
  #edgeStyles: Record<string, EdgeStyle> = {};
  #hot: string | null = null;           // the node under the pointer or with keyboard focus
  #size = { w: 0, h: 0 };
  #observer: ResizeObserver | null = null;
  #view = { k: 1, x: 0, y: 0 };
  #pan: { sx: number; sy: number; vx: number; vy: number; moved: boolean } | null = null;
  #suppress = false;        // a drag just ended, so the click that follows it is not a choice

  get nodes(): readonly GraphNode[] { return this.#nodes; }
  set nodes(list: readonly GraphNode[]) { this.#nodes = [...list]; this.#changed(); }
  get edges(): readonly GraphEdge[] { return this.#edges; }
  set edges(list: readonly GraphEdge[]) { this.#edges = [...list]; this.#draw(); }
  set positions(value: Map<string, Point> | Record<string, Point> | null) {
    this.#positions = value === null ? null : value instanceof Map ? new Map(value) : new Map(Object.entries(value));
    this.#draw();
  }
  set nodeColors(value: Record<string, string>) { this.#colors = { ...value }; this.#draw(); }
  set edgeStyles(value: Record<string, EdgeStyle>) { this.#edgeStyles = { ...value }; this.#draw(); }
  /** The id of the focus node. */
  get focusId(): string { return this.str("focus") || this.#nodes[0]?.id || ""; }
  set focusId(id: string) { this.setStr("focus", id); }
  redraw(): void { this.#draw(); }
  get size(): { w: number; h: number } { return this.rendered ? { w: this.#canvas.clientWidth, h: this.#canvas.clientHeight } : { w: 0, h: 0 }; }
  /** The current pan and zoom: scale k, and the offset in pixels. */
  get view(): { k: number; x: number; y: number } { return { ...this.#view }; }
  /** Zooms around the middle of the picture (factor 2 doubles the size). */
  zoomBy(factor: number): void { const c = this.#canvas; this.#zoomAt(c.clientWidth / 2, c.clientHeight / 2, factor); }
  /** Back to the starting view. */
  resetView(): void { this.#view = { k: 1, x: 0, y: 0 }; this.#viewChanged(); }

  get #canvas(): HTMLCanvasElement { return this.$<HTMLCanvasElement>("canvas"); }

  override ready(): void {
    const canvas = this.#canvas;
    canvas.addEventListener("pointerdown", event => {
      if (this.bool("no-zoom") || event.button !== 0) return;
      canvas.setPointerCapture(event.pointerId);
      this.#pan = { sx: event.clientX, sy: event.clientY, vx: this.#view.x, vy: this.#view.y, moved: false };
    });
    canvas.addEventListener("pointerup", event => {
      if (!this.#pan) return;
      if (this.#pan.moved) { this.#suppress = true; window.setTimeout(() => { this.#suppress = false; }, 0); }
      this.#pan = null;
      canvas.releasePointerCapture?.(event.pointerId);
      canvas.style.cursor = "";
    });
    canvas.addEventListener("wheel", event => {
      if (this.bool("no-zoom")) return;
      event.preventDefault();
      const rect = canvas.getBoundingClientRect();
      this.#zoomAt(event.clientX - rect.left, event.clientY - rect.top, Math.exp(-event.deltaY * (event.deltaMode === 1 ? 0.05 : 0.0015)));
    }, { passive: false });
    canvas.addEventListener("dblclick", () => { if (!this.bool("no-zoom")) this.resetView(); });
    this.$(".zin").addEventListener("click", () => this.zoomBy(1.25));
    this.$(".zout").addEventListener("click", () => this.zoomBy(1 / 1.25));
    this.$(".zreset").addEventListener("click", () => this.resetView());
    this.addEventListener("keydown", event => {
      if (this.bool("no-zoom") || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key === "+" || event.key === "=") this.zoomBy(1.25); else if (event.key === "-") this.zoomBy(1 / 1.25); else if (event.key === "0") this.resetView(); else return;
      event.preventDefault();
    });
    canvas.addEventListener("pointermove", event => {
      const pan = this.#pan;
      if (pan) {
        const dx = event.clientX - pan.sx, dy = event.clientY - pan.sy;
        if (!pan.moved && Math.hypot(dx, dy) > 3) { pan.moved = true; canvas.style.cursor = "grabbing"; }
        if (pan.moved) { this.#view.x = pan.vx + dx; this.#view.y = pan.vy + dy; this.#viewChanged(); }
        return;
      }
      const hit = this.#hit(event);
      if (hit?.id !== this.#hot) { this.#hot = hit?.id ?? null; this.#draw(); }
      canvas.style.cursor = hit ? "pointer" : "";
      canvas.title = hit?.label ?? "";
    });
    canvas.addEventListener("pointerleave", () => { this.#hot = null; canvas.style.cursor = ""; canvas.title = ""; this.#draw(); });
    canvas.addEventListener("click", event => { if (this.#suppress) return; const hit = this.#hit(event); if (hit) this.#select(hit); });
    this.$(".nodes").addEventListener("click", event => {
      const id = (event.target as HTMLElement).closest("button")?.dataset["id"];
      const node = this.#nodes.find(n => n.id === id);
      if (node) this.#select(node);
    });
    this.$(".nodes").addEventListener("focusin", event => { this.#hot = (event.target as HTMLElement).dataset["id"] ?? null; this.#draw(); });
    this.$(".nodes").addEventListener("focusout", () => { this.#hot = null; this.#draw(); });
  }
  override connected(): void {
    this.#observer = new ResizeObserver(() => this.#draw());
    this.#observer.observe(this.#canvas);
  }
  override disconnected(): void { this.#observer?.disconnect(); this.#observer = null; }
  override update(): void {
    this.$(".nodes").setAttribute("aria-label", this.str("label", "Graph nodes"));
    this.#list();
    this.#draw();
  }

  #changed(): void {
    if (!this.rendered) return;
    this.#list();
    this.#draw();
  }

  #zoomAt(mx: number, my: number, factor: number): void {
    const v = this.#view, k = Math.min(4, Math.max(0.4, v.k * factor)), ratio = k / v.k;
    v.x = mx - (mx - v.x) * ratio;
    v.y = my - (my - v.y) * ratio;
    v.k = k;
    this.#viewChanged();
  }
  #viewChanged(): void {
    this.#draw();
    this.emit("dl-view", { ...this.#view });
  }

  #select(node: GraphNode): void { this.emit("dl-node-select", { id: node.id, node }); }

  #list(): void {
    const focus = this.focusId;
    this.$(".nodes").replaceChildren(...this.#nodes.map(node => {
      const li = document.createElement("li"), b = document.createElement("button");
      b.type = "button"; b.dataset["id"] = node.id; b.textContent = node.label;
      if (node.id === focus) b.setAttribute("aria-current", "true");
      li.append(b);
      return li;
    }));
  }

  /** Where a node is on the screen: its place in the picture, moved and zoomed by the view. */
  #pos(id: string): Point | undefined {
    const p = this.#positions?.get(id) ?? this.#auto.get(id), v = this.#view;
    return p && { x: p.x * v.k + v.x, y: p.y * v.k + v.y };
  }
  #radius(node: GraphNode): number { return node.id === this.focusId ? 9 : 6; }

  #hit(event: PointerEvent | MouseEvent): GraphNode | undefined {
    const rect = this.#canvas.getBoundingClientRect(), x = event.clientX - rect.left, y = event.clientY - rect.top;
    let best: GraphNode | undefined, bestD = Infinity;
    for (const node of this.#nodes) {
      const p = this.#pos(node.id);
      if (!p) continue;
      const d = Math.hypot(p.x - x, p.y - y);
      if (d <= this.#radius(node) + 6 && d < bestD) { best = node; bestD = d; }
    }
    return best;
  }

  #draw(): void {
    if (!this.rendered) return;
    const canvas = this.#canvas, dpr = devicePixelRatio || 1, w = canvas.clientWidth, h = canvas.clientHeight;
    if (!w || !h) return;
    if (this.#size.w !== w || this.#size.h !== h || !this.#auto.size) { this.#size = { w, h }; }
    this.#auto = radialLayout(this.#nodes.slice().sort((a, b) => (a.id === this.focusId ? -1 : b.id === this.focusId ? 1 : 0)), w, h);
    canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    const g = canvas.getContext("2d");
    if (!g) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, h);
    const css = getComputedStyle(this), accent = css.getPropertyValue("--dl-accent").trim() || "#6ea8ff", warn = css.getPropertyValue("--dl-warn").trim() || "#e0b341", fg = css.getPropertyValue("--dl-fg").trim() || "#e6e8ee";
    g.lineWidth = 1;
    for (const e of this.#edges) {
      const a = this.#pos(e.a), b = this.#pos(e.b);
      if (!a || !b) continue;
      const style = this.#edgeStyles[e.kind ?? ""] ?? DEFAULT_EDGES[e.kind ?? ""] ?? EDGE_FALLBACK;
      g.strokeStyle = style.color;
      g.setLineDash(style.dash ?? []);
      g.beginPath(); g.moveTo(a.x, a.y); g.lineTo(b.x, b.y); g.stroke();
    }
    g.setLineDash([]);
    g.font = "11px system-ui, sans-serif";
    g.textAlign = "center";
    for (const node of this.#nodes) {
      const p = this.#pos(node.id);
      if (!p) continue;
      const isFocus = node.id === this.focusId, r = this.#radius(node) + (node.id === this.#hot ? 2 : 0);
      g.fillStyle = this.#colors[node.type ?? ""] ?? (node.type === "doc" ? accent : warn);
      g.beginPath(); g.arc(p.x, p.y, r, 0, 2 * Math.PI); g.fill();
      if (isFocus || node.id === this.#hot) { g.strokeStyle = fg; g.lineWidth = 2; g.stroke(); }
      g.fillStyle = fg;
      g.fillText(node.label.length > LABEL_MAX ? `${node.label.slice(0, LABEL_MAX - 1)}…` : node.label, p.x, p.y + r + 12);
    }
  }
}

DlGraph.define();
