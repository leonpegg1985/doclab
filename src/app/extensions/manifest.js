// Extension package rules: permissions, manifest validation and zip normalisation (pure, no DOM).
export const API_VERSION = 1;
const ID_RE = /^[a-z0-9][a-z0-9._-]{1,62}$/;
const VER_RE = /^\d+\.\d+\.\d+(?:[-+][\w.-]+)?$/;
export const FILES_CACHE = "ext-files";

export const PERMISSIONS = {
  ui: "Add, change and remove interface elements",
  "docs.read": "Read your documentation pages",
  "docs.write": "Create, change and delete documentation pages",
  chat: "Read and modify chat prompts, messages and answers",
  models: "See and change the model list and selection",
  llm: "Run the language model directly",
  network: "Make network requests to the hosts listed in its manifest",
  commands: "Add commands to the command palette",
  web: "Add web search providers",
};
const HOOK_PERM = [["chat:", "chat"], ["retrieve:", "docs.read"], ["doc:beforeSave", "docs.write"], ["doc", "docs.read"], ["index:", "docs.read"], ["model:", "models"]];
export const permForHook = name => HOOK_PERM.find(([p]) => name.startsWith(p))?.[1] || null;

const MIME = { js: "text/javascript", mjs: "text/javascript", css: "text/css", json: "application/json", html: "text/html", svg: "image/svg+xml",
  png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp", ico: "image/x-icon", txt: "text/plain",
  md: "text/markdown", woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", wasm: "application/wasm", mp3: "audio/mpeg",
  wav: "audio/wav", ogg: "audio/ogg", mp4: "video/mp4", webm: "video/webm" };
export const mime = p => MIME[p.split(".").pop().toLowerCase()] || "application/octet-stream";

/* ───────────── package validation ───────────── */
export const validPath = p => typeof p === "string" && p.length > 0 && p.length < 200 && !p.startsWith("/") && !p.includes("..") &&
  !p.includes("\\") && /^[\w.@+\- /]+$/.test(p);

export function validateManifest(m, files) {
  const err = msg => { throw new Error("manifest.json: " + msg); };
  if (!m || typeof m !== "object" || Array.isArray(m)) err("must be a JSON object");
  if (!ID_RE.test(m.id || "")) err('"id" must be 2-63 characters: lowercase letters, digits, dot, dash or underscore');
  if (typeof m.name !== "string" || !m.name.trim()) err('"name" is required');
  if (!VER_RE.test(m.version || "")) err('"version" must look like 1.2.3');
  const api = m.apiVersion ?? 1;
  if (!Number.isInteger(api) || api < 1 || api > API_VERSION) err(`needs apiVersion ${api}; this app supports ${API_VERSION}`);
  const perms = m.permissions ?? [];
  if (!Array.isArray(perms) || perms.some(p => !(p in PERMISSIONS))) err("unknown permission. Allowed: " + Object.keys(PERMISSIONS).join(", "));
  const styles = m.styles ?? [];
  if (!Array.isArray(styles)) err('"styles" must be an array');
  if (m.main !== undefined && (!/\.m?js$/.test(m.main) || !files.has(m.main))) err(`"main" must be a .js file inside the zip (${m.main})`);
  for (const s of styles) if (!/\.css$/.test(s) || !files.has(s)) err(`style file missing or not .css: ${s}`);
  if (!m.main && !styles.length) err('needs "main" and/or "styles"');
  const hosts = m.hosts ?? [];
  if (!Array.isArray(hosts) || hosts.some(h => !/^(\*\.)?[a-z0-9.-]+$/i.test(h))) err('"hosts" must list hostnames such as "api.example.com" or "*.example.com"');
  const settings = m.settings ?? [];
  if (!Array.isArray(settings)) err('"settings" must be an array');
  for (const s of settings) {
    if (!/^\w+$/.test(s?.key || "") || !s.label) err("each setting needs a word-character key and a label");
    if (!["text", "number", "boolean", "select"].includes(s.type)) err(`setting ${s.key}: type must be text, number, boolean or select`);
    if (s.type === "select" && !(Array.isArray(s.options) && s.options.length)) err(`setting ${s.key}: select needs options`);
  }
  return {
    id: m.id, name: m.name.trim(), version: m.version, description: String(m.description || ""), author: String(m.author || ""),
    homepage: String(m.homepage || ""), apiVersion: api, main: m.main || null, styles, permissions: [...new Set(perms)], hosts, settings,
  };
}

export function normalizePackage(files) {
  let prefix = "";
  if (!files.has("manifest.json")) {
    const c = [...files.keys()].filter(k => /^[^/]+\/manifest\.json$/.test(k));
    if (c.length !== 1) throw new Error("manifest.json was not found at the top of the zip.");
    prefix = c[0].slice(0, -"manifest.json".length);
  }
  const out = new Map();
  for (const [k, v] of files) {
    if (!k.startsWith(prefix)) continue;
    const p = k.slice(prefix.length);
    if (!validPath(p)) throw new Error(`Unsafe or unsupported file name: ${k}`);
    out.set(p, v);
  }
  let json;
  try { json = JSON.parse(new TextDecoder().decode(out.get("manifest.json"))); }
  catch { throw new Error("manifest.json is not valid JSON."); }
  return { manifest: validateManifest(json, out), files: out };
}
