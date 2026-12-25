// node --import ./src/ui/testing/register.mjs --test
// Lets Node run the library's TypeScript the way the bundler does: imports without an extension or pointing at a folder, "?raw" text files, and .ts files.
import { register } from "node:module";

register("./loader.mjs", import.meta.url);
