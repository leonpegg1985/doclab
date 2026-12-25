// Finds the project's files for the scripts: the unit tests to run, and the source files that are documented and measured.
import { readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

/** The project root (the folder that holds `package.json`). */
export const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

const SKIP_DIRS = new Set(["node_modules", "dist", ".git", "public", "coverage"]);

/**
 * Every file under a folder, depth first, in name order, leaving out `node_modules`, `dist`, `public` and similar folders.
 * @param {string} dir An absolute folder path.
 * @returns {Generator<string>} Absolute file paths.
 */
export function* walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    if (SKIP_DIRS.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* walk(path);
    else yield path;
  }
}

const rel = path => relative(root, path).split("\\").join("/");

/**
 * The unit test files (`*.test.js`, `*.test.mjs`, `*.test.ts`) of the project.
 * @param {string[]} [filters] When given, only files whose path contains one of these texts.
 * @returns {string[]} Paths relative to the root, with `/` separators, sorted.
 * @example
 * testFiles(["src/ui/tabs"]);   // ["src/ui/tabs/tabs.test.ts"]
 */
export function testFiles(filters = []) {
  return [...walk(root)].map(rel).filter(f => /\.test\.(js|mjs|ts)$/.test(f)).filter(f => !filters.length || filters.some(x => f.includes(x))).sort();
}

/**
 * The source files that are documented and measured: the app's JavaScript (`src/app`), the extensions' JavaScript (`src/extensions`) and the UI library's TypeScript
 * (`src/ui`). Tests, the DOM emulator (`src/ui/testing`) and type declaration files are left out.
 * @returns {string[]} Paths relative to the root, with `/` separators, sorted.
 */
export function sourceFiles() {
  return [...walk(root)].map(rel).filter(f => {
    if (/\.test\.(js|mjs|ts)$/.test(f) || f.endsWith(".d.ts") || f.includes("/testing/")) return false;
    return (/^src\/(app|extensions)\/.*\.js$/.test(f) || /^src\/ui\/.*\.ts$/.test(f));
  }).sort();
}

/**
 * The part of the project a source file belongs to, for grouping in reports.
 * @param {string} path A path from `sourceFiles()`.
 * @returns {{ group: "Application" | "Extensions" | "UI library", area: string }} `area` is the folder inside the group (`"core"`, `"chat"`, `"tabs"` …) or `"(root)"`.
 * @example
 * areaOf("src/app/core/hooks.js");   // { group: "Application", area: "core" }
 */
export function areaOf(path) {
  const parts = path.split("/");
  if (parts[1] === "app") return { group: "Application", area: parts.length > 3 ? parts[2] : "(root)" };
  if (parts[1] === "extensions") return { group: "Extensions", area: parts[2] };
  return { group: "UI library", area: parts.length > 3 ? parts[2] : "(root)" };
}
