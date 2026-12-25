// Baseline pages for DocLab: which web platform features are ready to use in projects now, generated from the web-features data (web-platform-dx/web-features).
// Pure functions: no DOM, no network. `buildBaseline(data, options)` turns the data into Markdown pages; index.js fetches the data and registers the importer source.

/** The months after which a Baseline Newly available feature becomes Widely available (the definition used by web.dev). */
export const WIDELY_MONTHS = 30;

/** The statuses, most ready first, with the words used in the pages. */
export const STATUS = {
  widely: { label: "Widely available", icon: "✅", tag: "widely-available", order: 0 },
  newly: { label: "Newly available", icon: "🆕", tag: "newly-available", order: 1 },
  limited: { label: "Limited availability", icon: "⚠️", tag: "limited-availability", order: 2 },
  discouraged: { label: "Discouraged", icon: "⛔", tag: "discouraged", order: 3 },
};
const ORDER = Object.keys(STATUS);

/** The core browser set that Baseline is measured against: Chrome (desktop and Android), Edge, Firefox (desktop and Android), Safari (macOS and iOS). */
export const BROWSER_KEYS = ["chrome", "chrome_android", "edge", "firefox", "firefox_android", "safari", "safari_ios"];
const BROWSER_NAMES = { chrome: "Chrome", chrome_android: "Chrome Android", edge: "Edge", firefox: "Firefox", firefox_android: "Firefox for Android", safari: "Safari", safari_ios: "Safari on iOS" };

const asList = v => (Array.isArray(v) ? v : v == null || v === "" ? [] : [v]);
const esc = s => String(s ?? "").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const cell = s => esc(s).replace(/\|/g, "\\|").replace(/\s*\n\s*/g, " ").trim();
const short = (s, n = 150) => { const t = String(s ?? "").replace(/\s+/g, " ").trim(); return t.length > n ? t.slice(0, n - 1).replace(/\s+\S*$/, "") + "…" : t; };
const plural = (n, one, many = one + "s") => `${n} ${n === 1 ? one : many}`;
const DAY = 864e5;

/* ───────── dates ───────── */

/**
 * A date from the data as milliseconds (UTC). Baseline dates can be written `≤2018-03-30` (on or before that day); the sign is ignored here.
 * @param {string} [s]
 * @returns {number | null}
 * @example
 * dayOf("≤2018-03-30") === Date.UTC(2018, 2, 30);   // true
 */
export function dayOf(s) {
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? ""));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3]) : null;
}
const isoDay = ms => new Date(ms).toISOString().slice(0, 10);

/**
 * A date some months later, keeping the day of the month (or the last day of a shorter month).
 * @param {string} s A date `YYYY-MM-DD` (a leading `≤` is ignored).
 * @param {number} n Months to add.
 * @returns {string} `YYYY-MM-DD`, or `""` when `s` is not a date.
 * @example
 * addMonths("2023-09-15", 30);   // "2026-03-15"
 * addMonths("2023-08-31", 6);    // "2024-02-29"
 */
export function addMonths(s, n) {
  const m = /(\d{4})-(\d{2})-(\d{2})/.exec(String(s ?? ""));
  if (!m) return "";
  const total = +m[2] - 1 + n, y = +m[1] + Math.floor(total / 12), mo = ((total % 12) + 12) % 12;
  const last = new Date(Date.UTC(y, mo + 1, 0)).getUTCDate();
  return isoDay(Date.UTC(y, mo, Math.min(+m[3], last)));
}

/**
 * How long before or after a day, in words ("5 months ago", "in 3 weeks").
 * @param {number} ms The day.
 * @param {number} now Now, in milliseconds.
 * @returns {string}
 * @example
 * ago(Date.UTC(2023, 0, 1), Date.UTC(2026, 11, 25));   // "3 years ago"
 */
export function ago(ms, now) {
  const days = Math.round((now - ms) / DAY), n = Math.abs(days);
  const span = n < 14 ? plural(n, "day") : n < 60 ? plural(Math.round(n / 7), "week") : n < 730 ? plural(Math.round(n / 30.44), "month") : plural(Math.floor(n / 365.25), "year");
  return n < 1 ? "today" : days < 0 ? `in ${span}` : `${span} ago`;
}

/* ───────── what the data says about one feature ───────── */

/**
 * The status of a feature for deciding whether to use it.
 * @param {{ status?: { baseline?: string | false }, discouraged?: object }} f A feature of the web-features data.
 * @returns {"widely" | "newly" | "limited" | "discouraged"} Discouraged features count as discouraged whatever their support.
 * @example
 * statusOf({ status: { baseline: "high" } });   // "widely"
 */
export function statusOf(f) {
  if (f.discouraged) return "discouraged";
  const b = f.status?.baseline;
  return b === "high" ? "widely" : b === "low" ? "newly" : "limited";
}

/**
 * The date a feature becomes (or became) Widely available: the date in the data for Widely available features, 30 months after becoming Newly available for the others.
 * @param {object} f
 * @returns {string} `YYYY-MM-DD` (may start with `≤`), or `""` for a feature that is not Baseline yet.
 */
export function widelyDate(f) {
  const s = f.status || {};
  return s.baseline === "high" ? s.baseline_high_date || addMonths(s.baseline_low_date, WIDELY_MONTHS) : s.baseline === "low" ? addMonths(s.baseline_low_date, WIDELY_MONTHS) : "";
}

/**
 * When a browser version was released.
 * @param {object} browsers The `browsers` of the data.
 * @param {string} key `chrome`, `safari_ios` …
 * @param {string} version For example `117` or `≤37`.
 * @returns {string} `YYYY-MM-DD`, or `""` when unknown.
 */
export function releaseDate(browsers, key, version) {
  const v = String(version ?? "").replace(/^≤/, "");
  return browsers?.[key]?.releases?.find(r => r.version === v)?.date || "";
}

/**
 * The browsers (of the seven in the core set) that do not support a feature yet.
 * @param {object} f
 * @param {object} [browsers] For the browsers' names.
 * @returns {string[]} Names such as `Firefox` and `Safari on iOS`.
 * @example
 * missingBrowsers({ status: { support: { chrome: "117" } } }).includes("Firefox");   // true
 */
export function missingBrowsers(f, browsers) {
  const sup = f.status?.support || {};
  return BROWSER_KEYS.filter(k => !sup[k]).map(k => browsers?.[k]?.name || BROWSER_NAMES[k]);
}

/**
 * A way to test in code whether the browser has a feature, worked out from the feature's compatibility key (the keys of `@mdn/browser-compat-data`).
 * Known for CSS properties and selectors, interfaces and their members, JavaScript built-ins and HTML elements.
 * @param {string[]} [keys] The feature's `compat_features`.
 * @returns {{ lang: "css" | "js", code: string, note?: string } | null}
 * @example
 * detectHint(["css.properties.text-wrap-balance"]).code.split("\n")[0];   // "@supports (text-wrap-balance: initial) {"
 */
export function detectHint(keys) {
  for (const key of keys || []) {
    const p = String(key).split(".");
    if (p[0] === "css" && p[1] === "properties" && p[2]) return { lang: "css", code: `@supports (${p[2]}: initial) {\n  /* uses ${p[2]} */\n}` };
    if (p[0] === "css" && p[1] === "selectors" && p[2]) return { lang: "css", code: `@supports selector(:${p[2]}) {\n  /* uses :${p[2]} */\n}` };
    if (p[0] === "api" && p.length === 2 && /^[\w$]+$/.test(p[1])) return { lang: "js", code: `if ("${p[1]}" in globalThis) {\n  // use ${p[1]}\n}` };
    if (p[0] === "api" && p.length === 3 && /^[A-Z]\w*$/.test(p[1]) && /^[\w$]+$/.test(p[2]))
      return { lang: "js", code: `if ("${p[2]}" in ${p[1]}.prototype) {\n  // use ${p[1]}.${p[2]}\n}`, note: `For a static member, test \`"${p[2]}" in ${p[1]}\` instead.` };
    if (p[0] === "javascript" && p[1] === "builtins" && p.length === 3) return { lang: "js", code: `if (typeof ${p[2]} !== "undefined") {\n  // use ${p[2]}\n}` };
    if (p[0] === "javascript" && p[1] === "builtins" && p.length === 4 && /^[\w$]+$/.test(p[3]))
      return { lang: "js", code: `if ("${p[3]}" in ${p[2]}.prototype) {\n  // use ${p[2]}.prototype.${p[3]}\n}`, note: `For a static member, test \`"${p[3]}" in ${p[2]}\` instead.` };
    if (p[0] === "html" && p[1] === "elements" && p.length === 3 && /^[a-z][\w-]*$/.test(p[2]))
      return { lang: "js", code: `const supported = !(document.createElement("${p[2]}") instanceof HTMLUnknownElement);` };
  }
  return null;
}

/* ───────── pages ───────── */

const yamlValue = s => { const t = String(s); return t === "" || /^[\s\-?:,\[\]{}#&*!|>'"%@`]|[:#]\s|\s$|^(true|false|null|yes|no|~)$/i.test(t) || /[\n\r]/.test(t) ? JSON.stringify(t) : t; };
function properties(fields) {
  const lines = Object.entries(fields).filter(([, v]) => v != null && v !== "" && !(Array.isArray(v) && !v.length))
    .map(([k, v]) => `${k}: ${Array.isArray(v) ? "[" + v.map(x => yamlValue(x)).join(", ") + "]" : yamlValue(v)}`);
  return "```yaml\n" + lines.join("\n") + "\n```\n\n";
}

// a link from one page to another, relative to the first (the importer turns these into links between your pages)
function href(from, to) {
  const a = from.split("/").slice(0, -1), b = to.split("/");
  let i = 0;
  while (i < a.length && i < b.length - 1 && a[i] === b[i]) i++;
  return [...a.slice(i).map(() => ".."), ...b.slice(i)].map(encodeURIComponent).join("/");
}
const link = (from, to, text) => `[${esc(text)}](${href(from, to)})`;
const table = (head, rows) => (rows.length ? [`| ${head.join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...rows.map(r => `| ${r.join(" | ")} |`)].join("\n") : "");

/**
 * Builds all the Baseline pages from the web-features data.
 * Pages: `Baseline/Overview` (the short answer, counts per area, what is about to become Widely available), one list per status (`Widely available`, `Newly available`, `Limited availability`, `Discouraged`),
 * one page per feature group (`Baseline/Groups/css`) and one page per feature (`Baseline/Features/<id>`). Every page starts with a properties block (type, library, api, documentation, tags …).
 * @param {{ browsers: object, features: object, groups: object, snapshots?: object }} data The `data.json` of the web-features package.
 * @param {{ today?: Date, version?: string, featurePages?: boolean, groupPages?: boolean }} [options] `today` is the date the pages are about (default now), `version` the package version shown on the overview;
 *   `featurePages` and `groupPages` (default true) turn the per-feature and per-group pages off.
 * @returns {{ pages: Map<string, string>, stats: { total: number, widely: number, newly: number, limited: number, discouraged: number, version: string } }} Page paths (like `Baseline/Overview.md`) and their Markdown.
 * @example
 * const { pages, stats } = buildBaseline(data, { today: new Date("2026-12-25"), version: "3.14.0" });
 * pages.get("Baseline/Features/grid.md");   // the page for the feature "grid"
 * stats.widely;                             // how many features are ready to use now
 */
export function buildBaseline(data, { today = new Date(), version = "", featurePages = true, groupPages = true } = {}) {
  const now = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()), nowIso = isoDay(now);
  const browsers = data.browsers || {}, groups = data.groups || {}, snapshots = data.snapshots || {};
  const features = Object.entries(data.features || {}).filter(([, f]) => f && (f.kind === undefined || f.kind === "feature") && f.status)
    .map(([id, f]) => ({ id, ...f, name: f.name || id, state: statusOf(f), groupIds: asList(f.group) })).sort((a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }));
  const byId = new Map(features.map(f => [f.id, f]));
  const counts = { widely: 0, newly: 0, limited: 0, discouraged: 0 };
  for (const f of features) counts[f.state]++;
  const stats = { total: features.length, ...counts, version };

  const topOf = id => { let g = id, n = 0; while (groups[g]?.parent && n++ < 10) g = groups[g].parent; return g; };
  const chain = id => { const out = []; for (let g = id, n = 0; g && n++ < 10; g = groups[g]?.parent) out.unshift(g); return out; };
  const groupName = id => groups[id]?.name || id;
  const topIds = f => [...new Set(f.groupIds.map(topOf))];
  const pages = new Map();

  const P = { overview: "Baseline/Overview.md", widely: "Baseline/Widely available.md", newly: "Baseline/Newly available.md", limited: "Baseline/Limited availability.md", discouraged: "Baseline/Discouraged.md" };
  const featurePath = id => `Baseline/Features/${id}.md`, groupPath = id => `Baseline/Groups/${id}.md`;
  const fl = (from, f) => link(from, featurePath(f.id), f.name);
  const baseTags = f => ["baseline", `baseline/${STATUS[f.state].tag}`, ...topIds(f)];

  /* the status lists */
  const sinceCol = { widely: f => f.status.baseline_high_date || widelyDate(f) || "", newly: f => f.status.baseline_low_date || "" };
  const listRows = (from, state, list) => {
    if (state === "widely") return list.map(f => [fl(from, f), cell(short(f.description)), sinceCol.widely(f)]);
    if (state === "newly") return list.map(f => [fl(from, f), cell(short(f.description, 110)), sinceCol.newly(f), widelyDate(f)]);
    if (state === "discouraged") return list.map(f => [fl(from, f), cell(short(f.discouraged.reason, 130)), asList(f.discouraged.alternatives).map(a => (byId.has(a) ? fl(from, byId.get(a)) : esc(a))).join(", ")]);
    return list.map(f => [fl(from, f), cell(short(f.description, 100)), missingBrowsers(f, browsers).join(", ") || "–"]);
  };
  const HEAD = { widely: ["Feature", "What it does", "Widely available since"], newly: ["Feature", "What it does", "Newly available since", "Widely available from"], limited: ["Feature", "What it does", "Not supported in"], discouraged: ["Feature", "Why to avoid it", "Use instead"] };
  const INTRO = {
    widely: "Supported by all core browsers for at least 30 months. **These are ready to use in projects now**, without a fallback, for the large majority of sites.",
    newly: "Supported by the latest version of every core browser, for less than 30 months. Fine for current browsers; give older ones a fallback or enhance progressively. The last column is when each becomes Widely available.",
    limited: "Not supported by all core browsers yet. Use only behind feature detection with a fallback, with a polyfill, or when you control the browser.",
    discouraged: "Features that the web platform community advises against using in new projects.",
  };
  const topGroups = [...new Set(features.flatMap(f => (f.groupIds.length ? topIds(f) : ["other"])))].sort((a, b) => (a === "other") - (b === "other") || groupName(a).localeCompare(groupName(b)));
  const topName = id => (id === "other" ? "Other" : groupName(id));
  for (const state of ORDER) {
    const list = features.filter(f => f.state === state);
    if (!list.length) continue;
    const from = P[state], st = STATUS[state];
    const out = [properties({ type: "baseline-list", library: "Web platform", documentation: "https://web.dev/baseline", baseline: st.tag, tags: ["baseline", `baseline/${st.tag}`, "web-platform"] }),
      `# ${st.icon} ${st.label}`, "", `**${plural(list.length, "feature")}.** ${INTRO[state]}`, "", `See the ${link(from, P.overview, "overview")} for how to choose between these levels.`, ""];
    for (const g of topGroups) {
      const rows = list.filter(f => (f.groupIds.length ? topIds(f) : ["other"]).includes(g));
      if (!rows.length) continue;
      out.push(`## ${esc(topName(g))} (${rows.length})`, "", table(HEAD[state], listRows(from, state, rows)), "");
    }
    pages.set(from, out.join("\n").trimEnd() + "\n");
  }

  /* the overview */
  {
    const from = P.overview, soon = features.filter(f => f.state === "newly").map(f => ({ f, at: dayOf(widelyDate(f)) })).filter(x => x.at != null && x.at - now >= 0 && x.at - now <= 183 * DAY).sort((a, b) => a.at - b.at);
    const recent = features.filter(f => f.state === "newly" || f.state === "widely").map(f => ({ f, at: dayOf(f.status.baseline_low_date) })).filter(x => x.at != null && now - x.at >= 0 && now - x.at <= 90 * DAY).sort((a, b) => b.at - a.at);
    const L = (state, text) => (counts[state] ? link(from, P[state], text) : text);
    const out = [properties({ type: "baseline-overview", library: "Web platform", documentation: "https://web.dev/baseline", tags: ["baseline", "web-platform", "overview"] }),
      "# Web platform features: what is ready to use now", "",
      `Baseline tells you which web platform features work in all the major browsers. This library was generated from the web-features data${version ? ` (version ${version})` : ""} on ${nowIso}: **${plural(stats.total, "feature")}**, sorted by how safe they are to use.`, "",
      "## The short answer", "",
      `- ${STATUS.widely.icon} **${L("widely", "Widely available")}: ${counts.widely}.** Ready to use now. Every core browser has supported them for at least ${WIDELY_MONTHS} months (2½ years). This is the right default for most projects.`,
      `- ${STATUS.newly.icon} **${L("newly", "Newly available")}: ${counts.newly}.** Work in the latest version of every core browser, but not for long. Use them if your visitors update their browsers, or add a fallback.`,
      `- ${STATUS.limited.icon} **${L("limited", "Limited availability")}: ${counts.limited}.** At least one core browser lacks them. Detect support and keep a fallback, or wait.`,
      ...(counts.discouraged ? [`- ${STATUS.discouraged.icon} **${L("discouraged", "Discouraged")}: ${counts.discouraged}.** Avoid in new projects; the page for each says what to use instead.`] : []), "",
      "## Choosing what to use", "",
      table(["If your project…", "Use features that are"], [
        ["needs to work for nearly everyone (the usual case)", `${STATUS.widely.icon} Widely available`],
        ["targets current browsers, or your visitors update quickly", `${STATUS.widely.icon} Widely available and ${STATUS.newly.icon} Newly available`],
        ["wants something newer than that", `${STATUS.limited.icon} Limited availability, only with feature detection and a fallback`],
      ]), "",
      "In a feature's page you find its first supported version in each browser, the date it became (or will become) Widely available, and a way to detect it in code where one is known. Search the library with `baseline:widely`, `baseline:newly` or the tags `#baseline/widely-available` and `#baseline/newly-available`.", "",
      "## The core browsers", "",
      "Baseline is measured on the latest versions of these browsers: Chrome (desktop and Android), Edge (desktop), Firefox (desktop and Android) and Safari (macOS and iOS). A feature is Baseline only when all of them support it.", "",
      "## By area", ""];
    const rows = topGroups.map(g => {
      const inG = features.filter(f => (f.groupIds.length ? topIds(f) : ["other"]).includes(g)), n = s => inG.filter(f => f.state === s).length;
      return [groupPages && g !== "other" ? link(from, groupPath(g), topName(g)) : esc(topName(g)), n("widely"), n("newly"), n("limited") + n("discouraged"), inG.length];
    });
    out.push(table(["Area", `${STATUS.widely.icon} Widely`, `${STATUS.newly.icon} Newly`, `${STATUS.limited.icon} Limited`, "All"], rows), "");
    if (soon.length) out.push("## Becoming Widely available soon", "", `Newly available features that pass the ${WIDELY_MONTHS}-month mark within six months:`, "",
      table(["Feature", "Widely available from", "In"], soon.slice(0, 40).map(({ f, at }) => [fl(from, f), isoDay(at), ago(at, now).replace(/^in /, "")])), "");
    if (recent.length) out.push("## Became Baseline in the last 90 days", "", table(["Feature", "Newly available since", "Status now"], recent.slice(0, 40).map(({ f, at }) => [fl(from, f), isoDay(at), STATUS[f.state].label])), "");
    out.push("## About the data", "",
      "The data comes from the [web-features](https://github.com/web-platform-dx/web-features) package of the WebDX Community Group, which defines [Baseline](https://web.dev/baseline). A date written `≤2018-03-30` means \"on or before\", for features that are older than the available release data. " +
      "Read more: [How to use Baseline](https://web.dev/how-to-use-baseline), [How to choose your Baseline target](https://web.dev/articles/how-to-choose-your-baseline-target), [Web Platform Dashboard](https://webstatus.dev).", "");
    pages.set(from, out.join("\n").trimEnd() + "\n");
  }

  /* groups */
  if (groupPages) {
    const ids = new Set();
    for (const f of features) for (const g of f.groupIds) for (const c of chain(g)) ids.add(c);
    for (const id of [...ids].sort()) {
      const from = groupPath(id), inG = features.filter(f => f.groupIds.some(g => chain(g).includes(id))), n = s => inG.filter(f => f.state === s).length;
      const parent = groups[id]?.parent, kids = [...ids].filter(k => groups[k]?.parent === id);
      const out = [properties({ type: "baseline-group", library: "Web platform", documentation: "https://web.dev/baseline", tags: ["baseline", "web-platform", id] }),
        `# ${esc(groupName(id))}: what is ready to use`, "",
        `${plural(inG.length, "feature")}: ${STATUS.widely.icon} ${n("widely")} Widely available, ${STATUS.newly.icon} ${n("newly")} Newly available, ${STATUS.limited.icon} ${n("limited")} Limited availability${n("discouraged") ? `, ${STATUS.discouraged.icon} ${n("discouraged")} Discouraged` : ""}.`, ""];
      if (parent) out.push(`Part of ${link(from, groupPath(parent), groupName(parent))}.`, "");
      if (kids.length) out.push("Sub-areas: " + kids.map(k => link(from, groupPath(k), groupName(k))).join(", ") + ".", "");
      for (const state of ORDER) {
        const rows = inG.filter(f => f.state === state);
        if (rows.length) out.push(`## ${STATUS[state].icon} ${STATUS[state].label} (${rows.length})`, "", table(HEAD[state], listRows(from, state, rows)), "");
      }
      pages.set(from, out.join("\n").trimEnd() + "\n");
    }
  }

  /* features */
  if (featurePages) for (const f of features) pages.set(featurePath(f.id), featurePage(f));
  return { pages, stats };

  function featurePage(f) {
    const from = featurePath(f.id), s = f.status, st = STATUS[f.state], low = s.baseline_low_date, high = s.baseline_high_date, wd = widelyDate(f);
    const key = asList(f.compat_features)[0] || f.id;
    const out = [properties({
      type: "web-feature", library: "Web platform", api: key, documentation: `https://webstatus.dev/features/${f.id}`, baseline: st.tag,
      baseline_low_date: low, baseline_high_date: high, tags: baseTags(f),
    }), `# ${esc(f.name)}`, ""];
    const dateText = d => { const at = dayOf(d); return at == null ? d : `${d} (${ago(at, now)})`; };
    if (f.state === "widely") out.push(`> ${st.icon} **Baseline ${st.label}**${high ? ` since ${dateText(high)}` : ""}. Supported in all core browsers. **Ready to use in projects now.**`);
    else if (f.state === "newly") {
      const at = dayOf(wd);
      out.push(`> ${st.icon} **Baseline ${st.label}**${low ? ` since ${dateText(low)}` : ""}. Works in the latest version of every core browser. It becomes Widely available on **${wd}**${at != null ? ` (${ago(at, now)})` : ""}. ` +
        "Use it if your visitors keep their browsers up to date; otherwise add a fallback or enhance progressively.");
    } else if (f.state === "limited") {
      const miss = missingBrowsers(f, browsers);
      out.push(`> ${st.icon} **${st.label}**. Not supported in all core browsers yet${miss.length && miss.length < 7 ? `: missing in ${miss.join(", ")}` : ""}. Detect support and provide a fallback, or wait.`);
    } else out.push(`> ${st.icon} **${st.label}**. Avoid it in new projects.${f.discouraged.removal_date ? ` Removal is planned for ${f.discouraged.removal_date}.` : ""}`);
    out.push("", esc(f.description || ""), "");
    if (f.discouraged) {
      out.push("## Why to avoid it", "", esc(f.discouraged.reason || ""), "");
      const alts = asList(f.discouraged.alternatives).map(a => (byId.has(a) ? fl(from, byId.get(a)) : esc(a)));
      if (alts.length) out.push(`**Use instead:** ${alts.join(", ")}`, "");
      const src = asList(f.discouraged.according_to).map(u => `<${u}>`);
      if (src.length) out.push(`According to: ${src.join(", ")}`, "");
    }
    const rows = BROWSER_KEYS.map(k => {
      const v = s.support?.[k], at = v ? releaseDate(browsers, k, v) : "", ms = at ? dayOf(at) : null;
      return [browsers[k]?.name || BROWSER_NAMES[k], v ? `${esc(v)}` : "Not supported", v ? (at ? `${at} (${ago(ms, now)})` : "") : ""];
    });
    out.push("## Browser support", "", table(["Browser", "First version with support", "Released"], rows), "");
    if (f.state !== "widely") {
      const hint = detectHint(f.compat_features);
      if (hint) out.push("## Detect support", "", "```" + hint.lang, hint.code, "```", ...(hint.note ? ["", hint.note] : []), "");
    }
    const parts = Object.entries(s.by_compat_key || {});
    if (parts.length > 1 && f.state !== "widely") {
      const lag = parts.filter(([, v]) => v.baseline !== "high");
      if (lag.length) out.push("## Parts that are not Widely available", "", table(["Compatibility key", "Status"], lag.slice(0, 20).map(([k, v]) => [`\`${k}\``, v.baseline === "low" ? `${STATUS.newly.icon} Newly available${v.baseline_low_date ? ` since ${v.baseline_low_date}` : ""}` : `${STATUS.limited.icon} Limited availability`])),
        ...(lag.length > 20 ? ["", `… and ${lag.length - 20} more.`] : []), "");
    }
    out.push("## Details", "");
    const det = [];
    if (f.groupIds.length) det.push(`**Area:** ${f.groupIds.map(g => (groupPages ? link(from, groupPath(g), chain(g).map(groupName).join(" › ")) : esc(chain(g).map(groupName).join(" › ")))).join("; ")}`);
    det.push(`**Status page:** ${link(from, P[f.state], st.label)}`);
    const specs = asList(f.spec); if (specs.length) det.push(`**Specification:** ${specs.map(u => `<${u}>`).join(", ")}`);
    const snaps = asList(f.snapshot).map(x => snapshots[x]?.name || x); if (snaps.length) det.push(`**Included in:** ${snaps.map(esc).join(", ")}`);
    const ci = asList(f.caniuse); if (ci.length) det.push(`**Can I use:** ${ci.map(c => `[${esc(c)}](https://caniuse.com/${encodeURIComponent(c)})`).join(", ")}`);
    det.push(`**Dashboard:** [webstatus.dev/features/${f.id}](https://webstatus.dev/features/${f.id})`);
    out.push(det.map(d => `- ${d}`).join("\n"), "");
    const keys = asList(f.compat_features);
    if (keys.length) out.push(`<details>\n<summary>${plural(keys.length, "compatibility key")}</summary>\n\n${keys.slice(0, 40).map(k => `- \`${k}\``).join("\n")}${keys.length > 40 ? `\n- … and ${keys.length - 40} more` : ""}\n\n</details>`, "");
    return out.join("\n").trimEnd() + "\n";
  }
}
