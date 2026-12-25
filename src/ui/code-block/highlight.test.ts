import { test } from "node:test";
import assert from "node:assert/strict";
import { highlight, toLines } from "./highlight.ts";

const types = (code: string, lang: string) => (highlight(code, lang) ?? []).filter(t => t.type !== "plain").map(t => `${t.type}:${t.text}`);
const text = (code: string, lang: string) => (highlight(code, lang) ?? []).map(t => t.text).join("");

test("unknown languages are not coloured", () => {
  assert.equal(highlight("let x", "klingon"), null);
  assert.equal(highlight("let x", ""), null);
});

test("JavaScript", () => {
  assert.deepEqual(types("const x = 'a' + 42; // hi", "js"), ["keyword:const", "string:'a'", "number:42", "comment:// hi"]);
  assert.deepEqual(types("if (true) return null", "ts"), ["keyword:if", "literal:true", "keyword:return", "literal:null"]);
  assert.deepEqual(types("/* a\nb */ x", "js"), ["comment:/* a\nb */"]);
  assert.deepEqual(types("`a ${b}`", "js"), ["string:`a ${b}`"]);
});

test("words that merely contain a keyword are not keywords", () => {
  assert.deepEqual(types("constant iffy x1", "js"), []);
  assert.deepEqual(types("a.if", "js"), ["keyword:if"]);
});

test("strings can hold escaped quotes and stop at the line end", () => {
  assert.deepEqual(types("'it\\'s' x", "js"), ["string:'it\\'s'"]);
  assert.deepEqual(types("'open\nconst", "js"), ["string:'open", "keyword:const"]);
});

test("Python, JSON, shell, CSS, SQL and C", () => {
  assert.deepEqual(types('x = """a\nb""" # c', "python"), ['string:"""a\nb"""', "comment:# c"]);
  assert.deepEqual(types('{"a": [1, 2.5, true, null]}', "json"), ['string:"a"', "number:1", "number:2.5", "literal:true", "literal:null"]);
  assert.deepEqual(types("echo $HOME # c", "sh"), ["keyword:echo", "variable:$HOME", "comment:# c"]);
  assert.deepEqual(types("@media (x) { color: #fff; margin: 4px }", "css"), ["keyword:@media", "number:#fff", "number:4px"]);
  assert.deepEqual(types("SELECT a FROM t -- c", "sql"), ["keyword:SELECT", "keyword:FROM", "comment:-- c"]);
  assert.deepEqual(types("int main() { return 0; }", "c"), ["keyword:int", "keyword:return", "number:0"]);
});

test("HTML tags, attributes, strings and comments", () => {
  assert.deepEqual(types('<!-- c --><a href="x" id=y>t</a>', "html"), ["comment:<!-- c -->", "tag:<a", "attr:href", 'string:"x"', "attr:id", "string:y", "tag:>", "tag:</a", "tag:>"]);
});

test("colouring never changes the text", () => {
  const samples: [string, string][] = [
    ["const x = 'a'; // c\n/* b\n*/", "js"], ['def f():\n  """d"""\n  return None', "python"], ['{"a": [1, true]}', "json"],
    ["a { color: #fff } /* x */", "css"], ["SELECT 1 -- x", "sql"], ['echo "$A" $B # c', "sh"], ['<div class="a">x &amp; <b>y</b></div><!-- c -->', "html"], ["int x = 0; // c", "c"], ["'unterminated", "js"], ["", "js"],
  ];
  for (const [code, lang] of samples) assert.equal(text(code, lang), code, `${lang}: ${code}`);
});

test("toLines splits tokens at line breaks and keeps a token's type on every line", () => {
  const lines = toLines([{ type: "comment", text: "/* a\nb */" }, { type: "plain", text: "\nx" }]);
  assert.deepEqual(lines, [[{ type: "comment", text: "/* a" }], [{ type: "comment", text: "b */" }], [{ type: "plain", text: "x" }]]);
  assert.deepEqual(toLines([]), [[]]);
});
