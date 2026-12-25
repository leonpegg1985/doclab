import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, mount, record, settle } from "../testing";
import "../index";
import { renderMarkdown } from "./index";

type Md = HTMLElement & { root: ShadowRoot; value: string; flush(): void };
const html = (md: string) => { const m = mount<Md>("<dl-markdown></dl-markdown>"); m.value = md; m.flush(); return m.root.querySelector(".md")!.innerHTML; };

test("markdown: headings, emphasis, inline code and paragraphs", () => {
  assert.equal(html("# Title\n\nSome **bold** and *it* and `code`."), "<h1>Title</h1>\n<p>Some <strong>bold</strong> and <em>it</em> and <code>code</code>.</p>");
  cleanup();
});
test("markdown: lists, numbered lists, quotes, rules and strikethrough", () => {
  const out = html("- a\n- b\n\n1. one\n2. two\n\n> quoted\n\n---\n\n~~gone~~");
  assert.match(out, /<ul><li>a<\/li><li>b<\/li><\/ul>/);
  assert.match(out, /<ol><li>one<\/li><li>two<\/li><\/ol>/);
  assert.match(out, /<blockquote>/);
  assert.match(out, /<hr>/);
  assert.match(out, /<del>gone<\/del>/);
  cleanup();
});
test("markdown: raw html is shown as text, never run", () => {
  const out = html("<script>alert(1)</script> and <img src=x onerror=alert(1)>");
  assert.ok(!out.includes("<script"));
  assert.ok(!out.includes("<img"));
  assert.match(out, /&lt;script&gt;/);
  cleanup();
});
test("markdown: links keep safe addresses only; other sites open in a new tab", () => {
  const out = html("[ok](https://example.org/x) [bad](javascript:alert(1))");
  assert.match(out, /<a href="https:\/\/example.org\/x" target="_blank" rel="noopener noreferrer">ok<\/a>/);
  assert.ok(!out.includes('href="javascript'));
  cleanup();
});
test("markdown: fenced code becomes a dl-code-block with its language; plain-code leaves a pre", async () => {
  const m = mount<Md>("<dl-markdown></dl-markdown>");
  m.value = "text\n\n```js\nconst a = 1;\n```\n"; m.flush(); await settle();
  const block = m.root.querySelector("dl-code-block") as HTMLElement & { code: string };
  assert.ok(block);
  assert.equal(block.getAttribute("language"), "js");
  assert.equal(block.code, "const a = 1;");
  const p = mount<Md>("<dl-markdown plain-code></dl-markdown>");
  p.value = "```js\nx\n```"; p.flush();
  assert.equal(p.root.querySelector("dl-code-block"), null);
  assert.ok(p.root.querySelector("pre"));
  cleanup();
});
test("markdown: tables", () => {
  const out = html("| a | b |\n|---|---|\n| 1 | 2 |");
  assert.match(out, /<table>/);
  assert.match(out, /<th>a<\/th>/);
  assert.match(out, /<td>2<\/td>/);
  cleanup();
});
test("markdown: link clicks send a cancelable dl-link first", () => {
  const m = mount<Md>("<dl-markdown></dl-markdown>");
  m.value = "[docs](#doc:intro)"; m.flush();
  const seen = record(m, "dl-link");
  m.addEventListener("dl-link", e => e.preventDefault());
  const a = m.root.querySelector("a")!;
  const notPrevented = a.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, composed: true }));
  assert.equal(seen.length, 1);
  assert.equal((seen[0] as CustomEvent).detail.href, "#doc:intro");
  assert.equal(notPrevented, false);
  cleanup();
});
test("markdown: the value renders at most once per frame while streaming, and flush renders at once", async () => {
  const m = mount<Md>("<dl-markdown></dl-markdown>");
  m.value = "a"; m.value = "ab"; m.value = "abc";
  assert.equal(m.root.querySelector(".md")!.textContent, "");
  await new Promise<void>(r => requestAnimationFrame(() => r()));
  assert.equal(m.root.querySelector(".md")!.textContent, "abc");
  cleanup();
});
test("markdown: the element's own text is the Markdown when no value is set", async () => {
  const m = mount<Md>("<dl-markdown>**hi**</dl-markdown>");
  m.flush();
  assert.match(m.root.querySelector(".md")!.innerHTML, /<strong>hi<\/strong>/);
  cleanup();
});
test("markdown: configure() plugs in another converter, always sanitised, and null goes back", () => {
  const Md = customElements.get("dl-markdown") as unknown as { configure(c: unknown): void };
  Md.configure({ parse: (s: string) => `<p class=x>${s}</p><script>x</script>`, sanitize: (h: string) => h.replace(/<script>.*<\/script>/, "") });
  const m = mount<Md>("<dl-markdown></dl-markdown>");
  m.value = "hello"; m.flush();
  assert.equal(m.root.querySelector(".md")!.innerHTML, '<p class="x">hello</p>');
  Md.configure(null);
  m.value = "again"; m.flush();
  assert.equal(m.root.querySelector(".md")!.innerHTML, "<p>again</p>");
  cleanup();
});
test("renderMarkdown is also available as a function", () => {
  assert.equal(renderMarkdown("**x**"), "<p><strong>x</strong></p>");
});
