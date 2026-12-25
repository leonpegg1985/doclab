#!/usr/bin/env node
// Packages every folder in src/extensions/ into dist/extensions/<id>.zip, ready for "Install from zip…".
// Files are zipped as they are (extensions can import their own files).
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { writeZip } from "../src/app/core/zip.js";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SRC = join(ROOT, "src", "extensions"), OUT = join(ROOT, "dist", "extensions");
const files = dir => readdirSync(dir).flatMap(f => { const p = join(dir, f); return statSync(p).isDirectory() ? files(p) : /\.test\.js$/.test(f) ? [] : [p]; });   // unit tests stay out of the packages

mkdirSync(OUT, { recursive: true });
for (const id of readdirSync(SRC).filter(d => statSync(join(SRC, d)).isDirectory())) {
  const dir = join(SRC, id);
  const entries = files(dir).map(p => [relative(dir, p).split("\\").join("/"), readFileSync(p)]).sort(([a], [b]) => a.localeCompare(b));
  if (!entries.some(([name]) => name === "manifest.json")) throw new Error(`${id}: manifest.json is missing`);
  writeFileSync(join(OUT, id + ".zip"), writeZip(entries));
  console.log(`built dist/extensions/${id}.zip`);
}
