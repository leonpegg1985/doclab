export interface GraphNode { id: string; label: string; type?: string }
export interface GraphEdge { a: string; b: string; kind?: string }
export interface Point { x: number; y: number }

/**
 * Places the first node in the middle and the others on ellipses around it, ten to a ring, so that everything fits in width x height with `margin` to spare.
 * Used when the app gives no positions of its own.
 */
export function radialLayout(nodes: readonly GraphNode[], width: number, height: number, margin = 44): Map<string, Point> {
  const out = new Map<string, Point>(), cx = width / 2, cy = height / 2;
  const first = nodes[0];
  if (!first) return out;
  out.set(first.id, { x: cx, y: cy });
  const rest = nodes.slice(1), perRing = 10, rings = Math.ceil(rest.length / perRing);
  const rx = Math.max(10, width / 2 - margin), ry = Math.max(10, height / 2 - margin);
  for (let ring = 1; ring <= rings; ring++) {
    const chunk = rest.slice((ring - 1) * perRing, ring * perRing), f = ring / rings;
    chunk.forEach((node, i) => {
      const angle = -Math.PI / 2 + ((2 * Math.PI) / chunk.length) * i + (ring % 2 ? 0 : Math.PI / chunk.length);
      out.set(node.id, { x: cx + Math.cos(angle) * rx * f, y: cy + Math.sin(angle) * ry * f });
    });
  }
  return out;
}
