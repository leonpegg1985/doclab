// @ts-nocheck
// A small HTML parser (for innerHTML, template contents and insertAdjacentHTML) and the serializer (innerHTML, outerHTML).
// It handles what the library's templates and the Markdown output contain: elements, attributes, void and raw text elements, comments, entities and the common implied end tags.
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr", "param", "keygen", "basefont", "frame"]);
const RAW = new Set(["script", "style", "xmp", "iframe", "noembed", "noframes"]);
const RCDATA = new Set(["textarea", "title"]);
const BLOCK_CLOSES_P = new Set(["address", "article", "aside", "blockquote", "details", "div", "dl", "fieldset", "figure", "footer", "form", "h1", "h2", "h3", "h4", "h5", "h6", "header", "hr", "main", "menu", "nav", "ol", "p", "pre", "section", "table", "ul"]);
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: "\u00a0", copy: "©", reg: "®", trade: "™", hellip: "…", mdash: "—", ndash: "–", lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”",
  laquo: "«", raquo: "»", times: "×", divide: "÷", middot: "·", bull: "•", euro: "€", pound: "£", yen: "¥", cent: "¢", deg: "°", plusmn: "±", larr: "←", rarr: "→", uarr: "↑", darr: "↓", check: "✓", zwj: "\u200d", zwnj: "\u200c", shy: "\u00ad" };
export function decodeEntities(text) {
  return text.replace(/&(?:#(\d+)|#[xX]([0-9a-fA-F]+)|([A-Za-z][A-Za-z0-9]*));?/g, (all, dec, hex, name) => {
    if (dec || hex) { const code = dec ? Number(dec) : parseInt(hex, 16); return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "\ufffd"; }
    return Object.hasOwn(ENTITIES, name) && (all.endsWith(";") || ["amp", "lt", "gt", "quot", "nbsp"].includes(name)) ? ENTITIES[name] : all;
  });
}

/** Parses markup into nodes created by `doc`. `context` (an element) says what the fragment will be put in. */
export function parseFragment(markup, doc, context) {
  const root = doc.createDocumentFragment(), stack = [root], names = [""];
  const cut = k => { stack.length = k; names.length = k; };
  const top = () => stack[stack.length - 1];
  const inSvg = () => names.includes("svg");
  const text = (s) => {
    if (!s) return;
    const last = top()._kids[top()._kids.length - 1];
    if (last?.nodeType === 3 && last._parser) last.data += s;
    else { const t = doc.createTextNode(s); t._parser = true; top()._appendRaw(t); }
  };
  const closeP = () => { for (let i = names.length - 1; i > 0; i--) { if (names[i] === "p") { cut(i); return; } if (/^(button|td|th|table|template)$/.test(names[i])) return; } };
  let i = 0;
  const s = String(markup);
  const rawContext = context && (RAW.has(context.localName) || RCDATA.has(context.localName)) ? context.localName : null;
  if (rawContext) { text(RAW.has(rawContext) ? s : decodeEntities(s)); return root; }
  while (i < s.length) {
    const lt = s.indexOf("<", i);
    if (lt < 0) { text(decodeEntities(s.slice(i))); break; }
    if (lt > i) text(decodeEntities(s.slice(i, lt)));
    i = lt;
    if (s.startsWith("<!--", i)) {
      const end = s.indexOf("-->", i + 4), body = s.slice(i + 4, end < 0 ? s.length : end);
      top()._appendRaw(doc.createComment(body)); i = end < 0 ? s.length : end + 3; continue;
    }
    if (s.startsWith("<!", i) || s.startsWith("<?", i)) { const end = s.indexOf(">", i); i = end < 0 ? s.length : end + 1; continue; }
    const close = /^<\/([A-Za-z][^\s/>]*)[^>]*>?/.exec(s.slice(i));
    if (close) {
      const name = inSvg() ? close[1] : close[1].toLowerCase();
      for (let k = stack.length - 1; k > 0; k--) if (names[k] === name) { cut(k); break; }
      i += close[0].length; continue;
    }
    const open = /^<([A-Za-z][^\s/>]*)/.exec(s.slice(i));
    if (!open) { text("<"); i++; continue; }
    i += open[0].length;
    const svg = inSvg() || open[1].toLowerCase() === "svg", name = svg ? open[1] : open[1].toLowerCase();
    const attrs = [];
    let selfClosing = false;
    for (;;) {
      while (/\s/.test(s[i] ?? "")) i++;
      if (i >= s.length) break;
      if (s[i] === ">") { i++; break; }
      if (s[i] === "/") { if (s[i + 1] === ">") { selfClosing = true; i += 2; break; } i++; continue; }
      const m = /^[^\s/>=][^\s/>=]*/.exec(s.slice(i));
      if (!m) { i++; continue; }
      i += m[0].length;
      while (/\s/.test(s[i] ?? "")) i++;
      let value = "";
      if (s[i] === "=") {
        i++;
        while (/\s/.test(s[i] ?? "")) i++;
        const q = s[i];
        if (q === '"' || q === "'") { const end = s.indexOf(q, i + 1); value = s.slice(i + 1, end < 0 ? s.length : end); i = end < 0 ? s.length : end + 1; }
        else { const v = /^[^\s>]*/.exec(s.slice(i)); value = v[0]; i += v[0].length; }
        value = decodeEntities(value);
      }
      const attrName = svg ? m[0] : m[0].toLowerCase();
      if (!attrs.some(a => a[0] === attrName)) attrs.push([attrName, value]);
    }
    // implied end tags
    const cur = names[names.length - 1];
    if (name === "li") { for (let k = stack.length - 1; k > 0; k--) { if (names[k] === "li") { cut(k); break; } if (/^(ul|ol|menu)$/.test(names[k])) break; } }
    else if (name === "dt" || name === "dd") { for (let k = stack.length - 1; k > 0; k--) { if (/^(dt|dd)$/.test(names[k])) { cut(k); break; } if (names[k] === "dl") break; } }
    else if (name === "option") { if (cur === "option") cut(stack.length - 1); }
    else if (name === "optgroup") { if (cur === "option") cut(stack.length - 1); if (names[names.length - 1] === "optgroup") cut(stack.length - 1); }
    else if (name === "tr") { for (let k = stack.length - 1; k > 0; k--) { if (names[k] === "tr") { cut(k); break; } if (/^(table|tbody|thead|tfoot)$/.test(names[k])) break; } }
    else if (name === "td" || name === "th") { for (let k = stack.length - 1; k > 0; k--) { if (/^(td|th)$/.test(names[k])) { cut(k); break; } if (names[k] === "tr") break; } }
    else if (/^(thead|tbody|tfoot)$/.test(name)) { for (let k = stack.length - 1; k > 0; k--) { if (/^(thead|tbody|tfoot)$/.test(names[k])) { cut(k); break; } if (names[k] === "table") break; } }
    if (BLOCK_CLOSES_P.has(name)) closeP();
    const el = doc._createFromParser(name, attrs, svg);
    top()._appendRaw(el);
    if (selfClosing && svg) continue;
    if (VOID.has(name) && !svg) continue;
    if (RAW.has(name) || RCDATA.has(name)) {
      const end = new RegExp(`</${name}[\\s/>]`, "i").exec(s.slice(i)), stop = end ? i + end.index : s.length, body = s.slice(i, stop);
      const holder = el;
      if (body) { const t = doc.createTextNode(RAW.has(name) ? body : decodeEntities(body)); holder._appendRaw(t); }
      const gt = s.indexOf(">", stop); i = end ? (gt < 0 ? s.length : gt + 1) : s.length; continue;
    }
    stack.push(name === "template" ? el.content : el); names.push(name);
  }
  return root;
}

const escText = s => s.replace(/&/g, "&amp;").replace(/\u00a0/g, "&nbsp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escAttr = s => s.replace(/&/g, "&amp;").replace(/\u00a0/g, "&nbsp;").replace(/"/g, "&quot;");
export function serialize(node) {
  switch (node.nodeType) {
    case 3: { const p = node.parentNode; return p && p.nodeType === 1 && /^(style|script|xmp|iframe|noembed|noframes|plaintext)$/.test(p.localName) ? node.data : escText(node.data); }
    case 8: return `<!--${node.data}-->`;
    case 1: {
      const name = node.localName;
      let out = `<${name}`;
      for (const [k, v] of node._attrs) out += ` ${k}="${escAttr(v)}"`;
      out += ">";
      if (VOID.has(name) && node.namespaceURI === "http://www.w3.org/1999/xhtml") return out;
      return out + serializeChildren(name === "template" ? node.content : node) + `</${name}>`;
    }
    default: return serializeChildren(node);
  }
}
export function serializeChildren(node) { return node._kids.map(serialize).join(""); }
