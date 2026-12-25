// The examples written in the doc comments of core/util.js, core/hooks.js, core/zip.js and chat/chats.js, run for real, so the documentation cannot drift from the code.
import { test } from "node:test";
import assert from "node:assert/strict";
import { docLink, escTitle, isUrl, slugify } from "./util.js";
import { hooks } from "./hooks.js";
import { readZip, writeZip } from "./zip.js";
import { chatToMarkdown, mergeImported, parseImport, relTime, slimSource, titleFrom } from "../chat/chats.js";

test("util examples", () => {
  assert.equal(slugify("How do closures work?"), "how-do-closures-work");
  assert.equal(slugify("???"), "untitled");
  assert.equal(slugify("a".repeat(80)).length, 60);
  assert.equal(escTitle("Use <b> sparingly"), "Use &lt;b&gt; sparingly");
  assert.equal(docLink("research/how-to (v2)"), "#doc:research%2Fhow-to%20%28v2%29");
  assert.equal(isUrl("https://example.org/a"), true);
  assert.equal(isUrl("ftp://example.org"), false);
});
test("hooks example", async () => {
  const off = hooks.on("chat:output", text => text.replaceAll("teh", "the"), "my-extension");
  assert.equal(await hooks.filter("chat:output", "teh answer", { question: "q" }), "the answer");
  off();
  assert.equal(await hooks.filter("chat:output", "teh answer"), "teh answer");
  hooks.on("chat:output", () => "x", "my-extension");
  hooks.off("my-extension");
  assert.equal(hooks.has("chat:output"), false);
});
test("zip example", async () => {
  const files = await readZip(writeZip([["notes/a.md", "# A"], ["data.bin", new Uint8Array([1, 2])]]));
  assert.deepEqual([...files.keys()], ["notes/a.md", "data.bin"]);
  assert.equal(new TextDecoder().decode(files.get("notes/a.md")), "# A");
  await assert.rejects(readZip(new Uint8Array([1, 2, 3])), /Not a valid zip file/);
});
test("chats examples", () => {
  assert.equal(titleFrom("  How do   closures\n work? "), "How do closures work?");
  assert.equal(titleFrom(""), "New chat");
  assert.equal(titleFrom("x".repeat(100)).length, 58);
  assert.deepEqual(slimSource({ doc: "Scope", heading: "Intro", url: "javascript:x", text: "…", score: 3 }), { doc: "Scope", heading: "Intro", text: "…" });
  const existing = new Map([["c1", { id: "c1", updated: 5, messages: [1, 2] }]]);
  const r = mergeImported(existing, [{ id: "c1", updated: 5, messages: [1, 2], title: "T" }, { id: "c1", updated: 9, messages: [1, 2, 3], title: "T" }, { id: "c2", updated: 1, messages: [1], title: "U" }], () => "copy");
  assert.deepEqual([r.added, r.copied, r.skipped], [1, 1, 1]);
  assert.equal(r.toPut[0].title, "T (imported)");
  const { chats, invalid } = parseImport(JSON.stringify({ type: "chat-history", chats: [{ messages: [{ role: "user", content: "hi" }] }, { messages: [] }] }), () => "id");
  assert.deepEqual([chats.length, invalid], [1, 1]);
  assert.throws(() => parseImport("not json", () => "id"), /not valid JSON/);
  const md = chatToMarkdown({ title: "Closures", model: "Qwen", updated: Date.UTC(2026, 11, 25), messages: [{ role: "user", content: "Q" }, { role: "assistant", content: "A", sources: [{ doc: "Scope", heading: "Intro" }, { doc: "MDN", url: "https://m.org/x" }] }] });
  assert.match(md, /^# Closures\n\n_Exported from DocLab on 2026-12-25 · Qwen_/);
  assert.match(md, /1\. Scope › Intro\n2\. \[MDN\]\(https:\/\/m\.org\/x\)/);
  const now = new Date(2026, 11, 25, 15).getTime();
  assert.equal(relTime(new Date(2026, 11, 25, 10, 5).getTime(), now), "Today 10:05");
  assert.equal(relTime(new Date(2026, 11, 24, 10, 5).getTime(), now), "Yesterday 10:05");
  assert.equal(relTime(new Date(2026, 11, 1, 10, 5).getTime(), now), new Date(2026, 11, 1, 10, 5).toISOString().slice(0, 10));
});
