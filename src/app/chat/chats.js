// Chat history helpers: titles, import validation/merging and Markdown export. Pure functions (no DOM).
import { sanitizeProject, projectToExport } from "../project/project.js";

const MAX_CHATS = 500, MAX_MSGS = 5000, MAX_TEXT = 200_000;
const str = (v, n) => String(v ?? "").slice(0, n);
const num = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

/**
 * A chat title made from the first question: white space tidied up, and cut to 58 characters with an ellipsis when longer.
 * @param {string} q The question.
 * @returns {string} The title, or `"New chat"` when the question is empty.
 * @example
 * titleFrom("  How do   closures\n work? ");   // "How do closures work?"
 * titleFrom("");                                // "New chat"
 */
export const titleFrom = q => {
  const t = String(q || "").replace(/\s+/g, " ").trim();
  return !t ? "New chat" : t.length > 60 ? t.slice(0, 57) + "…" : t;
};

/**
 * The part of a retrieved source that is worth saving with a chat message: the page, heading and a 400-character excerpt, plus the address of web results (only `http(s)`)
 * and whether the graph found it. Everything else is dropped, and each text is cut to a sensible length.
 * @param {{ doc?: string, heading?: string, url?: string, text?: string, via?: string }} s
 * @returns {{ doc: string, heading: string, url?: string, text: string, via?: string }}
 * @example
 * slimSource({ doc: "Scope", heading: "Intro", url: "javascript:x", text: "…", score: 3 });
 * // { doc: "Scope", heading: "Intro", text: "…" }    (no url: not http, no score: not kept)
 */
export const slimSource = s => ({
  doc: str(s?.doc, 300),
  heading: str(s?.heading, 200),
  ...(typeof s?.url === "string" && /^https?:\/\//i.test(s.url) ? { url: s.url.slice(0, 1000) } : {}),
  text: str(s?.text, 400),
  ...(s?.via === "graph" || s?.via === "text+graph" ? { via: s.via } : {}),
});

/**
 * All the text of a chat in lower case (title and every message), for the chat search box.
 * @param {{ title: string, messages: Array<{ content: string }> }} c
 * @returns {string}
 * @example
 * chatText(chat).includes("closure");
 */
export const chatText = c => (c.title + " " + c.messages.map(m => m.content).join(" ")).toLowerCase();

// getProject(chat) may return the linked coding project; it is embedded in the exported chat.
/**
 * The JSON file written by "Export as JSON": the chats plus a header that `parseImport` recognises.
 * @param {object[]} chats Chats as stored.
 * @param {(chat: object) => object | null} [getProject] Returns the coding project linked to a chat; when it has files it is embedded in the export.
 * @returns {{ app: "doclab", type: "chat-history", version: 1, exported: string, chats: object[] }}
 * @example
 * download("chats.json", JSON.stringify(exportPayload(chats, c => projects.get(c.projectId))));
 */
export const exportPayload = (chats, getProject = () => null) => ({
  app: "doclab", type: "chat-history", version: 1, exported: new Date().toISOString(),
  chats: chats.map(c => {
    const { projectId, project, ...rest } = c;
    const p = getProject(c);
    return p && Object.keys(p.files).length ? { ...rest, project: projectToExport(p) } : rest;
  }),
});

function sanitizeMessage(m) {
  if (!m || (m.role !== "user" && m.role !== "assistant") || typeof m.content !== "string") return null;
  const out = { role: m.role, content: str(m.content, MAX_TEXT), t: num(m.t) || Date.now() };
  if (m.role === "assistant") {
    if (typeof m.raw === "string") out.raw = str(m.raw, MAX_TEXT);
    if (Array.isArray(m.sources)) out.sources = m.sources.slice(0, 20).map(slimSource);
    if (typeof m.stats === "string") out.stats = str(m.stats, 200);
    if (typeof m.model === "string") out.model = str(m.model, 100);
  }
  return out;
}

/**
 * Makes one imported chat safe to store: only user and assistant messages with text, lengths limited (5000 messages, 200 000 characters each),
 * sources slimmed, and a fresh id when the given one is missing or too long. The title falls back to the first question.
 * @param {any} c Whatever the file contained.
 * @param {() => string} makeId Makes a new id.
 * @returns {object | null} The clean chat, or `null` when it has no usable messages.
 */
export function sanitizeChat(c, makeId) {
  if (!c || !Array.isArray(c.messages)) return null;
  const messages = c.messages.slice(0, MAX_MSGS).map(sanitizeMessage).filter(Boolean);
  if (!messages.length) return null;
  const now = Date.now();
  return {
    id: typeof c.id === "string" && c.id && c.id.length < 80 ? c.id : makeId(),
    title: str(c.title, 200).trim() || titleFrom(messages.find(m => m.role === "user")?.content),
    created: num(c.created) || num(messages[0].t) || now,
    updated: num(c.updated) || num(messages.at(-1).t) || now,
    model: typeof c.model === "string" ? str(c.model, 100) : null,
    messages,
    ...(c.project && sanitizeProject(c.project) ? { project: sanitizeProject(c.project) } : {}),
  };
}

/**
 * Reads a chat export file. Accepts the DocLab format, a bare list of chats, or a single chat; at most 500 chats are read.
 * @param {string} text The file's text.
 * @param {() => string} makeId Makes ids for chats that have none.
 * @returns {{ chats: object[], invalid: number }} The clean chats and how many entries had to be skipped.
 * @throws {Error} With a message to show the user, when the file is not JSON or not a chat export.
 * @example
 * const { chats, invalid } = parseImport(await file.text(), uid);
 */
export function parseImport(text, makeId) {
  let data;
  try { data = JSON.parse(text); } catch { throw new Error("The file is not valid JSON."); }
  if (data && !Array.isArray(data) && data.type && data.type !== "chat-history") throw new Error("This is not a chat history export.");
  const list = Array.isArray(data) ? data : Array.isArray(data?.chats) ? data.chats : Array.isArray(data?.messages) ? [data] : null;
  if (!list) throw new Error("This file doesn't look like a DocLab chat export.");
  const chats = list.slice(0, MAX_CHATS).map(c => sanitizeChat(c, makeId)).filter(Boolean);
  return { chats, invalid: list.length - chats.length };
}

// existing: Map(id -> chat). Same id and same content => skipped. Same id, different content => imported as a copy.
/**
 * Decides what to store when chats are imported next to existing ones. A chat that is already there unchanged is skipped; one with the same id but different content
 * is stored as a copy titled "(imported)" with a new id, so nothing is overwritten.
 * @param {Map<string, object>} existing Stored chats by id.
 * @param {object[]} imported Clean chats from `parseImport`.
 * @param {() => string} makeId Makes ids for copies.
 * @returns {{ toPut: object[], added: number, copied: number, skipped: number }}
 * @example
 * const r = mergeImported(existing, chats, uid);
 * await chatPutMany(r.toPut);   // r.added new, r.copied as copies, r.skipped unchanged
 */
export function mergeImported(existing, imported, makeId) {
  const toPut = [];
  let added = 0, copied = 0, skipped = 0;
  const seen = new Set();
  for (const c of imported) {
    const ex = existing.get(c.id);
    if (!ex && !seen.has(c.id)) { toPut.push(c); seen.add(c.id); added++; continue; }
    if (ex && ex.updated === c.updated && ex.messages.length === c.messages.length) { skipped++; continue; }
    toPut.push({ ...c, id: makeId(), title: c.title + " (imported)" });
    copied++;
  }
  return { toPut, added, copied, skipped };
}

/**
 * A readable Markdown version of a chat for "Export as Markdown": a heading, then each message under "You" or "Assistant", with numbered sources,
 * and the linked coding project's files as fenced code blocks (using `~~~~` fences when a file itself contains triple backticks).
 * @param {object} c The chat.
 * @param {{ name: string, files: Record<string, { content: string, lang?: string }> } | null} [project]
 * @returns {string}
 * @example
 * download("closures.md", chatToMarkdown(chat), "text/markdown");
 */
export function chatToMarkdown(c, project = null) {
  const day = new Date(c.updated || Date.now()).toISOString().slice(0, 10);
  const out = [`# ${c.title}`, "", `_Exported from DocLab on ${day}${c.model ? " · " + c.model : ""}_`, ""];
  for (const m of c.messages) {
    if (m.role === "user") { out.push("## You", "", m.content, ""); continue; }
    out.push(`## Assistant${m.model ? " (" + m.model + ")" : ""}`, "", m.content, "");
    if (m.sources?.length) {
      out.push("**Sources**", "");
      m.sources.forEach((s, i) => out.push(`${i + 1}. ` + (s.url ? `[${s.doc}](${s.url})` : s.doc + (s.heading && s.heading !== "web" ? " › " + s.heading : ""))));
      out.push("");
    }
  }
  if (project && Object.keys(project.files).length) {
    out.push(`## Project: ${project.name}`, "");
    for (const p of Object.keys(project.files).sort()) {
      const f = project.files[p], fence = f.content.includes("```") ? "~~~~" : "```";
      out.push(`### ${p}`, "", fence + (f.lang || ""), f.content.replace(/\n$/, ""), fence, "");
    }
  }
  return out.join("\n");
}

/**
 * A short, human date for lists: "Today 10:05", "Yesterday 10:05" or the date `2026-12-01` (local time zone).
 * @param {number} t A time in milliseconds.
 * @param {number} [now] The current time (a parameter so it can be tested).
 * @returns {string}
 */
export function relTime(t, now = Date.now()) {
  const d = new Date(t), n = new Date(now);
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(n) - day(d)) / 86400000);
  const hm = d.toTimeString().slice(0, 5);
  if (diff === 0) return "Today " + hm;
  if (diff === 1) return "Yesterday " + hm;
  return d.toISOString().slice(0, 10);
}
