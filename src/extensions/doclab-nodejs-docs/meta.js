// The properties of a Node.js documentation page (type, library, api, documentation, tags). No DOM.

/**
 * The properties of a Node.js API page in DocLab's API-page layout, for the importer to write at the top of the page.
 * @param {{ mod: string, title: string, type?: string, sourceLink?: string }} page `mod` is the page's file name without `.md` (`fs`, `child_process`), `type` the page's
 *   `<!--type=…-->` comment (`module`, `global`, `class`, `misc`), `sourceLink` its `<!-- source_link=lib/fs.js -->`.
 * @returns {{ type: string, library: string, api?: string, documentation: string, tags: string[] }}
 *   `type` is `api-module` for a module (`api` is then `require('node:fs')`), `api-global` for globals, `api-class` for a class and `documentation` for other pages
 *   (the guides such as Errors or Usage); `documentation` is the page on nodejs.org.
 * @example
 * nodeMeta({ mod: "fs", title: "File system", type: "module", sourceLink: "lib/fs.js" });
 * // { type: "api-module", library: "Node.js", api: "require('node:fs')", documentation: "https://nodejs.org/api/fs.html", tags: ["javascript", "nodejs", "api", "module"] }
 */
export function nodeMeta({ mod, title, type, sourceLink }) {
  const isModule = type === "module" || sourceLink === `lib/${mod}.js`;
  const kind = isModule ? "api-module" : type === "global" ? "api-global" : type === "class" ? "api-class" : "documentation";
  const api = isModule ? `require('node:${mod}')` : kind.startsWith("api-") ? title : "";
  const tags = [...new Set(["javascript", "nodejs", ...(kind.startsWith("api-") ? ["api"] : []), type || (isModule ? "module" : "")].filter(Boolean))];
  return { type: kind, library: "Node.js", ...(api ? { api } : {}), documentation: `https://nodejs.org/api/${mod}.html`, tags };
}
