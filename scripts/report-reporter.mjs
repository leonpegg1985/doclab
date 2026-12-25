// A test reporter for `node --test` that saves what the report needs as JSON (the file named in DOCLAB_REPORT_JSON): every test with its result and time,
// and the coverage of every file. Used by scripts/test-report.js; it prints nothing itself.
import { writeFileSync } from "node:fs";
import { relative } from "node:path";

export default async function* (source) {
  const cwd = process.cwd(), rel = p => relative(cwd, p).split("\\").join("/");
  const out = { tests: [], coverage: [], node: process.version };
  for await (const ev of source) {
    const d = ev.data;
    if ((ev.type === "test:pass" || ev.type === "test:fail") && d.details?.type !== "suite") {
      const err = d.details?.error;
      out.tests.push({
        file: d.file ? rel(d.file) : "", name: d.name, nesting: d.nesting, status: ev.type === "test:fail" ? "fail" : d.skip ? "skip" : d.todo ? "todo" : "pass",
        ms: Math.round((d.details?.duration_ms ?? 0) * 100) / 100,
        error: err ? String(err.cause?.message ?? err.message ?? err).slice(0, 600) : undefined,
      });
    } else if (ev.type === "test:coverage") {
      for (const f of d.summary.files) {
        out.coverage.push({
          path: rel(f.path),
          lines: [f.totalLineCount, f.coveredLineCount], branches: [f.totalBranchCount, f.coveredBranchCount], functions: [f.totalFunctionCount, f.coveredFunctionCount],
          uncoveredLines: f.lines.filter(l => l.count === 0).map(l => l.line),
          uncoveredFunctions: f.functions.filter(x => x.count === 0).map(x => ({ name: x.name || "(anonymous)", line: x.line })),
        });
      }
    }
  }
  const file = process.env.DOCLAB_REPORT_JSON;
  if (file) writeFileSync(file, JSON.stringify(out));
}
