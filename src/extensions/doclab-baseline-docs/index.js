// doclab-baseline-docs: a DocLab extension (see manifest.json). It registers with doclab-importer when that is active, in any start-up order.
// A documentation source that is not a repository: it downloads the web-features data (the data behind web.dev's Baseline) and writes pages that say which web platform
// features are ready to use now. The pages come from baseline.js; the importer saves them like any other documentation.
import { buildBaseline } from "./baseline.js";

let scope = null;
const CDN = "https://cdn.jsdelivr.net/npm/web-features";
const builds = new WeakMap();   // the request context of one import -> the pages built for it

/**
 * Finds the exact version of the web-features package that an import will use.
 * @param {string} [spec] A version such as `3.14.0`, or a tag such as `latest` (the default).
 * @param {{ fetch: Function }} ctx The importer's request context.
 * @returns {Promise<string>} The version number.
 */
export async function resolveVersion(spec, ctx) {
  const s = String(spec || "latest").trim() || "latest";
  if (!/^[\w.^~<>=*-]+$/.test(s)) throw new Error(`“${s}” isn't a version of web-features. Leave it empty for the newest release.`);
  const r = await ctx.fetch(`${CDN}@${encodeURIComponent(s)}/package.json`);
  if (!r.ok) throw new Error(`Could not find web-features ${s} (${r.status}).`);
  return (await r.json()).version;
}

/**
 * Downloads the data of one version of the web-features package.
 * @param {string} version An exact version from `resolveVersion`.
 * @param {{ fetch: Function }} ctx
 * @returns {Promise<{ browsers: object, features: object, groups: object, snapshots: object }>}
 */
export async function loadData(version, ctx) {
  const r = await ctx.fetch(`${CDN}@${version}/data.json`);
  if (!r.ok) throw new Error(`Could not download the Baseline data (${r.status}).`);
  const data = await r.json();
  if (!data?.features || typeof data.features !== "object") throw new Error("The Baseline data is not in the expected format.");
  return data;
}

function install(scope, util, ctx) {
  scope.registerSource({
    fetch: (url, init) => ctx.net.fetch(url, init),   // network access is checked against this extension's manifest "hosts"
    id: "baseline", label: "Web platform Baseline",
    description: "Which web platform features are ready to use now. Downloads the web-features data that powers web.dev/baseline and writes an overview, a list per status (widely available, newly available, limited availability), a page per area and a page per feature.",
    fields: [
      { id: "version", label: "web-features version", placeholder: "latest", help: "Leave empty for the newest release, or enter a version such as 3.14.0 to import what Baseline said at that time." },
      { id: "featurePages", label: "A page for every feature", type: "boolean", default: true, help: "More than a thousand small pages with browser support, dates and how to detect the feature. Turn off for just the overview, the status lists and the area pages." },
      { id: "groupPages", label: "A page for every area (CSS, HTML, JavaScript …)", type: "boolean", default: true },
    ],
    describe: (cfg, meta = {}) => ({ label: `Baseline (web-features ${meta.version || cfg.version || "latest"})`, host: "web.dev" }),
    resyncable: () => true,
    persist: cfg => cfg,
    async list(cfg, rctx) {
      rctx.progress("Looking up the newest Baseline data…");
      const version = await resolveVersion(cfg.version, rctx);
      rctx.progress(`Downloading web-features ${version}…`);
      const data = await loadData(version, rctx);
      rctx.progress("Writing the pages…");
      const built = buildBaseline(data, { today: new Date(), version, featurePages: cfg.featurePages !== false, groupPages: cfg.groupPages !== false });
      builds.set(rctx, built.pages);
      return { files: [...built.pages].map(([path, text]) => ({ path, size: text.length })), root: "", meta: { version, stats: built.stats } };
    },
    async read(cfg, file, rctx) {
      const text = builds.get(rctx)?.get(file.path);
      if (text == null) throw new Error(`The page ${file.path} was not generated.`);
      return text;
    },
  });
  scope.registerProcessor({
    id: "baseline", label: "Web platform Baseline",
    description: "For the Baseline source. The pages already carry their properties (type, library, api, documentation, baseline status and tags), so this only chooses the group the pages are put in.",
    defaultGroup: "Web platform (Baseline)",
    match: info => (info.source === "baseline" ? 1 : 0),
    hooks: {},
  });
  scope.registerPreset({ id: "baseline-web-platform", label: "Baseline: what is ready to use now", note: "web-features · web.dev/baseline", source: "baseline", cfg: {}, processors: ["baseline"], prefix: "" });
}

export function activate(ctx) {
  const take = importer => { scope?.dispose(); scope = importer.scope(ctx.id); install(scope, importer.util, ctx); };
  // event names must start with "ext:" (names starting with "doc" would need the docs.read permission)
  ctx.on("ext:doclab-importer:ready", take);                            // the importer starts (or restarts) later…
  ctx.on("ext:doclab-importer:gone", () => { scope?.dispose(); scope = null; });
  if (globalThis.DocLabImporter) take(globalThis.DocLabImporter);       // …or is already running
}
export function deactivate() { scope?.dispose(); scope = null; }
