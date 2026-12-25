// Page metadata: YAML front matter ("properties", as used by Obsidian) parsing and writing.
// Supports the common YAML subset: scalars, quoted strings, inline [lists] and {maps}, block lists,
// nested maps, lists of maps and | / > block scalars. Anchors, tags and multi-document files are not supported.

const lineErr = (msg, line) => Object.assign(new Error(msg), { line: line + 1 });

function stripComment(s) {
  let q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q && !(q === '"' && s[i - 1] === "\\")) q = null; }
    else if (c === '"' || c === "'") { if (i === 0 || /[\s\[{,:]/.test(s[i - 1])) q = c; }
    else if (c === "#" && (i === 0 || /\s/.test(s[i - 1]))) return s.slice(0, i);
  }
  return s;
}
function balanced(s) {
  let d = 0, q = null;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { if (c === q && !(q === '"' && s[i - 1] === "\\")) q = null; }
    else if (c === '"' || c === "'") { if (i === 0 || /[\s\[{,:]/.test(s[i - 1])) q = c; }
    else if (c === "[" || c === "{") d++;
    else if (c === "]" || c === "}") d--;
  }
  return d <= 0;
}
function splitFlow(s) {
  const out = []; let d = 0, q = null, cur = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (q) { cur += c; if (c === q && !(q === '"' && s[i - 1] === "\\")) q = null; continue; }
    if (c === '"' || c === "'") { if (cur.trim() === "") q = c; cur += c; continue; }
    if (c === "[" || c === "{") d++;
    if (c === "]" || c === "}") d--;
    if (c === "," && d === 0) { out.push(cur); cur = ""; } else cur += c;
  }
  if (cur.trim() !== "" || out.length) out.push(cur);
  return out.map(x => x.trim()).filter(x => x !== "");
}
const unescapeDq = s => { try { return JSON.parse('"' + s + '"'); } catch { return s; } };

function parseScalar(s, ln = 0) {
  s = s.trim();
  if (s === "" || s === "~" || /^null$/i.test(s)) return null;
  if (/^true$/i.test(s)) return true;
  if (/^false$/i.test(s)) return false;
  if (/^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/.test(s) && !/^[-+]?0\d/.test(s)) return Number(s);
  if (s[0] === '"') { if (s.length < 2 || !s.endsWith('"')) throw lineErr("Unclosed double quote", ln); return unescapeDq(s.slice(1, -1)); }
  if (s[0] === "'") { if (s.length < 2 || !s.endsWith("'")) throw lineErr("Unclosed single quote", ln); return s.slice(1, -1).replace(/''/g, "'"); }
  if (s[0] === "[") { if (!s.endsWith("]")) throw lineErr("Unclosed [", ln); return splitFlow(s.slice(1, -1)).map(x => parseScalar(x, ln)); }
  if (s[0] === "{") {
    if (!s.endsWith("}")) throw lineErr("Unclosed {", ln);
    const o = {};
    for (const part of splitFlow(s.slice(1, -1))) {
      const i = part.indexOf(":");
      if (i < 0) throw lineErr(`Expected "key: value" in {…}`, ln);
      const k = part.slice(0, i).trim().replace(/^["']|["']$/g, "");
      if (k === "__proto__") continue;
      o[k] = parseScalar(part.slice(i + 1), ln);
    }
    return o;
  }
  return s;
}

const KEY = /^(?:"((?:[^"\\]|\\.)*)"|'((?:[^']|'')*)'|([^\s:#\[\]{},&*!|>'"%@`-][^:]*?|-[^\s:][^:]*?))\s*:(?:\s+(.*))?$/;

/**
 * Reads the YAML used in page properties (front matter). Supported: plain, quoted and block (`|`, `>`) strings, numbers, booleans, `null`, inline `[lists]` and `{maps}`,
 * block lists, nested maps and lists of maps. Not supported: anchors, tags and multi-document files.
 * @param {string} src The YAML text (without the `---` lines).
 * @returns {object} The properties as a plain object.
 * @throws {Error} For malformed YAML, with the 1-based `line` of the problem on the error, so an editor can point at it.
 * @example
 * parseYaml("title: Notes\ntags: [a, b]\ndone: false");   // { title: "Notes", tags: ["a", "b"], done: false }
 */
export function parseYaml(src) {
  const lines = src.replace(/\t/g, "  ").split(/\r?\n/);
  let i = 0;
  const skip = l => !l.trim() || l.trim().startsWith("#");
  const indentOf = l => l.length - l.trimStart().length;
  const nextIdx = j => { while (j < lines.length && skip(lines[j])) j++; return j; };
  const isSeq = t => t.startsWith("- ") || t === "-";

  function blockScalar(ind, indent) {
    const style = ind[0], chomp = ind.includes("-") ? "-" : ind.includes("+") ? "+" : "";
    const body = [];
    let bi = -1;
    while (i < lines.length) {
      const l = lines[i];
      if (l.trim() === "") { body.push(""); i++; continue; }
      const li = indentOf(l);
      if (li <= indent) break;
      if (bi < 0) bi = li;
      if (li < bi) break;
      body.push(l.slice(bi)); i++;
    }
    while (body.length && body.at(-1) === "") body.pop();
    let text = style === ">"
      ? body.join("\n").replace(/([^\n])\n(?=[^\n])/g, "$1 ")
      : body.join("\n");
    if (chomp !== "-") text += "\n";
    return text;
  }

  function valueAfter(rest, indent, ln) {
    if (rest === "") {
      const j = nextIdx(i);
      if (j < lines.length) {
        const ind2 = indentOf(lines[j]), t2 = lines[j].trim();
        if (ind2 > indent) { i = j; return isSeq(t2) ? parseSeq(ind2) : parseMap(ind2); }
        if (ind2 === indent && isSeq(t2)) { i = j; return parseSeq(indent); }
      }
      return null;
    }
    if (/^[|>][+-]?\d*$/.test(rest)) return blockScalar(rest, indent);
    if ((rest[0] === "[" || rest[0] === "{") && !balanced(rest)) {
      let acc = rest;
      while (!balanced(acc) && i < lines.length) acc += " " + stripComment(lines[i++].trim());
      if (!balanced(acc)) throw lineErr("Unclosed " + rest[0], ln);
      return parseScalar(acc, ln);
    }
    return parseScalar(rest, ln);
  }

  function parseMap(indent) {
    const obj = {};
    for (;;) {
      i = nextIdx(i);
      if (i >= lines.length) break;
      const line = lines[i], ind = indentOf(line);
      if (ind < indent) break;
      if (ind > indent) throw lineErr("Unexpected indentation", i);
      const t = stripComment(line.trim()).trimEnd();
      if (isSeq(t)) break;
      const m = t.match(KEY);
      if (!m) throw lineErr(`Expected "key: value" but found "${t.slice(0, 40)}"`, i);
      const key = m[1] !== undefined ? unescapeDq(m[1]) : m[2] !== undefined ? m[2].replace(/''/g, "'") : m[3];
      if (key === "__proto__") throw lineErr("Reserved key __proto__", i);
      const ln = i; i++;
      obj[key] = valueAfter((m[4] ?? "").trim(), indent, ln);
    }
    return obj;
  }

  function parseSeq(indent) {
    const arr = [];
    for (;;) {
      i = nextIdx(i);
      if (i >= lines.length) break;
      const line = lines[i], ind = indentOf(line);
      if (ind < indent) break;
      if (ind > indent) throw lineErr("Unexpected indentation", i);
      const t = line.trim();
      if (!isSeq(t)) break;
      const itemRaw = t === "-" ? "" : t.slice(2);
      const item = stripComment(itemRaw).trim();
      const ln = i;
      if (item === "") {
        i++;
        const j = nextIdx(i);
        if (j < lines.length && indentOf(lines[j]) > indent) {
          i = j;
          const t2 = lines[j].trim();
          arr.push(isSeq(t2) ? parseSeq(indentOf(lines[j])) : parseMap(indentOf(lines[j])));
        } else arr.push(null);
        continue;
      }
      if (KEY.test(item)) { lines[i] = " ".repeat(indent + 2) + itemRaw; arr.push(parseMap(indent + 2)); continue; }
      i++;
      arr.push(valueAfter(item, indent, ln));
    }
    return arr;
  }

  i = nextIdx(0);
  if (i >= lines.length) return {};
  const ind0 = indentOf(lines[i]);
  const v = isSeq(lines[i].trim()) ? parseSeq(ind0) : parseMap(ind0);
  i = nextIdx(i);
  if (i < lines.length) throw lineErr("Unexpected content", i);
  return v;
}

/* ───────── writing ───────── */
const fmtKey = k => (/^[A-Za-z_][\w .-]*$/.test(k) && !/^(true|false|null|yes|no|on|off)$/i.test(k) ? k : JSON.stringify(k));
function fmtStr(s) {
  if (s === "" || /^\s|\s$/.test(s) || /^[-?:,\[\]{}#&*!|>'"%@`]/.test(s) || /: |\s#|:$/.test(s) ||
      /^(true|false|null|~|yes|no|on|off)$/i.test(s) || (s.trim() !== "" && !isNaN(Number(s)))) return JSON.stringify(s);
  return s;
}
function scalarLine(prefix, v, ind) {
  if (typeof v === "string") {
    if (v.includes("\n")) {
      const body = v.replace(/\n$/, "").split("\n").map(l => (l ? " ".repeat(ind + 2) + l : ""));
      return [`${prefix} ${v.endsWith("\n") ? "|" : "|-"}`, ...body];
    }
    return [`${prefix} ${fmtStr(v)}`];
  }
  return [`${prefix} ${String(v)}`];
}
function emitMap(obj, ind) {
  const pad = " ".repeat(ind), out = [];
  for (const [k, v] of Object.entries(obj)) {
    const key = fmtKey(k);
    if (v === null || v === undefined) out.push(`${pad}${key}:`);
    else if (Array.isArray(v)) {
      if (!v.length) out.push(`${pad}${key}: []`);
      else { out.push(`${pad}${key}:`); out.push(...emitSeq(v, ind + 2)); }
    } else if (typeof v === "object") {
      if (!Object.keys(v).length) out.push(`${pad}${key}: {}`);
      else { out.push(`${pad}${key}:`); out.push(...emitMap(v, ind + 2)); }
    } else out.push(...scalarLine(`${pad}${key}:`, v, ind));
  }
  return out;
}
function emitSeq(arr, ind) {
  const pad = " ".repeat(ind), out = [];
  for (const v of arr) {
    if (v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length) {
      const sub = emitMap(v, ind + 2);
      sub[0] = pad + "- " + sub[0].slice(ind + 2);
      out.push(...sub);
    } else if (Array.isArray(v)) out.push(`${pad}- [${v.map(x => (typeof x === "string" ? fmtStr(x) : String(x))).join(", ")}]`);
    else out.push(...scalarLine(`${pad}-`, v === undefined ? null : v, ind));
  }
  return out;
}
/**
 * Writes properties as YAML, the reverse of `parseYaml`: strings that would read back as something else (`"a: b"`, `""`, `"true"`) are quoted, lists are written as block lists.
 * @param {object} obj
 * @returns {string} The YAML with a trailing line break, or `""` for an empty object.
 * @example
 * stringifyYaml({ title: "Notes: part 1", tags: ["a", "b"] });
 * // 'title: "Notes: part 1"\ntags:\n  - a\n  - b\n'
 */
export const stringifyYaml = obj => { const l = emitMap(obj || {}, 0); return l.length ? l.join("\n") + "\n" : ""; };

/* ───────── documents ───────── */
const FIRST_OK = /^(#|-\s|-$|[^\s:][^:]*:)/;
/**
 * Finds the properties block at the start of a page: `---` front matter, or a fenced `yaml` code block. A leading byte-order mark is ignored,
 * and a `---` that opens a horizontal rule (its first line is not `key: value`) is not taken for properties.
 * @param {string} text The whole page.
 * @returns {{ yaml: string, rest: string, kind: "frontmatter" | "codeblock", head: string } | null} The YAML text, what follows the block,
 *   which style it was and the exact text of the block (`head`); `null` when the page has no properties.
 * @example
 * splitMeta("---\ntitle: A\n---\n\nBody");   // { yaml: "title: A", rest: "\nBody", kind: "frontmatter", head: "---\ntitle: A\n---\n" }
 * splitMeta("No properties");                  // null
 */
export function splitMeta(text) {
  const t = text.charCodeAt(0) === 0xFEFF ? text.slice(1) : text;
  let m = t.match(/^---[ \t]*\r?\n---[ \t]*(?:\r?\n|$)/);
  if (m) return { yaml: "", rest: t.slice(m[0].length), kind: "frontmatter", head: m[0] };
  m = t.match(/^---[ \t]*\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/);
  let kind = "frontmatter";
  if (!m) { m = t.match(/^```ya?ml[ \t]*\r?\n([\s\S]*?)\r?\n```[ \t]*(?:\r?\n|$)/); kind = "codeblock"; }
  if (!m) return null;
  const first = m[1].split(/\r?\n/).find(l => l.trim());
  if (first && !FIRST_OK.test(first.trim())) return null;   // looks like a horizontal rule, not properties
  return { yaml: m[1], rest: t.slice(m[0].length), kind, head: m[0] };
}

/**
 * Splits a page into properties and body. Bad YAML does not throw: `meta` is `null` and `error` says what is wrong, so the editor can open the page in raw mode.
 * `head` and `gap` keep the exact original text of the block and of the blank line after it, so an unchanged block can be written back byte for byte.
 * @param {string} text The whole page.
 * @returns {{ meta: object | null, body: string, kind: string | null, error: { message: string, line: number } | null, head: string, gap: string, yaml: string }}
 * @example
 * parseDoc("---\ntitle: A\n---\n\nBody").meta;                  // { title: "A" }
 * parseDoc("---\ntitle: [oops\n---\nBody").error;                 // { message: "Unclosed [", line: 1 }
 */
export function parseDoc(text) {
  const s = splitMeta(text);
  if (!s) return { meta: null, body: text, kind: null, error: null, head: "", gap: "", yaml: "" };
  let meta = null, error = null;
  try {
    meta = s.yaml.trim() ? parseYaml(s.yaml) : {};
    if (meta === null || typeof meta !== "object" || Array.isArray(meta))
      throw Object.assign(new Error("Properties must be key: value pairs"), { line: 1 });
  } catch (e) { error = { message: e.message, line: e.line || 1 }; meta = null; }
  const gap = s.rest.match(/^\r?\n/)?.[0] || "";
  return { meta, body: s.rest.slice(gap.length), kind: s.kind, error, head: s.head, gap, yaml: s.yaml };
}

/**
 * Puts properties and body back together: a `---` block (or a ```yaml block for `kind` `"codeblock"`), a blank line, then the body.
 * No properties means the body alone.
 * @param {object | null} meta
 * @param {string} body
 * @param {"frontmatter" | "codeblock"} [kind]
 * @returns {string}
 * @example
 * composeDoc({ title: "A" }, "Body");   // "---\ntitle: A\n---\n\nBody"
 * composeDoc({}, "Body");               // "Body"
 */
export function composeDoc(meta, body, kind = "frontmatter") {
  if (!meta || !Object.keys(meta).length) return body;
  const y = stringifyYaml(meta);
  const head = kind === "codeblock" ? "```yaml\n" + y + "```\n" : "---\n" + y + "---\n";
  return head + "\n" + body;
}

/**
 * A property value as a clean list of strings: a list stays one, a string is split on commas and line breaks, other values become one entry; empty entries go.
 * @param {unknown} v
 * @returns {string[]}
 * @example
 * listOf("a, b\nc");   // ["a", "b", "c"]
 * listOf(null);        // []
 */
export const listOf = v => (v == null ? [] : Array.isArray(v) ? v : typeof v === "string" ? v.split(/[,\n]/) : [v]).map(x => String(x).trim()).filter(Boolean);
/**
 * The tags of a page: the `tags` and `tag` properties together, without a leading `#`.
 * @param {object | null} m The page's properties.
 * @returns {string[]}
 * @example
 * tagsOf({ tags: ["#a", "b"], tag: "c" });   // ["a", "b", "c"]
 */
export const tagsOf = m => (m ? [...listOf(m.tags), ...listOf(m.tag)] : []).map(t => t.replace(/^#/, "")).filter(Boolean);
