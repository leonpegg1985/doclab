import { test } from "node:test";
import assert from "node:assert/strict";
import { KG_VERSION, normTerm, extractDoc, assemble, rank, expansions, findNodes, relatedTo, contextNote } from "./graph.js";

const pages = [
  ["closures", "---\ntags: [js, web]\n---\n# Closures\nA closure captures variables. See [[Scope]].\n\n## Lexical scope\nlexical scope matters"],
  ["Scope", "# Scope\nScope defines variable visibility. Closures keep scope alive."],
  ["python", "# Python\nPython lists and dicts."],
];
const build = () => assemble(pages.map(([name, text]) => [name, extractDoc(text, name)]));

test("normTerm lowercases and trims", () => assert.equal(normTerm("Running Quickly"), "running quickly"));

test("extractDoc reads the title, headings, tags and wiki links of a page", () => {
  const d = extractDoc(pages[0][1], "closures");
  assert.equal(d.title, "Closures");
  assert.ok(d.headings.length >= 1);
  assert.deepEqual(d.links.map(l => l.t), ["Scope"]);
  assert.ok(d.tags.includes("js"));
});

test("assemble links pages and finds concepts shared between them", async () => {
  const g = await build();
  assert.equal(g.N, 3);
  assert.ok(g.concepts && g.docs);
  assert.deepEqual(relatedTo(g, "Scope").in, ["closures"]);
});

test("rank puts the page a question is about first and leaves unrelated pages out", async () => {
  const g = await build();
  const r = rank(g, "closure scope");
  assert.equal(r[0].name, "Scope");
  assert.ok(r.some(x => x.name === "closures"));
  assert.ok(!r.some(x => x.name === "python"));
});

test("findNodes matches pages and concepts by name", async () => {
  const g = await build();
  assert.ok(findNodes(g, "scop", 5).map(n => n.id).includes("d:Scope"));
});

test("contextNote summarises related pages for the prompt and stays short", async () => {
  const g = await build();
  assert.match(contextNote(g, ["closures"]), /Closures: see also Scope/);
  assert.ok(contextNote(g, ["closures"], 20).length <= 20 + 3);
  assert.deepEqual(expansions(g, "zzzz"), []);
});

test("assemble reports progress through the tick callback", async () => {
  let ticks = 0;
  await assemble(pages.map(([n, t]) => [n, extractDoc(t, n)]), async () => { ticks++; });
  assert.ok(ticks > 0);
  assert.ok(Number.isInteger(KG_VERSION));
});
