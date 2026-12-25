// doclab-nodejs-docs: a DocLab extension (see manifest.json). It registers with doclab-importer when that is active, in any start-up order.
import { nodeMeta } from "./meta.js";

let scope = null;
// Node.js API documentation (doc/api in nodejs/node). Hooks only run when this processor is selected for an import;
// it is selected automatically for the nodejs/node repository.
const mapOutsideFences = (text, fn) => text.split(/(^(?:```|~~~)[^\n]*\n[\s\S]*?^(?:```|~~~)[ \t]*$)/m).map((p, i) => (i % 2 ? p : fn(p))).join("");
const firstHeading = t => (/^#\s+(.+?)\s*#*\s*$/m.exec(t) || [])[1]?.replace(/[`*_]/g, "").trim();
const baseName = p => p.split("/").pop().replace(/\.(md|markdown|mdx|txt)$/i, "");

function parseNodeYaml(src) {
  const L = src.replace(/\r/g, "").split("\n"), out = {};
  let i = 0;
  const ind = l => l.length - l.trimStart().length, unq = s => s.trim().replace(/^(['"])(.*)\1$/, "$2");
  const inline = v => (/^\[.*\]$/.test(v.trim()) ? v.trim().slice(1, -1).split(",").map(unq).filter(Boolean) : unq(v));
  const value = (rest, parentIndent) => {
    if (rest.trim() === "") {   // a list written under its key, with the dashes aligned to the key
      const items = [];
      while (i < L.length && /^\s*-\s+/.test(L[i]) && ind(L[i]) >= parentIndent) { items.push(unq(L[i].replace(/^\s*-\s+/, ""))); i++; }
      return items.length ? items : "";
    }
    if (/^[>|][+-]?$/.test(rest.trim())) {
      const parts = [];
      while (i < L.length && (L[i].trim() === "" || ind(L[i]) > parentIndent)) { parts.push(L[i].trim()); i++; }
      return (rest.trim().startsWith(">") ? parts.join(" ") : parts.join("\n")).trim();
    }
    return inline(rest);
  };
  while (i < L.length) {
    const line = L[i];
    if (!line.trim() || ind(line) > 0) { i++; continue; }
    const m = /^([\w-]+):\s*(.*)$/.exec(line);
    i++;
    if (!m) continue;
    if (m[2].trim() !== "") { out[m[1]] = value(m[2], 0); continue; }
    const items = [];
    while (i < L.length && (L[i].trim() === "" || ind(L[i]) > 0 || /^\s*-/.test(L[i]))) {
      const l = L[i];
      if (!l.trim()) { i++; continue; }
      const dash = /^(\s*)-\s*(.*)$/.exec(l);
      i++;
      if (!dash) continue;
      const kv = /^([\w-]+):\s*(.*)$/.exec(dash[2]);
      if (!kv) { items.push(inline(dash[2])); continue; }
      const base = dash[1].length, keyCol = l.length - dash[2].length, obj = { [kv[1]]: value(kv[2], keyCol) };
      while (i < L.length && (L[i].trim() === "" || ind(L[i]) > base)) {
        const l2 = L[i];
        i++;
        if (!l2.trim()) continue;
        const k2 = /^\s*([\w-]+):\s*(.*)$/.exec(l2);
        if (k2) obj[k2[1]] = value(k2[2], ind(l2));
      }
      items.push(obj);
    }
    out[m[1]] = items;
  }
  return out;
}
const list = x => (Array.isArray(x) ? x : x == null ? [] : [x]);
const ver = x => list(x).map(s => (/replacem?e/i.test(String(s)) ? "next release" : String(s))).join(", ");
const cell = s => String(s ?? "").replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim();
function renderNodeMeta(y, opts) {
  const bits = [];
  if (y.added) bits.push(`**Added in:** ${ver(y.added)}`);
  if (y.napiVersion) bits.push(`**N-API version:** ${ver(y.napiVersion)}`);
  if (y.deprecated) bits.push(`**Deprecated in:** ${ver(y.deprecated)}`);
  if (y.removed) bits.push(`**Removed in:** ${ver(y.removed)}`);
  let out = bits.length ? `> ${bits.join(" · ")}\n` : "";
  if (opts.history && Array.isArray(y.changes) && y.changes.length) {
    const rows = y.changes.filter(c => c && typeof c === "object").map(c => {
      const prs = list(c["pr-url"]).map(u => `[#${(/(\d+)\/?$/.exec(u) || [])[1] || "pr"}](${u})`).join(", ");
      return `| ${cell(ver(c.version))} | ${cell(c.description)}${prs ? ` (${prs})` : ""} |`;
    });
    if (rows.length) out += `\n<details>\n<summary>History</summary>\n\n| Version | Changes |\n| --- | --- |\n${rows.join("\n")}\n\n</details>\n`;
  }
  return out ? `\n${out}\n` : "";
}


function install(scope, util, ctx) {
  scope.registerProcessor({
    id: "nodejs", label: "Node.js API documentation",
    description: "For doc/api in nodejs/node. Turns the version comments and YAML blocks into visible “Added in / Deprecated in” lines and history tables, tidies stability notes, names pages after their module, skips all.md and writes type, library, api, documentation and tags as a yaml properties block at the top.",
    defaultPrefix: "Node.js",
    defaultGroup: "Node.js docs",
    options: [
      { id: "history", label: "Include version history tables", type: "boolean", default: true },
      { id: "sourceLinks", label: "Link to the module's source code", type: "boolean", default: true },
    ],
    match: info => (info.source === "github" && /^nodejs\/node$/i.test(info.repo || "") && /(^|\/)doc(\/api)?(\/|$)/.test(info.path || "") ? 1 : /nodejs/i.test(info.repo || "") ? 0.4 : 0),
    hooks: {
      "file:accept": (accepted, ctx) => accepted && /\.md$/i.test(ctx.path) && !/(^|\/)all\.md$/i.test(ctx.path),
      "file:name": (name, ctx) => util.defaultName(baseName(ctx.path), ctx.prefix),
      "page:process": (draft, ctx) => {
        const opts = { history: ctx.options.history !== false, sourceLinks: ctx.options.sourceLinks !== false }, meta = {};
        let t = draft.text.replace(/\r\n/g, "\n");
        // only a type comment before the first "##" describes the page; later ones describe sections
        const head = t.split(/\n## /)[0], pageType = (/<!--\s*type\s*=\s*(\w+)\s*-->/.exec(head) || [])[1];
        if (pageType) meta.type = pageType;
        t = mapOutsideFences(t, seg => seg
          .replace(/<!--\s*YAML\n([\s\S]*?)-->\n?/g, (_, y) => renderNodeMeta(parseNodeYaml(y), opts))
          .replace(/<!--\s*introduced_in\s*=\s*(\S+?)\s*-->\n?/g, (_, v) => { meta.introduced_in ||= v; return ""; })
          .replace(/<!--\s*source_link\s*=\s*(\S+?)\s*-->\n?/g, (_, v) => { meta.source_link ||= v; return ""; })
          .replace(/<!--[\s\S]*?-->\n?/g, "")
          .replace(/<a id="[^"]*"><\/a>\n?/g, "")
          .replace(/^> Stability: (\d)(?: - (.*))?$/gm, (_, n, label) => `> **Stability: ${n}**${label ? " – " + label.trim() : ""}`));
        if (opts.sourceLinks && meta.source_link && ctx.info.web)
          t = t.replace(/^(#\s+.+\n)/m, `$1\n> **Source code:** [${meta.source_link}](${ctx.info.web.blob(meta.source_link)})\n`);
        const mod = baseName(ctx.path), title = firstHeading(t) || draft.title;
        // type, library, api, documentation and tags go into the page's properties (see composePage in doclab-importer)
        const { tags, ...props } = nodeMeta({ mod, title, type: meta.type, sourceLink: meta.source_link });
        return {
          ...draft,
          title,
          text: t.replace(/\n{3,}/g, "\n\n").trim(),
          aliases: meta.type === "module" || meta.source_link === `lib/${mod}.js` ? [mod, "node:" + mod] : [mod],
          tags,
          meta: { ...draft.meta, ...props, introduced_in: meta.introduced_in, source_link: meta.source_link },
        };
      },
    },
  });
  scope.registerPreset({ id: "nodejs-api", label: "Node.js API documentation", note: "GitHub · nodejs/node · doc/api", source: "github", cfg: { repo: "nodejs/node", path: "doc/api" }, processors: ["nodejs"], prefix: "Node.js" });
}

export function activate(ctx) {
  const take = importer => { scope?.dispose(); scope = importer.scope(ctx.id); install(scope, importer.util, ctx); };
  // event names must start with "ext:" (names starting with "doc" would need the docs.read permission)
  ctx.on("ext:doclab-importer:ready", take);                            // the importer starts (or restarts) later…
  ctx.on("ext:doclab-importer:gone", () => { scope?.dispose(); scope = null; });
  if (globalThis.DocLabImporter) take(globalThis.DocLabImporter);       // …or is already running
}
export function deactivate() { scope?.dispose(); scope = null; }
