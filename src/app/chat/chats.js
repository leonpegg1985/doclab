// Chat history helpers: titles, import validation/merging and Markdown export. Pure functions (no DOM).
import { sanitizeProject, projectToExport } from "../project/project.js";

const MAX_CHATS = 500, MAX_MSGS = 5000, MAX_TEXT = 200_000;
const str = (v, n) => String(v ?? "").slice(0, n);
const num = v => (Number.isFinite(Number(v)) && Number(v) > 0 ? Number(v) : 0);

export const titleFrom = q => {
  const t = String(q || "").replace(/\s+/g, " ").trim();
  return !t ? "New chat" : t.length > 60 ? t.slice(0, 57) + "…" : t;
};

export const slimSource = s => ({
  doc: str(s?.doc, 300),
  heading: str(s?.heading, 200),
  ...(typeof s?.url === "string" && /^https?:\/\//i.test(s.url) ? { url: s.url.slice(0, 1000) } : {}),
  text: str(s?.text, 400),
  ...(s?.via === "graph" || s?.via === "text+graph" ? { via: s.via } : {}),
});

export const chatText = c => (c.title + " " + c.messages.map(m => m.content).join(" ")).toLowerCase();

// getProject(chat) may return the linked coding project; it is embedded in the exported chat.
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

export function relTime(t, now = Date.now()) {
  const d = new Date(t), n = new Date(now);
  const day = x => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(n) - day(d)) / 86400000);
  const hm = d.toTimeString().slice(0, 5);
  if (diff === 0) return "Today " + hm;
  if (diff === 1) return "Yesterday " + hm;
  return d.toISOString().slice(0, 10);
}
