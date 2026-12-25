// doclab-source-github: a DocLab extension (see manifest.json). It registers with doclab-importer when that is active, in any start-up order.
let scope = null;
const enc = s => s.split("/").map(encodeURIComponent).join("/");
const json = async (r, what) => {
  if (r.ok) return r.json();
  const body = await r.text().catch(() => "");
  let msg = ""; try { msg = JSON.parse(body).message || ""; } catch {}
  throw new Error(`${what}: ${r.status} ${msg || r.statusText || ""}`.trim());
};
export function parseGithubInput(input) {
  const s = String(input || "").trim().replace(/\.git$/, "");
  const m = /^(?:https?:\/\/)?(?:www\.)?github\.com\/([^/\s]+)\/([^/\s#?]+)(?:\/(?:tree|blob)\/([^/\s#?]+)(?:\/([^#?]*))?)?/i.exec(s);
  if (m) return { repo: `${m[1]}/${m[2]}`, ...(m[3] ? { ref: decodeURIComponent(m[3]) } : {}), ...(m[4] ? { path: decodeURIComponent(m[4]).replace(/\/$/, "") } : {}) };
  return /^[\w.-]+\/[\w.-]+$/.test(s) ? { repo: s } : null;
}
function install(scope, util, ctx) {
  const { normalizePath, splitPath } = util;
  scope.registerSource({
    fetch: (url, init) => ctx.net.fetch(url, init),   // network access is checked against this extension's manifest "hosts"
    id: "github", label: "GitHub repository",
    description: "Reads Markdown files from a folder of a public (or token-accessible) GitHub repository, without downloading the whole repository.",
    fields: [
      { id: "repo", label: "Repository", placeholder: "owner/repo or a github.com URL", required: true, help: "Pasting a link to a folder fills in the branch and folder too." },
      { id: "ref", label: "Branch, tag or commit", type: "combo", placeholder: "branch, tag or commit SHA", dependsOn: ["repo", "token"], ready: cfg => !!parseGithubInput(cfg.repo),
        help: "Lists up to 300 branches and 300 tags. Choose “Other…” to type a commit or any name that isn't listed.",
        async load(cfg, ctx) {
          const repo = parseGithubInput(cfg.repo)?.repo;
          if (!repo) return [];
          const headers = { Accept: "application/vnd.github+json", ...(cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}) };
          const get = async p => json(await ctx.fetch(`https://api.github.com/repos/${repo}${p}`, { headers }), "Loading branches and tags");
          const pages = async p => { const out = []; for (let n = 1; n <= 3; n++) { const part = await get(`${p}?per_page=100&page=${n}`); out.push(...part); if (part.length < 100) break; } return out; };
          const [info, branches, tags] = await Promise.all([get(""), pages("/branches"), pages("/tags")]);
          const def = info.default_branch, natural = (x, y) => y.localeCompare(x, undefined, { numeric: true });
          return [
            { value: "", label: `Default branch (${def})` },
            ...branches.map(b => b.name).sort((x, y) => (x === def ? -1 : y === def ? 1 : x.localeCompare(y))).map(name => ({ value: name, label: name, group: "Branches" })),
            ...tags.map(t => t.name).sort(natural).map(name => ({ value: name, label: name, group: "Tags" })),
          ];
        } },
      { id: "path", label: "Folder", placeholder: "whole repository, e.g. doc/api" },
      { id: "token", label: "Access token (optional)", type: "password", secret: true, help: "Only needed for private repositories or to avoid rate limits. Kept in memory, never saved." },
    ],
    parse: parseGithubInput,
    describe(cfg, meta = {}) {
      const ref = meta.ref || cfg.ref || "HEAD", repo = parseGithubInput(cfg.repo)?.repo || cfg.repo;
      return { label: `${repo}${cfg.path ? "/" + cfg.path : ""}`, repo, ref, path: normalizePath(cfg.path || ""), host: "github.com",
        web: { blob: p => `https://github.com/${repo}/blob/${ref}/${enc(p)}`, raw: p => `https://raw.githubusercontent.com/${repo}/${ref}/${enc(p)}` } };
    },
    resyncable: () => true,
    persist: ({ token, ...rest }) => rest,
    async list(cfg, ctx) {
      const repo = parseGithubInput(cfg.repo)?.repo;
      if (!repo) throw new Error("Enter the repository as owner/repo.");
      const headers = { Accept: "application/vnd.github+json", ...(cfg.token ? { Authorization: `Bearer ${cfg.token}` } : {}) };
      const get = async (p, what) => json(await ctx.fetch(`https://api.github.com/repos/${repo}${p}`, { headers }), what);
      let ref = (cfg.ref || "").trim();
      if (!ref) ref = (await get("", "Looking up the repository")).default_branch;
      let tree = await get(`/git/trees/${encodeURIComponent(ref)}`, "Reading the repository"), prefix = "";
      const segs = splitPath(cfg.path || "");
      for (let i = 0; i < segs.length; i++) {
        const e = tree.tree.find(x => x.path === segs[i]);
        if (!e) throw new Error(`The folder “${segs.slice(0, i + 1).join("/")}” doesn't exist on ${ref}.`);
        if (e.type === "blob") {
          if (i !== segs.length - 1) throw new Error(`“${segs.slice(0, i + 1).join("/")}” is a file, not a folder.`);
          return { files: [{ path: segs.join("/"), size: e.size }], root: segs.slice(0, -1).join("/"), meta: { ref } };
        }
        prefix += segs[i] + "/";
        tree = await get(`/git/trees/${e.sha}`, `Reading ${prefix}`);
      }
      const full = await get(`/git/trees/${tree.sha}?recursive=1`, "Listing files");
      return { files: full.tree.filter(e => e.type === "blob").map(e => ({ path: prefix + e.path, size: e.size })), root: prefix.replace(/\/$/, ""), meta: { ref },
        warnings: full.truncated ? ["GitHub cut the file list short because the folder is very large. Choose a narrower folder."] : [] };
    },
    async read(cfg, file, ctx) {
      const repo = parseGithubInput(cfg.repo)?.repo, ref = ctx.info?.ref || cfg.ref;
      const url = cfg.token ? `https://api.github.com/repos/${repo}/contents/${enc(file.path)}?ref=${encodeURIComponent(ref)}` : `https://raw.githubusercontent.com/${repo}/${ref}/${enc(file.path)}`;
      const r = await ctx.fetch(url, { headers: cfg.token ? { Accept: "application/vnd.github.raw+json", Authorization: `Bearer ${cfg.token}` } : {} });
      if (!r.ok) throw new Error(`${r.status} ${r.statusText || "download failed"}`);
      return r.text();
    },
  });
}

export function activate(ctx) {
  const take = importer => { scope?.dispose(); scope = importer.scope(ctx.id); install(scope, importer.util, ctx); };
  // event names must start with "ext:" (names starting with "doc" would need the docs.read permission)
  ctx.on("ext:doclab-importer:ready", take);                            // the importer starts (or restarts) later…
  ctx.on("ext:doclab-importer:gone", () => { scope?.dispose(); scope = null; });
  if (globalThis.DocLabImporter) take(globalThis.DocLabImporter);       // …or is already running
}
export function deactivate() { scope?.dispose(); scope = null; }
