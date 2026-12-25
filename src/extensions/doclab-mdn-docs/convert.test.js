import { test } from "node:test";
import assert from "node:assert/strict";
import { macroToText, cleanMdnBody, mdnFrontMatter, mdnPageText, MDN_SECTIONS } from "./convert.js";

test("macros that name an API become inline code", () => {
  assert.equal(macroToText("domxref", ["Fetch API"]), "`Fetch API`");
  assert.equal(macroToText("jsxref", ["Array", "arrays"]), "`arrays`");
  assert.equal(macroToText("HTMLElement", ["div"]), "`<div>`");
  assert.equal(macroToText("glossary", ["CSS"]), "CSS");
});

test("status macros and unknown macros", () => {
  assert.equal(macroToText("experimental_inline", []), "*(Experimental)*");
  assert.equal(macroToText("deprecated_inline", []), "*(Deprecated)*");
  assert.equal(macroToText("SomethingElse", ["x"]), "");
});

test("cleanMdnBody rewrites macros and callouts but leaves code blocks alone", () => {
  const out = cleanMdnBody("Use {{domxref(\"Foo\")}} now.\n\n> [!WARNING]\n> careful\n\n```js\n{{notAMacro}}\n```\n\n\n\nend");
  assert.match(out, /Use `Foo` now\./);
  assert.match(out, /> \*\*Warning:\*\*/);
  assert.match(out, /```js\n\{\{notAMacro\}\}\n```/);
  assert.doesNotMatch(out, /\n{3,}/);
});

test("links to other MDN pages point at the library; other site links point at the live site", () => {
  assert.match(cleanMdnBody("[x](/en-US/docs/Web/API/Fetch_API#usage)"), /\[x\]\(#doc:Web\/API\/Fetch_API\)/);
  assert.equal(cleanMdnBody("[b](/en-US/blog/post/)"), "[b](https://developer.mozilla.org/en-US/blog/post/)");
  assert.equal(cleanMdnBody("[ext](//cdn.example/x)"), "[ext](//cdn.example/x)");
  assert.equal(cleanMdnBody("[rel](./other)"), "[rel](./other)");
});

test("mdnFrontMatter reads the title, slug and page type", () => {
  const fm = mdnFrontMatter("---\ntitle: \"Array.from()\"\nslug: /Web/JavaScript/Reference/Global_Objects/Array/from\npage-type: javascript-static-method\n---\nBody");
  assert.deepEqual(fm, { title: "Array.from()", slug: "Web/JavaScript/Reference/Global_Objects/Array/from", pageType: "javascript-static-method" });
  assert.deepEqual(mdnFrontMatter("no front matter"), {});
});

test("mdnPageText adds a heading, escapes the title and ends with the source line", () => {
  const t = mdnPageText("<b>", "Web/CSS/color", "Body {{jsxref(\"Array\")}}");
  assert.match(t, /^# &lt;b&gt;\n\nBody `Array`/);
  assert.match(t, /Source: \[MDN Web Docs\]\(https:\/\/developer\.mozilla\.org\/en-US\/docs\/Web\/CSS\/color\)/);
});

test("every section is a folder name that can be appended to files/en-us/", () => {
  assert.ok(MDN_SECTIONS.length >= 9);
  for (const s of MDN_SECTIONS) assert.match(s.path, /^[a-z_]+(\/[a-z_]+)?$/);
});
