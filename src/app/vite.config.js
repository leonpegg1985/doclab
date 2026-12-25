import { defineConfig } from "vite";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { doclabServiceWorker } from "../../scripts/vite-service-worker.js";

const appRoot = dirname(fileURLToPath(import.meta.url));   // this folder: index.html, main.js and the modules
const repoRoot = join(appRoot, "..", "..");

export default defineConfig({
  root: appRoot,
  base: "./",                          // relative URLs, so the build works from any folder or sub-path
  publicDir: join(appRoot, "public"),  // copied as-is: icon.svg, manifest.webmanifest (and models/, vendor/ if you keep local copies there)
  build: {
    outDir: join(repoRoot, "dist"),    // the bundled app, at the root of the project
    emptyOutDir: true,
  },
  worker: { format: "es" },            // the inference worker is an ES module that imports from a CDN
  plugins: [doclabServiceWorker({ appRoot })],   // writes dist/sw.js with the hashed file names (no PWA plugin)
  server: { port: 3000, fs: { allow: [repoRoot] } },   // the dev server may also serve @doclab/lib-ui, which lives in src/ui
});
