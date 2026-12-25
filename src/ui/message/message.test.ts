import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { clipboard, cleanup, inner, mount, record, settle } from "../testing";
import "../index";

type Msg = HTMLElement & { root: ShadowRoot; value: string; sources: unknown[]; streaming: boolean; flash(): void };
const details = (m: Msg) => inner<HTMLDetailsElement>(m, "details");

test("message: a user message shows plain text with its line breaks and no markdown", () => {
  const m = mount<Msg>("<dl-message author='user'></dl-message>");
  m.value = "**not bold**\nsecond";
  assert.equal(inner(m, ".plain").textContent, "**not bold**\nsecond");
  assert.equal(m.getAttribute("aria-label"), "You");
  cleanup();
});
test("message: an assistant message is formatted through dl-markdown", async () => {
  const m = mount<Msg>("<dl-message></dl-message>");
  m.value = "Hello **there**";
  await settle();
  const md = inner<HTMLElement & { flush(): void; root: ShadowRoot }>(m, "dl-markdown"); md.flush();
  assert.match(md.root.innerHTML, /<strong>there<\/strong>/);
  assert.equal(m.getAttribute("role"), "article");
  assert.equal(m.getAttribute("aria-label"), "Assistant");
  cleanup();
});
test("message: <think> becomes a Reasoning section, open while thinking and folded when done", async () => {
  const m = mount<Msg>("<dl-message></dl-message>");
  m.value = "<think>step one";
  assert.equal(details(m).hidden, false);
  assert.equal(details(m).open, true);
  assert.equal(inner(m, ".think-text").textContent, "step one");
  m.value = "<think>step one</think>The answer";
  await settle();
  assert.equal(details(m).open, false);
  assert.equal(inner(m, ".think-text").textContent, "step one");
  cleanup();
});
test("message: what the reader opens or closes is kept while the text keeps changing", async () => {
  const m = mount<Msg>("<dl-message></dl-message>");
  m.value = "<think>a";
  await settle();
  details(m).open = false; await settle();
  m.value = "<think>a b";
  assert.equal(details(m).open, false);
  cleanup();
});
test("message: hide-reasoning shows only Thinking… while the model thinks", () => {
  const m = mount<Msg>("<dl-message hide-reasoning></dl-message>");
  m.value = "<think>secret";
  assert.equal(details(m).hidden, true);
  assert.equal(inner(m, ".live").hidden, false);
  assert.equal(inner(m, ".live").textContent, "Thinking");
  m.value = "<think>secret</think>done";
  assert.equal(inner(m, ".live").hidden, true);
  cleanup();
});
test("message: streaming shows a caret", () => {
  const m = mount<Msg>("<dl-message></dl-message>");
  assert.equal(inner(m, ".caret").hidden, true);
  m.streaming = true;
  assert.equal(inner(m, ".caret").hidden, false);
  m.streaming = false;
  assert.equal(inner(m, ".caret").hidden, true);
  cleanup();
});
test("message: copyable copies only the answer, not the reasoning, and sends dl-copy", async () => {
  const m = mount<Msg>("<dl-message copyable></dl-message>");
  m.value = "<think>hidden thoughts</think>  The answer  ";
  const copies = record(m, "dl-copy");
  const btn = inner<HTMLElement>(m, "dl-icon-button");
  assert.equal(btn.hidden, false);
  btn.click();
  await settle();
  assert.equal(clipboard.text, "The answer");
  assert.deepEqual((copies[0] as CustomEvent).detail, { ok: true });
  cleanup();
});
test("message: sources are links (with an address) or buttons that send dl-source", () => {
  const m = mount<Msg>("<dl-message></dl-message>");
  m.value = "see [1]";
  m.sources = [{ title: "Scope", detail: "Intro" }, { title: "MDN", url: "https://developer.mozilla.org/x", kind: "web" }, { title: "Graph", kind: "graph" }];
  const items = [...inner(m, ".sources").children] as HTMLElement[];
  assert.deepEqual(items.map(i => i.localName), ["button", "a", "button"]);
  assert.match(items[0]!.textContent ?? "", /\[1\] Scope.*Intro/);
  assert.equal(items[1]!.getAttribute("href"), "https://developer.mozilla.org/x");
  assert.equal(items[1]!.getAttribute("target"), "_blank");
  const picked = record(m, "dl-source");
  items[2]!.click();
  assert.equal((picked[0] as CustomEvent).detail.index, 2);
  assert.equal((picked[0] as CustomEvent).detail.source.title, "Graph");
  cleanup();
});
test("message: the actions slot is shown only when something is in it (or copyable)", async () => {
  const m = mount<Msg>("<dl-message></dl-message>");
  assert.equal(inner(m, ".actions").classList.contains("has-actions"), false);
  const b = document.createElement("button"); b.slot = "actions"; m.append(b);
  await settle();
  assert.equal(inner(m, ".actions").classList.contains("has-actions"), true);
  cleanup();
});
test("message: flash sets the attribute for a moment", async () => {
  const m = mount<Msg>("<dl-message></dl-message>");
  m.flash();
  assert.equal(m.hasAttribute("flash"), true);
  cleanup();
});
