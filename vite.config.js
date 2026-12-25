import { defineConfig } from "vite";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { doclabServiceWorker } from "./scripts/vite-service-worker.js";

const root = dirname(fileURLToPath(import.meta.url));
const appRoot = join(root, "src", "app");

export default defineConfig({
  root: appRoot,                       // index.html, main.js and the modules live here
  base: "./",                          // relative URLs, so the build works from any folder or sub-path
  publicDir: join(appRoot, "public"),  // copied as-is: icon.svg, manifest.webmanifest (and models/, vendor/ if you keep local copies there)
  build: {
    outDir: join(root, "dist"),        // the bundled app
    emptyOutDir: true,
  },
  worker: { format: "es" },            // the inference worker is an ES module that imports from a CDN
  plugins: [doclabServiceWorker({ appRoot })],   // writes dist/sw.js with the hashed file names (no PWA plugin)
  server: { port: 8080 },
});
