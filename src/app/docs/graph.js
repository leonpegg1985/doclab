// Knowledge graph built from the documentation: pages, concepts and the links between them.
// extractDoc() is cached per page; assemble() joins everything; rank()/relatedTo()/contextNote() answer queries.
import { parseDoc, tagsOf, listOf } from "./meta.js";

/** The version of the stored per-page extraction. Raise it when `extractDoc` changes, so pages are analysed again. */
export const KG_VERSION = 1;

const STOP = new Set(("a about above after again all also am an and any are as at be because been before being below between both but by can could did do does doing done down during each few for from further had has have having he her here hers him his how i if in into is it its just me more most my no nor not of off on once only or other our out over own same she should so some such than that the their them then there these they this those through to too under until up us very was we were what when where which while who whom why will with would you your yours not may might must shall new use used using like get").split(/\s+/));
const GENERIC_HEADINGS = new Set(["syntax", "description", "examples", "example", "parameters", "parameter", "return value", "see also", "specifications", "browser compatibility", "overview", "introduction", "summary", "conclusion", "references", "notes", "note", "usage", "values", "value", "properties", "methods", "instance properties", "instance methods", "static methods", "static properties", "constructor", "prerequisites", "next steps", "related", "related topics", "further reading", "resources", "contents", "table of contents", "faq", "tips", "installation", "getting started", "requirements", "license", "changelog", "contributing", "exceptions", "errors", "result", "results", "output", "input", "default", "options", "background", "details", "motivation"]);
const GENERIC_CODE = new Set(["true", "false", "null", "undefined", "nan", "this", "self", "none", "void", "return", "yes", "no"]);
const TEXT_EXT = /\.(md|markdown|txt)$/i;
const lastSeg = p => p.split("/").pop();

/**
 * Normalises a word or phrase so the same concept written differently becomes one key: lower case, accents and markup removed, trailing `(...)` dropped.
 * @param {string} s
 * @returns {string} The key, or `""` when it is not a usable concept (shorter than 2 or longer than 60 characters, no letters, or more than 5 words).
 * @example
 * normTerm("`Array.map()`");          // "array.map"
 * normTerm("Éclair");                 // "eclair"
 * normTerm("x");                      // ""
 */
export function normTerm(s) {
  let t = String(s || "").toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "");
  t = t.replace(/\(.*\)\s*$/, "").replace(/[`*_~"“”‘’]/g, "").replace(/<[^>]*>/g, " ");
  t = t.replace(/^[\s#.,:;!?(){}\[\]<>'-]+|[\s.,:;!?(){}\[\]<>'-]+$/g, "").replace(/\s+/g, " ");
  if (t.length < 2 || t.length > 60 || !/\p{L}/u.test(t) || t.split(" ").length > 5) return "";
  return t;
}
const clean = t => t.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/[`*_~]/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ").trim();

/* ───────── per-page extraction ───────── */
/**
 * Analyses one page for the knowledge graph (done once per page and cached by the caller): its title, aliases, tags, headings, the pages it links to
 * (`[[wiki links]]` and relative Markdown links) and weighted concept terms taken from the title, tags, headings, code spans, bold text, link texts and frequent words.
 * Code blocks and comments are ignored.
 * @param {string} text The page.
 * @param {string} name The page's name (used for the title fallback).
 * @param {{ title?: string }} [hint] A stored title to prefer over the first heading.
 * @returns {{ title: string, aliases: string[], tags: string[], headings: Array<{ t: string, l: number }>, links: Array<{ t: string, text: string }>, len: number, terms: Array<[string, number]> }}
 * @example
 * extractDoc("# Closures\nSee [[Scope]].", "closures").links;   // [{ t: "Scope", text: "" }]
 */
export function extractDoc(text, name, hint = {}) {
  const p = parseDoc(text), meta = p.meta || {};
  const body = (p.kind ? p.body : text).replace(/```[\s\S]*?```|~~~[\s\S]*?~~~/g, " ").replace(/<!--[\s\S]*?-->/g, " ");

  const headings = [];
  for (const m of body.matchAll(/^(#{1,4})[ \t]+(.+?)[ \t]*#*[ \t]*$/gm)) { const t = clean(m[2]); if (t) headings.push({ t, l: m[1].length }); }
  const title = (typeof meta.title === "string" && meta.title.trim()) || hint.title || headings.find(h => h.l === 1)?.t || lastSeg(name).replace(TEXT_EXT, "");
  const aliases = listOf(meta.aliases ?? meta.alias).slice(0, 10);
  const tags = tagsOf(meta).slice(0, 20);

  const links = [], seen = new Set();
  const addLink = (t, text) => { t = t.trim(); if (t && !seen.has(t)) { seen.add(t); links.push({ t, text: text || "" }); } };
  for (const m of body.matchAll(/\[\[([^\]|#\n]+)(?:#[^\]|\n]*)?(?:\|([^\]\n]*))?\]\]/g)) addLink(m[1], m[2]);
  for (const m of body.matchAll(/(?<!!)\[([^\]\n]*)\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)) {
    let href = m[2];
    if (/^(https?:|mailto:|tel:|data:)/i.test(href) || (href.startsWith("#") && !href.startsWith("#doc:"))) continue;
    if (href.startsWith("#doc:")) href = href.slice(5);
    href = href.replace(/^\/?en-us\/docs\//i, "").replace(/[?#].*$/, "");
    try { href = decodeURIComponent(href); } catch {}
    addLink(href, m[1]);
  }

  const terms = new Map();
  const add = (raw, w) => {
    const t = normTerm(raw);
    if (!t || STOP.has(t) || GENERIC_CODE.has(t)) return;
    const cur = terms.get(t);
    terms.set(t, Math.min(1, Math.max(cur || 0, w) + (cur ? 0.1 : 0)));
  };
  add(title, 1);
  aliases.forEach(a => add(a, 0.9));
  tags.forEach(t => add(t, 0.8));
  for (const h of headings) if (!GENERIC_HEADINGS.has(normTerm(h.t))) add(h.t, h.l === 1 ? 0.9 : 0.6);
  for (const m of body.matchAll(/`([^`\n]{2,60})`/g)) add(m[1], 0.5);
  for (const m of body.matchAll(/\*\*([^*\n]{2,40})\*\*|__([^_\n]{2,40})__/g)) add(m[1] || m[2], 0.4);
  for (const l of links) if (l.text) add(l.text, 0.5);

  const counts = new Map();
  const words = body.replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").toLowerCase().match(/[\p{L}\p{N}_]{4,}/gu) || [];
  for (const w of words) if (!STOP.has(w)) counts.set(w, (counts.get(w) || 0) + 1);
  [...counts].filter(([, n]) => n >= 3).sort((a, b) => b[1] - a[1]).slice(0, 6).forEach(([w]) => add(w, 0.3));

  return {
    title, aliases, tags, headings: headings.slice(0, 60), links: links.slice(0, 300), len: words.length,
    terms: [...terms].sort((a, b) => b[1] - a[1]).slice(0, 80),
  };
}

/* ───────── assembling the graph ───────── */
/**
 * Joins the analysed pages into a graph: resolves every link to a page (by name, relative path, title or file name), finds each page's parent folder page,
 * and builds the concepts that appear in more than one page (very common terms are dropped) with their weights.
 * @param {Array<[string, object]>} entries `[page name, extractDoc(...) result]` pairs.
 * @param {() => Promise<void>} [tick] Awaited between steps, so a long build can yield to the browser (see `makeSlicer`).
 * @returns {Promise<{ N: number, docs: Map<string, object>, concepts: Map<string, object>, byTitle: Map<string, string>, stats: { docs: number, concepts: number, links: number, linked: number } }>}
 * @example
 * const g = await assemble(pages.map(([name, text]) => [name, extractDoc(text, name)]));
 * g.stats;   // { docs: 3, concepts: 6, links: 1, linked: 2 }
 */
export async function assemble(entries, tick = async () => {}) {
  const N = entries.length;
  const docs = new Map(), byLower = new Map(), byTitle = new Map(), byBase = new Map();
  for (const [name, d] of entries) {
    docs.set(name, { name, title: d.title, aliases: d.aliases, tags: d.tags, headings: d.headings, out: new Map(), in: new Map(), parent: null, children: [], terms: new Map(), len: d.len });
    byLower.set(name.toLowerCase(), name);
    for (const t of [d.title, ...d.aliases]) { const nt = normTerm(t); if (nt && !byTitle.has(nt)) byTitle.set(nt, name); }
    const base = lastSeg(name).replace(TEXT_EXT, "").toLowerCase();
    byBase.set(base, byBase.has(base) ? null : name);
    await tick();
  }
  const resolve = (raw, from) => {
    const cands = [raw];
    const dir = from.includes("/") ? from.slice(0, from.lastIndexOf("/") + 1) : "";
    if (!raw.startsWith("/")) {
      const parts = (dir + raw).split("/"), out = [];
      for (const s of parts) { if (s === "..") out.pop(); else if (s && s !== ".") out.push(s); }
      cands.push(out.join("/"));
    }
    cands.push(raw.replace(/^\.?\//, ""));
    for (const c of cands) {
      const l = c.toLowerCase();
      if (byLower.has(l)) return byLower.get(l);
      const nx = l.replace(TEXT_EXT, "");
      for (const n of [nx, nx + ".md"]) if (byLower.has(n)) return byLower.get(n);
    }
    const tt = byTitle.get(normTerm(raw.replace(TEXT_EXT, "")));
    if (tt) return tt;
    return byBase.get(lastSeg(raw).replace(TEXT_EXT, "").toLowerCase()) || null;
  };

  let links = 0;
  for (const [name, d] of entries) {
    const doc = docs.get(name);
    for (const l of d.links) {
      const t = resolve(l.t, name);
      if (!t || t === name) continue;
      doc.out.set(t, (doc.out.get(t) || 0) + 1);
      const tdoc = docs.get(t);
      tdoc.in.set(name, (tdoc.in.get(name) || 0) + 1);
      links++;
    }
    await tick();
  }
  for (const name of docs.keys()) {
    let p = name;
    while (p.includes("/")) {
      p = p.slice(0, p.lastIndexOf("/"));
      const pn = byLower.get(p.toLowerCase());
      if (pn) { docs.get(name).parent = pn; docs.get(pn).children.push(name); break; }
    }
    await tick();
  }

  const concepts = new Map();
  for (const [name, d] of entries) {
    for (const [term, w] of d.terms) {
      let c = concepts.get(term);
      if (!c) concepts.set(term, (c = { term, docs: new Map(), idf: 0 }));
      c.docs.set(name, w);
    }
    await tick();
  }
  const maxDf = Math.max(8, Math.floor(0.2 * N));
  for (const [term, c] of concepts) {
    if (c.docs.size > maxDf) concepts.delete(term);
    else { c.idf = Math.log(1 + N / c.docs.size); for (const [n, w] of c.docs) docs.get(n).terms.set(term, w); }
    await tick();
  }
  return { N, docs, concepts, byTitle, stats: { docs: N, concepts: concepts.size, links, linked: [...docs.values()].filter(d => d.out.size || d.in.size).length } };
}

/* ───────── querying ───────── */
const queryGrams = query => {
  const toks = String(query).toLowerCase().match(/[\p{L}\p{N}_.#+-]+/gu) || [];
  const grams = new Map();
  for (let n = 1; n <= 4; n++) for (let i = 0; i + n <= toks.length; i++) {
    const g = normTerm(toks.slice(i, i + n).join(" "));
    if (g && !(n === 1 && (STOP.has(g) || g.length < 3))) grams.set(g, n);
  }
  return grams;
};

// Spreading activation: concepts and titles named in the query light up their pages, then activation moves one hop along links.
/**
 * Finds the pages that matter for a question: concepts and page titles named in it light up their pages, and a share of that spreads one step along links,
 * parents and children, so related pages are found even when they share no words with the question.
 * @param {object} g The graph from `assemble`.
 * @param {string} query
 * @param {{ limit?: number }} [options] `limit` defaults to 20.
 * @returns {Array<{ name: string, score: number, why: string }>} Best first, `score` from 0 to 1, `why` a short reason.
 * @example
 * rank(g, "closures")[0];   // { name: "closures", score: 1, why: "concept “closures”" }
 */
export function rank(g, query, { limit = 20 } = {}) {
  const act = new Map(), why = new Map();
  const add = (d, v, r) => { act.set(d, (act.get(d) || 0) + v); if (!why.has(d)) why.set(d, r); };
  for (const [gram, n] of queryGrams(query)) {
    const bonus = 1 + 0.35 * (n - 1);
    const c = g.concepts.get(gram);
    if (c) for (const [d, w] of c.docs) add(d, c.idf * w * bonus, `concept “${gram}”`);
    const td = g.byTitle.get(gram);
    if (td) add(td, 3 * bonus, `title “${gram}”`);
  }
  if (!act.size) return [];
  const hop = new Map();
  for (const [d, a] of act) {
    const doc = g.docs.get(d);
    const nb = [...doc.out.keys(), ...doc.in.keys(), ...(doc.parent ? [doc.parent] : []), ...doc.children.slice(0, 30)];
    const deg = Math.max(1, nb.length);
    for (const n of nb) hop.set(n, (hop.get(n) || 0) + (0.35 * a) / Math.sqrt(deg));
  }
  for (const [n, v] of hop) { act.set(n, (act.get(n) || 0) + (act.has(n) ? v * 0.5 : v)); if (!why.has(n)) why.set(n, "linked to a match"); }
  const max = Math.max(...act.values());
  return [...act].map(([name, a]) => ({ name, score: a / max, why: why.get(name) })).sort((x, y) => y.score - x.score).slice(0, limit);
}

// Extra search words: titles and aliases of pages named in the query.
/**
 * Extra search words for a question: the words in the titles and aliases of pages the question names.
 * @param {object} g
 * @param {string} query
 * @param {number} [max] Default 6.
 * @returns {string[]} Words not already in the question.
 */
export function expansions(g, query, max = 6) {
  const out = new Set(), have = new Set((String(query).toLowerCase().match(/[\p{L}\p{N}_]+/gu) || []));
  for (const gram of queryGrams(query).keys()) {
    const d = g.byTitle.get(gram);
    if (!d) continue;
    for (const t of [g.docs.get(d).title, ...g.docs.get(d).aliases])
      for (const w of String(t).toLowerCase().match(/[\p{L}\p{N}_]{3,}/gu) || []) if (!have.has(w) && !STOP.has(w)) out.add(w);
  }
  return [...out].slice(0, max);
}

/**
 * Pages that share concepts with a page, weighted by how specific the shared concepts are.
 * @param {object} g
 * @param {string} name
 * @param {number} [k] Default 8.
 * @returns {Array<{ name: string, score: number }>} Best first; empty for an unknown page.
 */
export function similar(g, name, k = 8) {
  const doc = g.docs.get(name);
  if (!doc) return [];
  const s = new Map();
  for (const [term, w1] of doc.terms) {
    const c = g.concepts.get(term);
    if (!c || c.docs.size < 2) continue;
    for (const [d2, w2] of c.docs) if (d2 !== name) s.set(d2, (s.get(d2) || 0) + w1 * w2 * c.idf);
  }
  return [...s].map(([n, score]) => ({ name: n, score })).sort((a, b) => b.score - a.score).slice(0, k);
}

const topKeys = (m, k) => [...m].sort((a, b) => b[1] - a[1]).slice(0, k).map(([n]) => n);
/**
 * Everything the graph knows about how a page connects to others.
 * @param {object} g
 * @param {string} name
 * @returns {{ out: string[], in: string[], parent: string | null, children: string[], concepts: string[], similar: Array<{ name: string, score: number }> } | null}
 *   Pages it links to, pages that link to it (most links first), its parent and subpages, its top shared concepts, similar pages; `null` for an unknown page.
 */
export function relatedTo(g, name) {
  const d = g.docs.get(name);
  if (!d) return null;
  const own = new Set([normTerm(d.title), ...d.aliases.map(normTerm)]);
  const concepts = [...d.terms].filter(([t]) => !own.has(t) && g.concepts.get(t)?.docs.size >= 2)
    .map(([t, w]) => [t, w * g.concepts.get(t).idf]).sort((a, b) => b[1] - a[1]).slice(0, 10).map(([t]) => t);
  return { out: topKeys(d.out, 20), in: topKeys(d.in, 20), parent: d.parent, children: d.children.slice(0, 30), concepts, similar: similar(g, name, 8) };
}

// A few short facts about the retrieved pages, for the chat prompt.
/**
 * A few short facts about the retrieved pages for the chat prompt ("part of …", "see also …", "concepts: …"), one line per page for up to three pages.
 * @param {object} g
 * @param {string[]} names The retrieved pages.
 * @param {number} [maxChars] Default 520; longer text is cut with an ellipsis.
 * @returns {string} Lines starting with `- `, or `""` when there is nothing to say.
 * @example
 * contextNote(g, ["closures"]);   // "- Closures: see also Scope; concepts: scope"
 */
export function contextNote(g, names, maxChars = 520) {
  const lines = [];
  for (const name of [...new Set(names)].slice(0, 3)) {
    const d = g.docs.get(name);
    if (!d) continue;
    const r = relatedTo(g, name), t = n => g.docs.get(n)?.title || n, parts = [];
    if (r.parent) parts.push(`part of ${t(r.parent)}`);
    if (r.children.length) parts.push(`has subpages ${r.children.slice(0, 4).map(t).join(", ")}`);
    const see = [...new Set([...r.out.slice(0, 3), ...r.similar.slice(0, 3).map(s => s.name)])].filter(n => n !== name).slice(0, 4);
    if (see.length) parts.push(`see also ${see.map(t).join(", ")}`);
    if (r.concepts.length) parts.push(`concepts: ${r.concepts.slice(0, 4).join(", ")}`);
    if (parts.length) lines.push(`- ${d.title}: ${parts.join("; ")}`);
  }
  const s = lines.join("\n");
  return s.length > maxChars ? s.slice(0, maxChars - 1) + "…" : s;
}

/* ───────── explorer helpers ───────── */
/**
 * Looks up pages and concepts by what the user typed in the graph's search box. Matches at the start come first, then shorter names.
 * @param {object} g
 * @param {string} q
 * @param {number} [k] Default 10.
 * @returns {Array<{ id: string, label: string, type: "doc" | "concept", rank: number }>} `id` is `d:<page name>` or `c:<concept>`.
 */
export function findNodes(g, q, k = 10) {
  const s = normTerm(q) || String(q).trim().toLowerCase();
  if (!s) return [];
  const out = [];
  for (const d of g.docs.values()) {
    const hay = [d.title, ...d.aliases, d.name].join(" ").toLowerCase();
    if (hay.includes(s)) out.push({ id: "d:" + d.name, label: d.title, type: "doc", rank: hay.startsWith(s) ? 0 : 1 });
  }
  for (const c of g.concepts.values()) if (c.term.includes(s)) out.push({ id: "c:" + c.term, label: c.term, type: "concept", rank: c.term.startsWith(s) ? 0.5 : 1.5 });
  return out.sort((a, b) => a.rank - b.rank || a.label.length - b.label.length).slice(0, k);
}

/**
 * The neighbourhood of one node, ready to draw: the node itself first, then what it links to, what links to it, its parent, subpages, similar pages and concepts
 * (a concept shows the pages that mention it most).
 * @param {object} g
 * @param {string} id `d:<page name>` or `c:<concept>`.
 * @returns {{ center: string, nodes: Array<{ id: string, label: string, type: string }>, edges: Array<{ a: string, b: string, kind: string }> } | null} `null` for an unknown node.
 * @example
 * egoGraph(g, "d:Scope").edges[0];   // { a: "d:closures", b: "d:Scope", kind: "links to" }
 */
export function egoGraph(g, id) {
  const nodes = new Map(), edges = [];
  const node = (nid, label, type) => { if (!nodes.has(nid)) nodes.set(nid, { id: nid, label, type }); return nid; };
  const dn = n => node("d:" + n, g.docs.get(n)?.title || n, "doc");
  if (id.startsWith("c:")) {
    const c = g.concepts.get(id.slice(2));
    if (!c) return null;
    node(id, c.term, "concept");
    for (const [n] of [...c.docs].sort((a, b) => b[1] - a[1]).slice(0, 18)) edges.push({ a: id, b: dn(n), kind: "mentions" });
  } else {
    const name = id.slice(2), d = g.docs.get(name);
    if (!d) return null;
    node(id, d.title, "doc");
    const r = relatedTo(g, name);
    r.out.slice(0, 6).forEach(n => edges.push({ a: id, b: dn(n), kind: "links to" }));
    r.in.slice(0, 6).forEach(n => edges.push({ a: dn(n), b: id, kind: "links to" }));
    if (r.parent) edges.push({ a: dn(r.parent), b: id, kind: "part of" });
    r.children.slice(0, 5).forEach(n => edges.push({ a: id, b: dn(n), kind: "part of" }));
    r.similar.slice(0, 6).forEach(s => edges.push({ a: id, b: dn(s.name), kind: "similar" }));
    r.concepts.slice(0, 6).forEach(t => edges.push({ a: id, b: node("c:" + t, t, "concept"), kind: "mentions" }));
  }
  return { center: id, nodes: [...nodes.values()], edges };
}

// Deterministic force-directed layout (Fruchterman–Reingold); returns Map(id -> {x, y}).
/**
 * Places the nodes of a neighbourhood on a canvas with a force-directed layout (Fruchterman–Reingold). It is deterministic: the same input gives the same picture.
 * The first node (the centre) starts in the middle, the rest on a circle around it.
 * @param {Array<{ id: string }>} nodes
 * @param {Array<{ a: string, b: string }>} edges
 * @param {number} w Canvas width in pixels.
 * @param {number} h Canvas height in pixels.
 * @param {number} [iters] Steps to run. Default 220.
 * @returns {Map<string, { x: number, y: number }>} Node id to position, kept inside the canvas.
 */
export function layout(nodes, edges, w, h, iters = 220) {
  const n = nodes.length, pos = new Map(), idx = new Map(nodes.map((nd, i) => [nd.id, i]));
  const cx = w / 2, cy = h / 2, R = Math.min(w, h) * 0.34;
  const P = nodes.map((nd, i) => i === 0 ? { x: cx, y: cy } : { x: cx + R * Math.cos((2 * Math.PI * i) / (n - 1)), y: cy + R * Math.sin((2 * Math.PI * i) / (n - 1)) });
  const k = Math.sqrt((w * h) / Math.max(n, 1)) * 0.75;
  let t = Math.min(w, h) / 8;
  for (let it = 0; it < iters; it++) {
    const D = P.map(() => ({ x: 0, y: 0 }));
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) {
      let dx = P[i].x - P[j].x, dy = P[i].y - P[j].y, d = Math.hypot(dx, dy) || 0.01;
      const f = (k * k) / d;
      dx /= d; dy /= d;
      D[i].x += dx * f; D[i].y += dy * f; D[j].x -= dx * f; D[j].y -= dy * f;
    }
    for (const e of edges) {
      const i = idx.get(e.a), j = idx.get(e.b);
      if (i == null || j == null) continue;
      let dx = P[i].x - P[j].x, dy = P[i].y - P[j].y, d = Math.hypot(dx, dy) || 0.01;
      const f = (d * d) / k;
      dx /= d; dy /= d;
      D[i].x -= dx * f; D[i].y -= dy * f; D[j].x += dx * f; D[j].y += dy * f;
    }
    for (let i = 0; i < n; i++) {
      D[i].x += (cx - P[i].x) * 0.08; D[i].y += (cy - P[i].y) * 0.08;
      const d = Math.hypot(D[i].x, D[i].y) || 0.01, m = Math.min(d, t);
      P[i].x = Math.min(w - 26, Math.max(26, P[i].x + (D[i].x / d) * m));
      P[i].y = Math.min(h - 18, Math.max(18, P[i].y + (D[i].y / d) * m));
    }
    t *= 0.975;
  }
  nodes.forEach((nd, i) => pos.set(nd.id, P[i]));
  return pos;
}
