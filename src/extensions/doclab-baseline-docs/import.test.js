// The Baseline source and processor run through the importer's own pipeline, with the network replaced by a stand-in.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createImporter } from "../doclab-importer/api.js";
import { activate, loadData, resolveVersion } from "./index.js";
import { parseDoc } from "../../app/docs/meta.js";

const data = {
  browsers: { chrome: { name: "Chrome", releases: [{ version: "57", date: "2017-03-09" }] } },
  groups: { css: { name: "CSS" } },
  snapshots: {},
  features: {
    grid: { kind: "feature", name: "Grid", description: "Layout.", group: "css", compat_features: ["css.properties.grid"], status: { baseline: "high", baseline_low_date: "2017-10-17", baseline_high_date: "2020-04-17", support: { chrome: "57" } } },
    balance: { kind: "feature", name: "Balance", description: "Text.", group: "css", status: { baseline: "low", baseline_low_date: "2025-01-10", support: { chrome: "114" } } },
  },
};
const fakeFetch = (log = []) => async url => {
  log.push(url);
  if (url.endsWith("/package.json")) return Response.json({ version: "3.14.0" });
  if (url.endsWith("/data.json")) return Response.json(data);
  return new Response("", { status: 404 });
};

function setup(log) {
  const importer = createImporter();
  globalThis.DocLabImporter = importer;
  activate({ id: "doclab-baseline-docs", on() {}, net: { fetch: fakeFetch(log) } });
  delete globalThis.DocLabImporter;
  return importer;
}
const store = saved => ({ existing: async () => new Map(), owned: async () => [], saveMany: async recs => { saved.push(...recs); }, remove: async () => {} });

test("the extension registers a source, a processor and a preset", () => {
  const importer = setup();
  assert.equal(importer.source("baseline").label, "Web platform Baseline");
  assert.equal(importer.processor("baseline").defaultGroup, "Web platform (Baseline)");
  assert.deepEqual(importer.presets().map(p => p.id), ["baseline-web-platform"]);
  assert.equal(importer.suggest({ source: "baseline" })[0].processor.id, "baseline");
});

test("an import downloads the newest data and saves the pages with links between them", async () => {
  const log = [], saved = [];
  const importer = setup(log);
  const result = await importer.run({ sourceId: "baseline", processors: ["baseline"], store: store(saved), importId: "b1" });
  assert.deepEqual(log, ["https://cdn.jsdelivr.net/npm/web-features@latest/package.json", "https://cdn.jsdelivr.net/npm/web-features@3.14.0/data.json"]);
  assert.equal(result.added, 6);
  assert.equal(result.info.label, "Baseline (web-features 3.14.0)");
  assert.deepEqual(saved.map(r => r.name).sort(), ["Baseline/Features/balance", "Baseline/Features/grid", "Baseline/Groups/css", "Baseline/Newly available", "Baseline/Overview", "Baseline/Widely available"]);
  assert.ok(saved.every(r => r.group === "Web platform (Baseline)"));
  const overview = saved.find(r => r.name === "Baseline/Overview");
  assert.match(overview.text, /\[Widely available\]\(#doc:Baseline%2FWidely%20available\)/);
  assert.match(overview.text, /\[CSS\]\(#doc:Baseline%2FGroups%2Fcss\)/);
  const grid = parseDoc(saved.find(r => r.name === "Baseline/Features/grid").text);
  assert.equal(grid.kind, "codeblock");
  assert.equal(grid.meta.type, "web-feature");
  assert.equal(grid.meta.library, "Web platform");
  assert.equal(grid.meta.baseline, "widely-available");
  assert.match(grid.body, /\[CSS\]\(#doc:Baseline%2FGroups%2Fcss\)/);
});

test("a chosen version is used, and the per-feature pages can be switched off", async () => {
  const log = [], saved = [];
  const importer = setup(log);
  await importer.run({ sourceId: "baseline", cfg: { version: "3.14.0", featurePages: false }, processors: ["baseline"], store: store(saved), importId: "b2" });
  assert.match(log[0], /web-features@3\.14\.0\/package\.json$/);
  assert.equal(saved.some(r => r.name.startsWith("Baseline/Features/")), false);
  assert.ok(saved.some(r => r.name === "Baseline/Overview"));
});

test("a bad version or a failed download gives a message the user can read", async () => {
  const ctx = { fetch: async () => new Response("", { status: 404 }) };
  await assert.rejects(resolveVersion("1.0 beta", ctx), /isn't a version of web-features/);
  await assert.rejects(resolveVersion("99.0.0", ctx), /Could not find web-features 99\.0\.0 \(404\)/);
  await assert.rejects(loadData("3.14.0", ctx), /Could not download the Baseline data \(404\)/);
  await assert.rejects(loadData("3.14.0", { fetch: async () => Response.json({ nope: 1 }) }), /not in the expected format/);
});
