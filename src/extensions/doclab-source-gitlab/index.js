// doclab-source-gitlab: a DocLab extension (see manifest.json). It registers with doclab-importer when that is active, in any start-up order.
let scope = null;
const json = async (r, what) => {
  if (r.ok) return r.json();
  const body = await r.text().catch(() => "");
  let msg = ""; try { msg = JSON.parse(body).message || ""; } catch {}
  throw new Error(`${what}: ${r.status} ${msg || r.statusText || ""}`.trim());
};
const enc = s => s.split("/").map(encodeURIComponent).join("/");
export function parseGitlabInput(input) {
  const s = String(input || "").trim().replace(/\.git$/, "");
  const m = /^(https?:\/\/[^/\s]+)\/(.+?)(?:\/-)?\/(?:tree|blob)\/([^/\s#?]+)(?:\/([^#?]*))?$/i.exec(s) || /^(https?:\/\/[^/\s]+)\/([^#?\s]+?)\/?$/i.exec(s);
  if (!m) return /^[\w.-]+(\/[\w.-]+)+$/.test(s) ? { project: s } : null;
  return { host: m[1], project: m[2].replace(/\/-$/, ""), ...(m[3] ? { ref: decodeURIComponent(m[3]) } : {}), ...(m[4] ? { path: decodeURIComponent(m[4]).replace(/\/$/, "") } : {}) };
}
function install(scope, util, ctx) {
  const { normalizePath } = util;
  const where = cfg => { const p = parseGitlabInput(cfg.project) || {}; return { project: p.project || cfg.project, host: (cfg.host || p.host || "https://gitlab.com").replace(/\/$/, "") }; };
  scope.registerSource({
    fetch: (url, init) => ctx.net.fetch(url, init),   // network access is checked against this extension's manifest "hosts"
    id: "gitlab", label: "GitLab project",
    description: "Reads Markdown files from a folder of a GitLab project on gitlab.com or a self-hosted GitLab.",
    fields: [
      { id: "project", label: "Project", placeholder: "group/project or a GitLab URL", required: true, help: "Pasting a link to a folder fills in the host, branch and folder." },
      { id: "host", label: "GitLab address", placeholder: "https://gitlab.com" },
      { id: "ref", label: "Branch, tag or commit", placeholder: "default branch" },
      { id: "path", label: "Folder", placeholder: "whole project, e.g. doc" },
      { id: "token", label: "Access token (optional)", type: "password", secret: true, help: "For private projects. Kept in memory, never saved." },
    ],
    parse: parseGitlabInput,
    describe(cfg, meta = {}) {
      const { project, host } = where(cfg), ref = meta.ref || cfg.ref || "HEAD";
      return { label: `${project}${cfg.path ? "/" + cfg.path : ""}`, repo: project, ref, path: normalizePath(cfg.path || ""), host: new URL(host).host,
        web: { blob: x => `${host}/${project}/-/blob/${ref}/${enc(x)}`, raw: x => `${host}/${project}/-/raw/${ref}/${enc(x)}` } };
    },
    resyncable: () => true,
    persist: ({ token, ...rest }) => rest,
    async list(cfg, ctx) {
      const { project, host } = where(cfg);
      if (!project) throw new Error("Enter the project as group/project.");
      const base = `${host}/api/v4/projects/${encodeURIComponent(project)}`, headers = cfg.token ? { "PRIVATE-TOKEN": cfg.token } : {};
      let ref = (cfg.ref || "").trim();
      if (!ref) ref = (await json(await ctx.fetch(base, { headers }), "Looking up the project")).default_branch;
      const path = normalizePath(cfg.path || ""), files = [];
      for (let page = 1, guard = 0; page && guard < 200; guard++) {
        const r = await ctx.fetch(`${base}/repository/tree?recursive=true&per_page=100&page=${page}&ref=${encodeURIComponent(ref)}${path ? "&path=" + encodeURIComponent(path) : ""}`, { headers });
        for (const e of await json(r, "Listing files")) if (e.type === "blob") files.push({ path: e.path });
        page = Number(r.headers.get("x-next-page")) || 0;
        ctx.progress(`Listing files… ${files.length}`);
      }
      return { files, root: path, meta: { ref } };
    },
    async read(cfg, file, ctx) {
      const { project, host } = where(cfg);
      const r = await ctx.fetch(`${host}/api/v4/projects/${encodeURIComponent(project)}/repository/files/${encodeURIComponent(file.path)}/raw?ref=${encodeURIComponent(ctx.info?.ref || cfg.ref)}`, { headers: cfg.token ? { "PRIVATE-TOKEN": cfg.token } : {} });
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
