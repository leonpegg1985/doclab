import { test } from "node:test";
import assert from "node:assert/strict";
import { renderCoverage, renderTests, summarize, testGroup } from "./test-report.js";

const raw = {
  node: "v20.0.0",
  tests: [
    { file: "src/app/core/hooks.test.js", name: "emit works", status: "pass", ms: 2.5 },
    { file: "src/app/core/hooks.test.js", name: "filter | drops", status: "pass", ms: 1 },
    { file: "src/ui/tabs/tabs.test.ts", name: "tabs open", status: "fail", ms: 30, error: "Expected 'a' to equal 'b'" },
    { file: "src/ui/testing/dom.test.ts", name: "parses", status: "skip", ms: 0 },
  ],
  coverage: [
    { path: "src/app/core/hooks.js", lines: [100, 90], branches: [20, 10], functions: [10, 9], uncoveredLines: [5, 6, 7, 20], uncoveredFunctions: [{ name: "off", line: 5 }] },
    { path: "src/ui/tabs/index.ts", lines: [50, 50], branches: [4, 4], functions: [5, 5], uncoveredLines: [], uncoveredFunctions: [] },
    { path: "src/ui/testing/dom/nodes.ts", lines: [999, 999], branches: [0, 0], functions: [1, 1], uncoveredLines: [], uncoveredFunctions: [] },
  ],
};
const sources = ["src/app/core/hooks.js", "src/ui/tabs/index.ts", "src/app/boot.js"];

test("testGroup sorts test files into areas", () => {
  assert.equal(testGroup("src/app/chat/chats.test.js"), "Application");
  assert.equal(testGroup("src/ui/tabs/tabs.test.ts"), "UI library");
  assert.equal(testGroup("src/ui/testing/dom.test.ts"), "DOM emulator");
  assert.equal(testGroup("scripts/test-report.test.js"), "Scripts");
});

test("summarize counts tests and measures only the source files", () => {
  const d = summarize(raw, sources, () => 42);
  assert.deepEqual([d.tests.total, d.tests.pass, d.tests.fail, d.tests.skip, d.tests.files], [4, 2, 1, 1, 3]);
  assert.equal(d.tests.slowest[0].name, "tabs open");
  assert.equal(d.tests.failures.length, 1);
  assert.deepEqual(d.coverage.totals.lines, [150, 140]);
  assert.deepEqual(d.coverage.files.map(f => f.path), ["src/app/core/hooks.js", "src/ui/tabs/index.ts"]);
  assert.deepEqual(d.coverage.notLoaded, [{ path: "src/app/boot.js", group: "Application", area: "(root)", lines: 42 }]);
});

test("renderTests writes the summary, the failures and a table per file", () => {
  const md = renderTests(summarize(raw, sources), { date: "2026-12-25", wallMs: 12345 });
  assert.match(md, /\*\*4 tests\*\* in 3 files: \*\*2 passed\*\*, 1 failed, 1 skipped\./);
  assert.match(md, /\| UI library \| 1 \| 1 \| 0 \| 1 \| 0 \|/);
  assert.match(md, /## Failures[\s\S]*tabs open[\s\S]*Expected 'a' to equal 'b'/);
  assert.match(md, /\| ✅ \| filter \\\| drops \| 1\.0 ms \|/);
  assert.match(md, /whole run 12\.3 s/);
});

test("renderCoverage writes totals, areas, uncovered functions and the files no test loads", () => {
  const md = renderCoverage(summarize(raw, sources, () => 42), { date: "2026-12-25", partial: false });
  assert.match(md, /\| Lines \| 140 \| 150 \| \*\*93\.3%\*\* \|/);
  assert.match(md, /\| `src\/app\/core\/hooks\.js` \| 90\.0% \| 50\.0% \| 90\.0% \| 1 \|/);
  assert.match(md, /- `off` \(line 5\)/);
  assert.match(md, /Lines not run: 5–7, 20/);
  assert.match(md, /\| `src\/app\/boot\.js` \| Application · \(root\) \| 42 \|/);
  assert.doesNotMatch(md, /nodes\.ts/);
});

test("a partial run says so and does not list unloaded files", () => {
  const md = renderCoverage(summarize(raw, sources), { date: "2026-12-25", partial: true });
  assert.match(md, /Only some tests were run/);
  assert.match(md, /Not shown: only some tests were run/);
});
