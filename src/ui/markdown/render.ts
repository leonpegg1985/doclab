/** A small, safe Markdown to HTML converter, used when the app has not installed its own (see DlMarkdown.renderer). Everything is HTML-escaped first. */

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** The URL when its scheme is harmless (http, https, mailto, tel, or no scheme at all), else null. */
function safeUrl(u: string): string | null {
  const url = u.trim().replace(/[\u0000-\u001f\u007f\s]+/g, "");
  return /^(https?:|mailto:|tel:)/i.test(url) || /^[#/.]/.test(url) || !/^[a-z][a-z0-9+.-]*:/i.test(url) ? url : null;
}

function inline(src: string): string {
  const codes: string[] = [];
  let s = src.replace(/(`+)([\s\S]*?[^`])\1(?!`)/g, (_m, _ticks: string, code: string) => { codes.push(`<code>${esc(code.trim())}</code>`); return `\u0000${codes.length - 1}\u0000`; });
  s = esc(s);
  s = s.replace(/(^|\s)(https?:\/\/[^\s<]+[^\s<).,;:!?])/g, (_m, lead: string, url: string) => `${lead}<a href="${url}">${url}</a>`);
  s = s.replace(/!\[([^\]]*)\]\(([^)\s]+)(?:\s+&quot;[^&]*?&quot;)?\)/g, (_m, alt: string, url: string) => { const u = safeUrl(url); return u ? `<img src="${u}" alt="${alt}" loading="lazy">` : alt; });
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)(?:\s+&quot;[^&]*?&quot;)?\)/g, (_m, text: string, url: string) => { const u = safeUrl(url); return u ? `<a href="${u}">${text}</a>` : text; });
  s = s.replace(/\*\*(?=\S)([\s\S]*?\S)\*\*/g, "<strong>$1</strong>").replace(/(^|[^\w])__(?=\S)([\s\S]*?\S)__(?!\w)/g, "$1<strong>$2</strong>");
  s = s.replace(/(^|[^*])\*(?=\S)([^*]*?\S)\*(?!\*)/g, "$1<em>$2</em>").replace(/(^|[^\w])_(?=\S)([^_]*?\S)_(?!\w)/g, "$1<em>$2</em>");
  s = s.replace(/~~(?=\S)([\s\S]*?\S)~~/g, "<del>$1</del>");
  return s.replace(/\u0000(\d+)\u0000/g, (_m, n: string) => codes[Number(n)] ?? "");
}

const LIST = /^(\s*)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([\w+#.-]*)[^`]*$/;
const HEADING = /^ {0,3}(#{1,6})\s+(.*?)(?:\s+#+)?\s*$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const QUOTE = /^ {0,3}>/;
const TABLE_SEP = /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)*\|?\s*$/;
const blank = (l: string): boolean => /^\s*$/.test(l);
const startsBlock = (l: string): boolean => FENCE.test(l) || HEADING.test(l) || RULE.test(l) || QUOTE.test(l) || LIST.test(l);
const cells = (row: string): string[] => row.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(c => c.trim());

function list(lines: string[], start: number): { html: string; next: number } {
  const first = lines[start]!.match(LIST)!, base = first[1]!.length, ordered = /\d/.test(first[2]!);
  const items: { first: string; rest: string[] }[] = [];
  let i = start;
  while (i < lines.length) {
    const line = lines[i]!, m = line.match(LIST);
    if (m && m[1]!.length <= base + 1 && /\d/.test(m[2]!) === ordered) { items.push({ first: m[3]!, rest: [] }); i++; continue; }
    if (blank(line)) {
      let j = i + 1;
      while (j < lines.length && blank(lines[j]!)) j++;
      if (j >= lines.length || !items.length) break;
      const next = lines[j]!, nm = next.match(LIST);
      if (nm && nm[1]!.length <= base + 1 && /\d/.test(nm[2]!) === ordered) { i = j; continue; }
      if (next.search(/\S/) > base) { items.at(-1)!.rest.push(""); i = j; continue; }
      break;
    }
    if (items.length && line.search(/\S/) > base) { items.at(-1)!.rest.push(line.slice(Math.min(line.search(/\S/), base + 2))); i++; continue; }
    break;
  }
  const tag = ordered ? "ol" : "ul", startNo = ordered ? parseInt(first[2]!, 10) : 1;
  const body = items.map(it => `<li>${inline(it.first)}${it.rest.some(r => !blank(r)) ? blocks(it.rest) : ""}</li>`).join("");
  return { html: `<${tag}${ordered && startNo !== 1 ? ` start="${startNo}"` : ""}>${body}</${tag}>`, next: i };
}

function blocks(lines: string[]): string {
  const out: string[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i]!;
    if (blank(line)) { i++; continue; }
    let m: RegExpMatchArray | null;
    if ((m = line.match(FENCE))) {
      const mark = m[1]!, lang = m[2]!, close = new RegExp(`^ {0,3}${mark[0] === "`" ? "`" : "~"}{${mark.length},}\\s*$`), body: string[] = [];
      i++;
      while (i < lines.length && !close.test(lines[i]!)) body.push(lines[i++]!);
      i++;
      out.push(`<pre><code${lang ? ` class="language-${esc(lang)}"` : ""}>${esc(body.join("\n"))}</code></pre>`);
      continue;
    }
    if ((m = line.match(HEADING))) { const n = m[1]!.length; out.push(`<h${n}>${inline(m[2]!)}</h${n}>`); i++; continue; }
    if (RULE.test(line)) { out.push("<hr>"); i++; continue; }
    if (QUOTE.test(line)) {
      const quoted: string[] = [];
      while (i < lines.length && QUOTE.test(lines[i]!)) quoted.push(lines[i++]!.replace(/^ {0,3}> ?/, ""));
      out.push(`<blockquote>${blocks(quoted)}</blockquote>`);
      continue;
    }
    if (LIST.test(line)) { const r = list(lines, i); out.push(r.html); i = r.next; continue; }
    if (line.includes("|") && i + 1 < lines.length && TABLE_SEP.test(lines[i + 1]!) && lines[i + 1]!.includes("-")) {
      const head = cells(line), rows: string[][] = [];
      i += 2;
      while (i < lines.length && !blank(lines[i]!) && lines[i]!.includes("|")) rows.push(cells(lines[i++]!));
      out.push(`<table><thead><tr>${head.map(c => `<th>${inline(c)}</th>`).join("")}</tr></thead><tbody>${rows.map(r => `<tr>${head.map((_h, k) => `<td>${inline(r[k] ?? "")}</td>`).join("")}</tr>`).join("")}</tbody></table>`);
      continue;
    }
    const para: string[] = [line];
    i++;
    while (i < lines.length && !blank(lines[i]!) && !startsBlock(lines[i]!)) para.push(lines[i++]!);
    out.push(`<p>${inline(para.map(l => l.trimStart()).join("\n")).replace(/ {2,}\n/g, "<br>").replace(/\n/g, " ")}</p>`);
  }
  return out.join("\n");
}

/**
 * The built-in Markdown converter, used by `<dl-markdown>` when the app has not given it a fuller one (see `DlMarkdown.configure`). It covers headings, paragraphs, emphasis,
 * code, fenced code blocks, lists, quotes, rules, tables, strikethrough and links. Raw HTML in the source is shown as text, and only safe link addresses are kept,
 * so the result needs no further sanitising.
 * @param source Markdown text.
 * @returns HTML, one block per line.
 * @example
 * renderMarkdown("**x**");   // "<p><strong>x</strong></p>"
 */
export function renderMarkdown(source: string): string {
  return blocks(source.replace(/\r\n?/g, "\n").split("\n"));
}
