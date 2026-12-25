
export type TokenType = "plain" | "keyword" | "string" | "comment" | "number" | "literal" | "tag" | "attr" | "variable";
export interface Token { type: TokenType; text: string }
/** Turns code into coloured pieces; returns null when the language is not known (the code is then shown without colour). */
export type Highlighter = (code: string, language: string) => Token[] | null;

interface Lang { line?: string[]; block?: [string, string][]; strings: string[]; keywords: string[]; literals?: string[]; ci?: boolean; variables?: boolean; atRules?: boolean; hash?: boolean }

const Q1 = "'", Q2 = '"';
const JS: Lang = {
  line: ["//"], block: [["/*", "*/"]], strings: [Q2, Q1, "`"],
  keywords: "abstract async await break case catch class const continue debugger default delete do else enum export extends finally for from function if implements import in instanceof interface let new of override private protected public readonly return static super switch this throw try type typeof var void while with yield as declare namespace satisfies keyof".split(" "),
  literals: ["true", "false", "null", "undefined", "NaN", "Infinity"],
};
const PY: Lang = {
  line: ["#"], strings: [Q2.repeat(3), Q1.repeat(3), Q2, Q1],
  keywords: "and as assert async await break class continue def del elif else except finally for from global if import in is lambda nonlocal not or pass raise return try while with yield match case self".split(" "),
  literals: ["True", "False", "None"],
};
const SH: Lang = {
  line: ["#"], strings: [Q2, Q1], variables: true,
  keywords: "if then else elif fi for while until do done case esac function in select time echo cd export source alias unset local return exit set sudo".split(" "),
};
const CSS: Lang = { block: [["/*", "*/"]], strings: [Q2, Q1], keywords: [], atRules: true, hash: true };
const SQL: Lang = {
  line: ["--"], block: [["/*", "*/"]], strings: [Q1, Q2], ci: true,
  keywords: "select from where insert into values update set delete create table drop alter add index join left right inner outer on group by order having limit offset as and or not null is in like between union all distinct primary key foreign references default unique exists case when then else end".split(" "),
  literals: ["true", "false"],
};
const JSON_: Lang = { strings: [Q2], keywords: [], literals: ["true", "false", "null"] };
const C: Lang = {
  line: ["//"], block: [["/*", "*/"]], strings: [Q2, Q1],
  keywords: "auto break case char const continue default do double else enum extern float for goto if inline int long register return short signed sizeof static struct switch typedef union unsigned void volatile while class namespace template typename public private protected virtual new delete using fn let mut impl trait pub use mod match loop where".split(" "),
  literals: ["true", "false", "null", "nullptr", "NULL"],
};
const LANGS: Record<string, Lang> = {
  js: JS, javascript: JS, jsx: JS, mjs: JS, ts: JS, typescript: JS, tsx: JS, json: JSON_, jsonc: JSON_,
  py: PY, python: PY, sh: SH, bash: SH, shell: SH, zsh: SH, css: CSS, scss: CSS, sql: SQL,
  c: C, cpp: C, "c++": C, h: C, java: C, cs: C, "c#": C, go: C, rust: C, rs: C, php: C, kotlin: C, swift: C,
};

const isWord = (ch: string): boolean => /[A-Za-z0-9_$]/.test(ch);

function tokenize(code: string, lang: Lang): Token[] {
  const out: Token[] = [], keywords = new Set(lang.keywords), literals = new Set(lang.literals ?? []);
  let i = 0, plain = "";
  const flush = () => { if (plain) { out.push({ type: "plain", text: plain }); plain = ""; } };
  const push = (type: TokenType, text: string) => { flush(); out.push({ type, text }); };
  while (i < code.length) {
    const rest = code.slice(i), ch = code[i]!;
    const line = lang.line?.find(s => rest.startsWith(s));
    if (line) { const end = code.indexOf("\n", i); const stop = end < 0 ? code.length : end; push("comment", code.slice(i, stop)); i = stop; continue; }
    const block = lang.block?.find(([s]) => rest.startsWith(s));
    if (block) { const end = code.indexOf(block[1], i + block[0].length); const stop = end < 0 ? code.length : end + block[1].length; push("comment", code.slice(i, stop)); i = stop; continue; }
    const quote = lang.strings.find(q => rest.startsWith(q));
    if (quote) {
      let j = i + quote.length;
      while (j < code.length && !code.startsWith(quote, j)) { if (code[j] === "\\") j++; if (quote.length === 1 && code[j] === "\n" && quote !== "`") break; j++; }
      const stop = Math.min(code.length, j + (code.startsWith(quote, j) ? quote.length : 0));
      push("string", code.slice(i, stop)); i = stop; continue;
    }
    if (lang.variables && ch === "$") { const m = /^\$(\{[^}]*\}|\w+|[?#@*$!])/.exec(rest); if (m) { push("variable", m[0]); i += m[0].length; continue; } }
    if (lang.atRules && ch === "@") { const m = /^@[\w-]+/.exec(rest); if (m) { push("keyword", m[0]); i += m[0].length; continue; } }
    if (lang.hash && ch === "#") { const m = /^#[0-9a-fA-F]{3,8}\b/.exec(rest); if (m) { push("number", m[0]); i += m[0].length; continue; } }
    if (/[0-9]/.test(ch) && (i === 0 || !isWord(code[i - 1]!))) { const m = /^(0[xX][0-9a-fA-F_]+|\d[\d_]*(\.\d+)?([eE][+-]?\d+)?[a-zA-Z%]*)/.exec(rest); if (m) { push("number", m[0]); i += m[0].length; continue; } }
    if (/[A-Za-z_$]/.test(ch) && (i === 0 || !isWord(code[i - 1]!))) {
      const m = /^[A-Za-z_$][\w$]*/.exec(rest)!, word = lang.ci ? m[0].toLowerCase() : m[0];
      if (keywords.has(word)) { push("keyword", m[0]); i += m[0].length; continue; }
      if (literals.has(m[0])) { push("literal", m[0]); i += m[0].length; continue; }
      plain += m[0]; i += m[0].length; continue;
    }
    plain += ch; i++;
  }
  flush();
  return out;
}

function markup(code: string): Token[] {
  const out: Token[] = [];
  const re = /<!--[\s\S]*?(?:-->|$)|<\/?[A-Za-z][^\s>/]*(?:\s+[^>]*?)?\/?>|<![^>]*>/g;
  let last = 0, m: RegExpExecArray | null;
  const text = (s: string) => { if (s) out.push({ type: "plain", text: s }); };
  while ((m = re.exec(code))) {
    text(code.slice(last, m.index));
    const tag = m[0];
    if (tag.startsWith("<!--")) out.push({ type: "comment", text: tag });
    else {
      const head = /^<\/?[A-Za-z][^\s>/]*/.exec(tag);
      if (!head) out.push({ type: "tag", text: tag });
      else {
        out.push({ type: "tag", text: head[0] });
        const attrs = tag.slice(head[0].length), ar = /(\s+)([^\s=>/]+)(\s*=\s*)?("[^"]*"|'[^']*'|[^\s>]+)?|(\/?>)|(\s+)/g;
        let a: RegExpExecArray | null, pos = 0;
        while ((a = ar.exec(attrs)) && a[0] !== "") {
          if (a.index > pos) out.push({ type: "plain", text: attrs.slice(pos, a.index) });
          if (a[5]) out.push({ type: "tag", text: a[5] });
          else if (a[2]) { out.push({ type: "plain", text: a[1] ?? "" }, { type: "attr", text: a[2] }); if (a[3]) out.push({ type: "plain", text: a[3] }); if (a[4]) out.push({ type: "string", text: a[4] }); }
          else out.push({ type: "plain", text: a[0] });
          pos = a.index + a[0].length;
        }
        if (pos < attrs.length) out.push({ type: "plain", text: attrs.slice(pos) });
      }
    }
    last = m.index + tag.length;
  }
  text(code.slice(last));
  return out;
}

/** A small built-in colourer for common languages (JavaScript/TypeScript, JSON, Python, shell, CSS, SQL, HTML/XML and C-like languages). */
export const highlight: Highlighter = (code, language) => {
  const name = language.trim().toLowerCase();
  if (name === "html" || name === "xml" || name === "svg" || name === "vue") return markup(code);
  const lang = LANGS[name];
  return lang ? tokenize(code, lang) : null;
};

/** Splits tokens into lines, so a comment or string that runs over several lines is still coloured on each of them. */
export function toLines(tokens: readonly Token[]): Token[][] {
  const lines: Token[][] = [[]];
  for (const t of tokens) {
    t.text.split("\n").forEach((part, i) => {
      if (i > 0) lines.push([]);
      if (part) lines.at(-1)!.push({ type: t.type, text: part });
    });
  }
  return lines;
}
