// Coding projects built from chat answers: file extraction, merging, preview and export helpers (pure, no DOM).
const PATH_RE = /^[^\0<>:"|?*\\]+$/;
const BARE_NAMES = /^(?:[\w@.+\-]+\/)*(?:Dockerfile|Makefile|Procfile|Gemfile|Rakefile|LICENSE|README|\.gitignore|\.dockerignore|\.editorconfig|\.env(?:\.[\w-]+)?)$/;
const PATH_LIKE = /^(?:[\w@.+\-]+\/)*[\w@+\-][\w@.+\-]*\.[A-Za-z0-9]{1,8}$/;

export function safePath(p) {
  if (typeof p !== "string") return null;
  const s = p.trim().replace(/\\/g, "/").replace(/^(?:\.\/)+/, "").replace(/^\/+/, "").replace(/\/{2,}/g, "/");
  if (!s || s.length > 200 || s.endsWith("/") || !PATH_RE.test(s)) return null;
  if (s.split("/").some(x => x === ".." || x === "." || x === "__proto__" || x.length > 100)) return null;
  return s;
}
const shortExtOk = s => { const e = s.split(".").pop(); return e.length > 1 || /^[chrmsdvt]$/i.test(e); };
export const pathLike = s => typeof s === "string" && !/^\d+(\.\d+)+$/.test(s) && !/^https?:/i.test(s) && !/^(?:e\.g|i\.e|etc|vs)\.?$/i.test(s) &&
  ((PATH_LIKE.test(s) && shortExtOk(s)) || BARE_NAMES.test(s)) && !!safePath(s);

const EXT = { javascript: "js", js: "js", jsx: "jsx", mjs: "mjs", cjs: "cjs", typescript: "ts", ts: "ts", tsx: "tsx", python: "py", py: "py",
  html: "html", htm: "html", xml: "xml", svg: "svg", css: "css", scss: "scss", sass: "sass", less: "less", json: "json", jsonc: "json",
  yaml: "yml", yml: "yml", toml: "toml", ini: "ini", markdown: "md", md: "md", bash: "sh", sh: "sh", shell: "sh", zsh: "sh", powershell: "ps1",
  c: "c", h: "h", cpp: "cpp", "c++": "cpp", hpp: "hpp", cs: "cs", csharp: "cs", java: "java", kotlin: "kt", kt: "kt", swift: "swift",
  go: "go", golang: "go", rust: "rs", rs: "rs", ruby: "rb", rb: "rb", php: "php", sql: "sql", lua: "lua", dart: "dart", r: "r",
  perl: "pl", scala: "scala", vue: "vue", svelte: "svelte", graphql: "graphql", proto: "proto", tex: "tex" };
const NO_FILE_LANGS = new Set(["", "text", "txt", "plaintext", "plain", "console", "output", "log", "terminal", "shell-session", "sh-session",
  "bash", "sh", "shell", "zsh", "powershell", "cmd", "bat", "diff", "patch", "mermaid", "csv", "ascii", "math", "latex"]);
export const langExt = l => EXT[(l || "").toLowerCase()] || null;
export const langOfPath = p => { const e = p.split(".").pop().toLowerCase(); return Object.keys(EXT).find(k => EXT[k] === e && k.length <= 5) || e; };

const HINTS = [
  /^\s*(?:\/\/|#|--|;|\/\*+|<!--)\s*(?:file(?:name|path)?|path)\s*[:=]\s*([^\s*>]+)/i,
  /^\s*(?:\/\/|#|--|\/\*+|<!--)\s*((?:[\w@.+\-]+\/)*[\w@+\-][\w@.+\-]*\.[A-Za-z0-9]{1,8})\s*(?:\*\/|-->)?\s*$/,
];

function parseInfo(info) {
  const s = info.trim().replace(/^\{/, "").replace(/\}$/, "");
  const kv = s.match(/\b(?:title|file(?:name)?|path|name)\s*[:=]\s*(?:"([^"]+)"|'([^']+)'|(\S+))/i);
  const toks = s.split(/\s+/).filter(Boolean);
  let lang = (toks[0] || "").replace(/^\./, "").toLowerCase(), path = kv ? (kv[1] || kv[2] || kv[3]) : null;
  if (lang.includes("=")) lang = "";
  if (!path && lang.includes(":")) {
    const [l, ...rest] = lang.split(":"), cand = rest.join(":");
    if (pathLike(cand)) { lang = l; path = cand; }
  }
  if (!path && toks[1]) { const t = toks[1].replace(/^["']|["']$/g, ""); if (pathLike(t)) path = t; }
  return { lang, path: path && pathLike(path) ? path : null };
}

function fileFromLine(line) {
  if (!line) return null;
  const t = line.trim().replace(/^>+\s*/, "").replace(/^#{1,6}\s+/, "").replace(/^(?:[-*+]|\d+[.)])\s+/, "");
  if (t.split(/\s+/).length > 10 || t.length > 160) return null;
  const m = t.match(/^(?:file(?:name)?|path)\s*[:=]\s*[`*_]*(\S+?)[`*_]*:?$/i);
  if (m && pathLike(m[1])) return m[1];
  const found = new Set();
  for (const x of t.matchAll(/[`*_]+([\w@.+\-\/]+)[`*_]+/g)) if (pathLike(x[1])) found.add(x[1]);
  if (found.size === 1) return [...found][0];
  const bare = t.replace(/[`*_:]+/g, " ").trim();
  return !found.size && !/\s/.test(bare) && pathLike(bare) ? bare : null;
}

// Returns [{ path, lang, content, guessed, via, msg }] for the fenced code blocks in markdown.
export function extractFiles(md, msg = null) {
  const lines = String(md).replace(/\r\n?/g, "\n").split("\n");
  const out = [];
  let prev = "", unnamed = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = lines[i].match(/^(\s*)(`{3,}|~{3,})\s*(.*)$/);
    if (!m) { if (lines[i].trim()) prev = lines[i]; continue; }
    const [, indent, fence, info] = m;
    if (fence[0] === "`" && info.includes("`")) { prev = lines[i]; continue; }
    const body = [];
    let j = i + 1;
    for (; j < lines.length; j++) {
      const c = lines[j].match(/^\s*(`{3,}|~{3,})\s*$/);
      if (c && c[1][0] === fence[0] && c[1].length >= fence.length) break;
      body.push(indent && lines[j].startsWith(indent) ? lines[j].slice(indent.length) : lines[j]);
    }
    let { lang, path } = parseInfo(info), via = path ? "info" : null;
    if (!path && body.length) {
      for (const re of HINTS) {
        const h = body[0].match(re);
        if (h && pathLike(h[1])) { path = h[1]; via = "comment"; body.shift(); break; }
      }
    }
    if (!path) { const p = fileFromLine(prev); if (p) { path = p; via = "text"; } }
    while (body.length && !body.at(-1).trim()) body.pop();
    const content = body.length ? body.join("\n") + "\n" : "";
    i = j; prev = "";
    if (!content.trim()) continue;
    path = path ? safePath(path) : null;
    let guessed = false;
    if (!path) {
      const ext = langExt(lang);
      if (!ext || NO_FILE_LANGS.has(lang) || body.length < 3) continue;
      path = `snippet-${msg != null ? msg + 1 + "-" : ""}${++unnamed}.${ext}`;
      guessed = true; via = "guess";
    }
    out.push({ path, lang: lang || langOfPath(path), content, guessed, via, msg });
  }
  return out;
}

// Merge the files found across all assistant messages; the latest version of each path wins.
export function scanMessages(messages) {
  const map = new Map();
  messages.forEach((m, i) => {
    if (m.role !== "assistant") return;
    for (const e of extractFiles(m.content, i)) {
      const cur = map.get(e.path);
      map.set(e.path, { ...e, versions: (cur?.versions || 0) + 1 });
    }
  });
  return [...map.values()];
}

export const statusOf = (project, e) => {
  if (!project || !Object.hasOwn(project.files, e.path)) return "new";
  return project.files[e.path].content === e.content ? "same" : "changed";
};

export function applyEntries(project, entries, now = Date.now()) {
  let added = 0, updated = 0, same = 0;
  for (const e of entries) {
    const p = safePath(e.path);
    if (!p || typeof e.content !== "string") continue;
    const cur = Object.hasOwn(project.files, p) ? project.files[p] : null;
    if (!cur) { project.files[p] = { content: e.content, lang: e.lang || langOfPath(p), msg: e.msg ?? null, t: now, versions: [] }; added++; }
    else if (cur.content !== e.content) {
      cur.versions = [{ content: cur.content, t: cur.t, msg: cur.msg ?? null }, ...(cur.versions || [])].slice(0, 20);
      Object.assign(cur, { content: e.content, lang: e.lang || cur.lang, msg: e.msg ?? cur.msg ?? null, t: now });
      updated++;
    } else same++;
  }
  project.updated = now;
  return { added, updated, same };
}

/* ───────── preview (inlines css/js into one sandboxed document) ───────── */
function resolveRel(base, rel) {
  const parts = (base ? base.split("/").slice(0, -1) : []).concat(rel.replace(/^\.\//, "").split("/"));
  const out = [];
  for (const p of parts) { if (p === "..") out.pop(); else if (p && p !== ".") out.push(p); }
  return out.join("/");
}
export function buildPreview(files) {
  const names = Object.keys(files);
  const entry = names.includes("index.html") ? "index.html" : names.find(n => /\.html?$/i.test(n) && !n.includes("/")) || names.find(n => /\.html?$/i.test(n));
  if (!entry) return null;
  const get = rel => { const p = resolveRel(entry, rel); return Object.hasOwn(files, p) ? files[p].content : null; };
  let html = files[entry].content;
  html = html.replace(/<link\b[^>]*>/gi, tag => {
    if (!/rel\s*=\s*["']?stylesheet/i.test(tag)) return tag;
    const href = tag.match(/href\s*=\s*["']([^"']+)["']/i)?.[1];
    const css = href && !/^(https?:)?\/\//i.test(href) ? get(href) : null;
    return css == null ? tag : `<style>\n${css.replace(/<\/style/gi, "<\\/style")}\n</style>`;
  });
  html = html.replace(/<script\b([^>]*?)\bsrc\s*=\s*["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (all, a, src, b) => {
    const js = !/^(https?:)?\/\//i.test(src) ? get(src) : null;
    return js == null ? all : `<script${a}${b}>\n${js.replace(/<\/script/gi, "<\\/script")}\n</script>`;
  });
  const csp = `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:">`;
  return /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, m => m + csp) : csp + html;
}

/* ───────── export / import ───────── */
export const projectZipEntries = (project, chatMarkdown = null) => {
  const entries = Object.keys(project.files).sort().map(p => [p, project.files[p].content]);
  if (chatMarkdown) entries.push([Object.hasOwn(project.files, "CHAT.md") ? "CHAT.generated.md" : "CHAT.md", chatMarkdown]);
  return entries;
};
export const projectToExport = p => ({
  name: p.name,
  files: Object.keys(p.files).sort().map(path => ({ path, content: p.files[path].content, lang: p.files[path].lang || "", msg: p.files[path].msg ?? null, t: p.files[path].t })),
});
export function sanitizeProject(p) {
  if (!p || !Array.isArray(p.files)) return null;
  const files = [];
  let total = 0;
  for (const f of p.files.slice(0, 300)) {
    const path = safePath(f?.path);
    if (!path || typeof f.content !== "string" || f.content.length > 500_000) continue;
    total += f.content.length;
    if (total > 5_000_000) break;
    files.push({ path, content: f.content, lang: String(f.lang || "").slice(0, 30), msg: Number.isInteger(f.msg) ? f.msg : null, t: Number(f.t) || Date.now() });
  }
  return files.length ? { name: String(p.name || "Imported project").slice(0, 100), files } : null;
}
export function projectFromExport(sp, chatId, makeId, now = Date.now()) {
  const files = {};
  for (const f of sp.files) files[f.path] = { content: f.content, lang: f.lang, msg: f.msg, t: f.t, versions: [] };
  return { id: makeId(), name: sp.name, chatId, created: now, updated: now, files };
}
