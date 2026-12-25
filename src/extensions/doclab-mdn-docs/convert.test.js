import { test } from "node:test";
import assert from "node:assert/strict";
import { macroToText, cleanMdnBody, mdnFrontMatter, mdnPageText, MDN_SECTIONS, mdnApi, mdnApiName, mdnApiType, mdnMeta, mdnSection, mdnSyntax } from "./convert.js";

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

test("page types become api types; guides stay documentation", () => {
  const types = { "javascript-static-method": "api-method", "javascript-instance-method": "api-method", "web-api-instance-method": "api-method", "javascript-constructor": "api-constructor",
    "javascript-function": "api-function", "css-function": "api-function", "javascript-instance-accessor-property": "api-property", "css-property": "api-property", "web-api-event": "api-event",
    "javascript-class": "api-class", "web-api-interface": "api-class", "html-element": "api-element", "html-attribute": "api-attribute", "css-at-rule": "api-reference",
    guide: "documentation", "landing-page": "documentation", glossary: "documentation", "": "documentation" };
  for (const [pt, type] of Object.entries(types)) assert.equal(mdnApiType(pt), type, pt);
});

test("a slug names its section", () => {
  assert.deepEqual(mdnSection("Web/JavaScript/Reference/Global_Objects/Array/map"), { library: "JavaScript", tag: "javascript" });
  assert.deepEqual(mdnSection("Web/API/Fetch_API"), { library: "Web APIs", tag: "web-api" });
  assert.deepEqual(mdnSection("Glossary/Cache"), { library: "Glossary", tag: "glossary" });
  assert.deepEqual(mdnSection("Something/Else"), { library: "MDN Web Docs", tag: "web" });
});

test("titles are turned into the name of what they document", () => {
  assert.equal(mdnApiName("Window: fetch() method"), "Window.fetch()");
  assert.equal(mdnApiName("Element: id property"), "Element.id");
  assert.equal(mdnApiName("Array() constructor"), "new Array()");
  assert.equal(mdnApiName("Array.prototype.map()"), "Array.prototype.map()");
  assert.equal(mdnApiName("Fetch API"), "Fetch API");
});

test("the api property is the name with the parameters from the Syntax section", () => {
  assert.equal(mdnSyntax("Intro\n\n## Syntax\n\n```js-nolint\nmap(callbackFn)\nmap(callbackFn, thisArg)\n```\n"), "map(callbackFn)");
  assert.equal(mdnSyntax("no syntax here"), "");
  const body = "## Syntax\n\n```js\nmap(callbackFn)\n```";
  assert.equal(mdnApi("Array.prototype.map()", body, "api-method"), "Array.prototype.map(callbackFn)");
  assert.equal(mdnApi("Window: fetch() method", "## Syntax\n\n```js\nfetch(resource, options)\n```", "api-method"), "Window.fetch(resource, options)");
  assert.equal(mdnApi("Array() constructor", "## Syntax\n\n```js\nnew Array(element1, elementN)\nArray(element1)\n```", "api-constructor"), "new Array(element1, elementN)");
  assert.equal(mdnApi("Array.from()", "", "api-method"), "Array.from()");
  assert.equal(mdnApi("CSS color", "", "api-property"), "CSS color");
  assert.equal(mdnApi("Using promises", body, "documentation"), "");
});

test("mdnMeta gives type, library, api, documentation and tags", () => {
  assert.deepEqual(mdnMeta({ title: "Array.from()", slug: "Web/JavaScript/Reference/Global_Objects/Array/from", pageType: "javascript-static-method", body: "## Syntax\n\n```js\nArray.from(arrayLike)\n```" }), {
    type: "api-method", library: "JavaScript", api: "Array.from(arrayLike)",
    documentation: "https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/from",
    page_type: "javascript-static-method", slug: "Web/JavaScript/Reference/Global_Objects/Array/from", tags: ["javascript", "mdn", "api", "javascript-static-method"],
  });
  const guide = mdnMeta({ title: "Closures", slug: "Web/JavaScript/Guide/Closures", pageType: "guide", body: "" });
  assert.equal(guide.type, "documentation");
  assert.equal("api" in guide, false);
  assert.deepEqual(guide.tags, ["javascript", "mdn", "guide"]);
});
