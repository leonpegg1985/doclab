import { test } from "node:test";
import assert from "node:assert/strict";
import { radialLayout } from "./layout.ts";

const nodes = (n: number) => Array.from({ length: n }, (_, i) => ({ id: `n${i}`, label: `n${i}` }));

test("an empty graph has no positions and a single node is in the middle", () => {
  assert.equal(radialLayout([], 400, 300).size, 0);
  assert.deepEqual(radialLayout(nodes(1), 400, 300).get("n0"), { x: 200, y: 150 });
});

test("the first node is in the middle and the rest are on the first ring", () => {
  const l = radialLayout(nodes(5), 400, 300, 40);
  assert.deepEqual(l.get("n0"), { x: 200, y: 150 });
  const top = l.get("n1")!;
  assert.ok(Math.abs(top.x - 200) < 1e-9 && Math.abs(top.y - 40) < 1e-9, "the first of the ring is straight up");
});

test("everything fits inside the margins, with no two nodes in the same place", () => {
  const l = radialLayout(nodes(45), 400, 300, 40);
  assert.equal(l.size, 45);
  const points = [...l.values()];
  assert.ok(points.every(p => p.x >= 39.999 && p.x <= 360.001 && p.y >= 39.999 && p.y <= 260.001));
  assert.equal(new Set(points.map(p => `${p.x.toFixed(3)},${p.y.toFixed(3)}`)).size, 45);
});

test("more than ten nodes go on further rings", () => {
  const l = radialLayout(nodes(21), 400, 400, 40);
  const dist = (id: string) => { const p = l.get(id)!; return Math.hypot(p.x - 200, p.y - 200); };
  assert.ok(dist("n1") < dist("n11") && dist("n11") < dist("n20") + 1e-9);
});
