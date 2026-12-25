import { test } from "node:test";
import assert from "node:assert/strict";
import { slugify, escTitle, docLink, today, isUrl } from "./util.js";

test("slugify makes short lowercase ids and never returns an empty string", () => {
  assert.equal(slugify("Hello, World! 2026"), "hello-world-2026");
  assert.equal(slugify("---"), "untitled");
  assert.equal(slugify("a".repeat(100)).length, 60);
});

test("escTitle escapes angle brackets only", () => {
  assert.equal(escTitle("<b>Tom & Jerry</b>"), "&lt;b&gt;Tom & Jerry&lt;/b&gt;");
});

test("docLink encodes the page name, including parentheses", () => {
  assert.equal(docLink("a b/c (1)"), "#doc:a%20b%2Fc%20%281%29");
});

test("today is an ISO date", () => assert.match(today(), /^\d{4}-\d{2}-\d{2}$/));

test("isUrl accepts http(s) links without spaces", () => {
  assert.equal(isUrl("https://example.com/a?b=1"), true);
  assert.equal(isUrl("ftp://example.com"), false);
  assert.equal(isUrl("https://exa mple.com"), false);
  assert.equal(isUrl(42), false);
});
