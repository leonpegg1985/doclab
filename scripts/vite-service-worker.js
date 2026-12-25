
// A small Vite plugin (not vite-plugin-pwa): after the bundle is built it writes the service worker to the output folder
// with the bundle's file names filled into its SHELL list, and copies the service worker's helper scripts next to it.
import { readFileSync } from "node:fs";
import { join } from "node:path";

export const STATIC_SHELL = ["./", "./index.html", "./manifest.webmanifest", "./icon.svg"];
const SHELL_RE = /const SHELL = \[[\s\S]*?\];/;

// Names of the files in the bundle -> the list the service worker caches for offline use
export function shellFor(fileNames) {
  const files = fileNames.filter(f => !f.endsWith(".map") && f !== "sw.js" && !f.startsWith("sw/")).map(f => "./" + f);
  return [...new Set([...STATIC_SHELL, ...files])];
}

export function injectShell(swSource, shell) {
  if (!SHELL_RE.test(swSource)) throw new Error("sw.js has no `const SHELL = [...];` list to fill in.");
  return swSource.replace(SHELL_RE, () => `const SHELL = ${JSON.stringify(shell, null, 2)};`);
}

export function doclabServiceWorker({ appRoot, helpers = ["sw/vendor.js", "sw/models.js"] }) {
  return {
    name: "doclab-service-worker",
    apply: "build",
    generateBundle(_options, bundle) {
      this.emitFile({ type: "asset", fileName: "sw.js", source: injectShell(readFileSync(join(appRoot, "sw.js"), "utf8"), shellFor(Object.keys(bundle))) });
      for (const f of helpers) this.emitFile({ type: "asset", fileName: f, source: readFileSync(join(appRoot, f), "utf8") });
    },
  };
}
