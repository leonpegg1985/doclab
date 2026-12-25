// Module hooks for the unit tests (see register.mjs).
//   resolve: "../element" and "./keys" find element/index.ts and keys.ts, like the bundler does
//   load:    "./x.html?raw" and "./x.css?raw" become modules whose default export is the file's text; .ts files are turned into JavaScript
// TypeScript is the project's own (the "typescript" package), so this works on every Node version that has module.register (20.6 and later), with or without
// Node's built-in type stripping.
import { existsSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const EXTENSIONS = [".ts", ".js", ".mjs"];
const isFile = path => existsSync(path) && statSync(path).isFile();
const isDirectory = path => existsSync(path) && statSync(path).isDirectory();

export async function resolve(specifier, context, next) {
  if (!/^\.\.?\//.test(specifier) || !context.parentURL?.startsWith("file:")) return next(specifier, context);
  const [bare, query] = specifier.split("?");
  const base = fileURLToPath(new URL(bare, context.parentURL));
  const found = isFile(base) ? base
    : EXTENSIONS.map(ext => base + ext).find(isFile) ?? (isDirectory(base) ? EXTENSIONS.map(ext => `${base}/index${ext}`).find(isFile) : undefined);
  if (!found) return next(specifier, context);
  const url = pathToFileURL(found).href + (query ? `?${query}` : "");
  return { url, shortCircuit: true, format: found.endsWith(".ts") || query === "raw" ? undefined : undefined };
}

export async function load(url, context, next) {
  const [file, query] = url.split("?");
  if (query === "raw") {
    const text = readFileSync(fileURLToPath(file), "utf8");
    return { format: "module", source: `export default ${JSON.stringify(text)};`, shortCircuit: true };
  }
  if (file.endsWith(".ts") && !file.endsWith(".d.ts")) {
    const source = readFileSync(fileURLToPath(file), "utf8");
    const { outputText } = ts.transpileModule(source, {
      fileName: fileURLToPath(file),
      compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.ESNext, verbatimModuleSyntax: true, sourceMap: false, inlineSourceMap: true, inlineSources: true },
    });
    return { format: "module", source: outputText, shortCircuit: true };
  }
  return next(url, context);
}
