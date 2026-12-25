// Runs every unit test in the project: the app's tests (.js) and the UI library's (.ts, with the DOM emulator in src/ui/testing).
//   npm test                    all of them
//   npm test -- src/ui/tabs     only the test files whose path contains the text
// The library's TypeScript is loaded through src/ui/testing/register.mjs, so this works on every Node version from 20.6 on, with or without Node's own type stripping.
// For results and coverage written as Markdown, see `npm run report`.
import { spawnSync } from "node:child_process";
import { root, testFiles } from "./lib/files.js";

const files = testFiles(process.argv.slice(2).filter(a => !a.startsWith("-")));
if (!files.length) { console.error("No test files found."); process.exit(1); }
const result = spawnSync(process.execPath, ["--import", "./src/ui/testing/register.mjs", "--test", ...files], { cwd: root, stdio: "inherit" });
process.exit(result.status ?? 1);
