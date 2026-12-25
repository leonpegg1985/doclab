import { test } from "node:test";
import assert from "node:assert/strict";
import { titleFrom, slimSource, chatText, exportPayload, parseImport, mergeImported, chatToMarkdown, relTime, sanitizeChat } from "./chats.js";

const chat = () => ({ id: "c1", title: "T", created: 1, updated: 2, model: "m",
  messages: [{ role: "user", content: "q", t: 1 }, { role: "assistant", content: "a", raw: "a", sources: [{ doc: "d", heading: "h", text: "t" }], t: 2 }] });

test("titleFrom collapses whitespace, shortens long questions and has a default", () => {
  assert.equal(titleFrom("  hello   world "), "hello world");
  assert.equal(titleFrom(""), "New chat");
  assert.equal(titleFrom(undefined), "New chat");
  const long = titleFrom("x".repeat(100));
  assert.equal(long.length, 58);
  assert.ok(long.endsWith("…"));
});

test("slimSource keeps only safe fields and http(s) links", () => {
  assert.deepEqual(slimSource({ doc: "d", heading: "h", url: "javascript:alert(1)", text: "t", via: "graph", extra: 1 }), { doc: "d", heading: "h", text: "t", via: "graph" });
  assert.equal(slimSource({ doc: "d", url: "https://a.b" }).url, "https://a.b");
  assert.equal(slimSource({ doc: "d", via: "other" }).via, undefined);
});

test("chatText is lowercase text of the title and every message", () => assert.equal(chatText(chat()), "t q a"));

test("exportPayload is tagged and embeds a linked project only when it has files", () => {
  const p = exportPayload([chat()], () => ({ name: "P", files: { "a.js": { content: "1", lang: "js", t: 1 } } }));
  assert.equal(p.app, "doclab");
  assert.equal(p.type, "chat-history");
  assert.equal(p.version, 1);
  assert.equal(p.chats[0].project.name, "P");
  assert.equal(exportPayload([chat()], () => ({ name: "P", files: {} })).chats[0].project, undefined);
});

test("an exported file imports back to the same chat", () => {
  const { chats, invalid } = parseImport(JSON.stringify(exportPayload([chat()])), () => "new-id");
  assert.equal(invalid, 0);
  assert.equal(chats.length, 1);
  assert.equal(chats[0].id, "c1");
  assert.deepEqual(chats[0].messages.map(m => [m.role, m.content]), [["user", "q"], ["assistant", "a"]]);
});

test("parseImport accepts a bare array or a single chat, and rejects other files", () => {
  assert.equal(parseImport(JSON.stringify([chat()]), () => "x").chats.length, 1);
  assert.equal(parseImport(JSON.stringify(chat()), () => "x").chats.length, 1);
  assert.throws(() => parseImport("nope", () => "x"), /not valid JSON/);
  assert.throws(() => parseImport(JSON.stringify({ type: "something-else" }), () => "x"), /not a chat history/);
  assert.throws(() => parseImport(JSON.stringify({ hello: 1 }), () => "x"), /doesn't look like/);
});

test("chats without usable messages are counted as invalid", () => {
  const r = parseImport(JSON.stringify([chat(), { messages: [{ role: "system", content: "x" }] }, { nope: 1 }]), () => "x");
  assert.equal(r.chats.length, 1);
  assert.equal(r.invalid, 2);
});

test("sanitizeChat drops unknown roles, assigns an id and builds a title when missing", () => {
  const c = sanitizeChat({ messages: [{ role: "user", content: "What is a closure?" }, { role: "tool", content: "x" }] }, () => "made-up");
  assert.equal(c.id, "made-up");
  assert.equal(c.title, "What is a closure?");
  assert.equal(c.messages.length, 1);
});

test("mergeImported skips identical chats and imports changed ones as copies", () => {
  const existing = new Map([["c1", chat()]]);
  assert.deepEqual(mergeImported(existing, [chat()], () => "copy"), { toPut: [], added: 0, copied: 0, skipped: 1 });
  const changed = { ...chat(), updated: 99 };
  const r = mergeImported(existing, [changed], () => "copy");
  assert.equal(r.copied, 1);
  assert.equal(r.toPut[0].id, "copy");
  assert.equal(r.toPut[0].title, "T (imported)");
  assert.equal(mergeImported(new Map(), [chat()], () => "copy").added, 1);
});

test("chatToMarkdown lists messages, sources and project files", () => {
  const md = chatToMarkdown(chat(), { name: "Demo", files: { "a.js": { content: "let a = 1;\n", lang: "js" } } });
  assert.match(md, /^# T\n/);
  assert.match(md, /## You\n\nq/);
  assert.match(md, /## Assistant\n\na/);
  assert.match(md, /\*\*Sources\*\*\n\n1\. d › h/);
  assert.match(md, /## Project: Demo/);
  assert.match(md, /### a\.js\n\n```js\nlet a = 1;\n```/);
});

test("chatToMarkdown switches fences when the code contains backticks", () => {
  const md = chatToMarkdown(chat(), { name: "P", files: { "r.md": { content: "```js\nx\n```", lang: "md" } } });
  assert.match(md, /~~~~md/);
});

test("relTime says Today for recent times and shows a date for older ones", () => {
  const now = new Date("2026-12-25T12:00:00").getTime();
  assert.match(relTime(now - 30_000, now), /^Today/);
  assert.match(relTime(now - 86_400_000 * 3, now), /^\d{4}-\d{2}-\d{2}$/);
  assert.match(relTime(now - 86_400_000 * 400, now), /^\d{4}-\d{2}-\d{2}$/);
});
