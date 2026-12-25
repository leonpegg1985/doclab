import "./setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanup, mount, settle } from "./index";

// These tests check the emulator against what a browser does (the expectations are the browser's behaviour).
const el = (html: string) => mount<HTMLElement>(html);

test("parsing: elements, attributes, text, entities and void elements", () => {
  const d = el('<div id="a" class="x y" data-foo-bar="1">Tom &amp; Jerry<br><input value="v"><!-- c --></div>');
  assert.equal(d.id, "a");
  assert.equal(d.className, "x y");
  assert.equal(d.dataset["fooBar"], "1");
  assert.equal(d.textContent, "Tom & Jerry");
  assert.equal(d.children.length, 2);
  assert.equal(d.childNodes.length, 4);
  assert.equal(d.innerHTML, 'Tom &amp; Jerry<br><input value="v"><!-- c -->');
  cleanup();
});
test("parsing: implied end tags for p, li and option", () => {
  const d = el("<div><p>one<p>two<ul><li>a<li>b</ul><select><option>x<option>y</select></div>");
  assert.equal(d.querySelectorAll("p").length, 2);
  assert.equal(d.querySelectorAll("li").length, 2);
  assert.equal(d.querySelectorAll("option").length, 2);
  assert.equal(d.querySelector("ul")?.parentElement, d);
  cleanup();
});
test("parsing: script, style and textarea contents are text", () => {
  const d = el("<div><style>a > b { color: red }</style><textarea><b>no</b>&amp;</textarea></div>");
  assert.equal(d.querySelector("style")?.textContent, "a > b { color: red }");
  assert.equal(d.querySelector("textarea")?.value, "<b>no</b>&");
  cleanup();
});
test("parsing: svg keeps the case of its names and has no html semantics", () => {
  const d = el('<div><svg viewBox="0 0 2 2"><path d="M0 0"/><circle r="1"/></svg></div>');
  const svg = d.querySelector("svg")!;
  assert.equal(svg.getAttribute("viewBox"), "0 0 2 2");
  assert.equal(svg.children.length, 2);
  assert.equal(svg.namespaceURI, "http://www.w3.org/2000/svg");
  assert.equal(svg.tagName, "svg");
  cleanup();
});
test("innerHTML and outerHTML round trip, and escaping", () => {
  const d = el("<div></div>");
  d.textContent = "a < b & c";
  assert.equal(d.innerHTML, "a &lt; b &amp; c");
  d.innerHTML = '<span title="a&quot;b">x</span>';
  assert.equal(d.firstElementChild?.getAttribute("title"), 'a"b');
  assert.equal(d.outerHTML, '<div><span title="a&quot;b">x</span></div>');
  cleanup();
});
test("the tree: append, insertBefore, replaceChildren, remove, siblings", () => {
  const d = el("<div><i>1</i></div>");
  const b = document.createElement("b");
  d.append(b, "text");
  assert.equal(d.childNodes.length, 3);
  d.insertBefore(document.createElement("u"), b);
  assert.deepEqual([...d.children].map(c => c.localName), ["i", "u", "b"]);
  assert.equal(b.previousElementSibling?.localName, "u");
  assert.equal(b.nextElementSibling, null);
  b.remove();
  assert.equal(b.parentNode, null);
  d.replaceChildren("only");
  assert.equal(d.innerHTML, "only");
  assert.throws(() => d.insertBefore(document.createElement("a"), document.createElement("b")), /not a child/);
  cleanup();
});
test("moving a node removes it from its old parent, and a fragment empties into the new one", () => {
  const a = el("<div><span id='s'></span></div>"), b = el("<div></div>");
  b.append(a.querySelector("#s")!);
  assert.equal(a.children.length, 0);
  assert.equal(b.children.length, 1);
  const f = document.createDocumentFragment();
  f.append(document.createElement("p"), document.createElement("p"));
  b.append(f);
  assert.equal(f.childNodes.length, 0);
  assert.equal(b.querySelectorAll("p").length, 2);
  cleanup();
});
test("a node cannot be put inside itself", () => {
  const a = el("<div><p></p></div>");
  assert.throws(() => a.querySelector("p")!.appendChild(a), /contains the parent/);
  cleanup();
});
test("cloneNode copies attributes and, deeply, children", () => {
  const a = el('<div class="c"><b>x</b></div>');
  assert.equal(a.cloneNode(false).childNodes.length, 0);
  const deep = a.cloneNode(true) as HTMLElement;
  assert.equal(deep.outerHTML, a.outerHTML);
  assert.notEqual(deep.firstChild, a.firstChild);
  cleanup();
});
test("attributes: names are case-insensitive in html, setAttribute validates, toggleAttribute works", () => {
  const d = el("<div></div>");
  d.setAttribute("DATA-X", "1");
  assert.equal(d.getAttribute("data-x"), "1");
  assert.throws(() => d.setAttribute("a b", "1"), /not a valid attribute name/);
  assert.equal(d.toggleAttribute("hidden"), true);
  assert.equal(d.hidden, true);
  assert.equal(d.toggleAttribute("hidden", false), false);
  assert.deepEqual(d.getAttributeNames(), ["data-x"]);
  cleanup();
});
test("classList, style and dataset stay in step with the attributes", () => {
  const d = el("<div></div>");
  d.classList.add("a", "b"); d.classList.toggle("a"); d.classList.replace("b", "c");
  assert.equal(d.getAttribute("class"), "c");
  assert.throws(() => d.classList.add("a b"), /contains HTML space/);
  d.style.color = "red"; d.style.setProperty("--k", "v"); d.style.backgroundColor = "blue";
  assert.equal(d.getAttribute("style"), "color: red; --k: v; background-color: blue;");
  d.setAttribute("style", "width: 4px");
  assert.equal(d.style.width, "4px");
  assert.equal(d.style.color, "");
  d.dataset["fooBar"] = "z";
  assert.equal(d.getAttribute("data-foo-bar"), "z");
  cleanup();
});

/* selectors */
test("selectors: type, class, id, attribute operators, combinators", () => {
  const d = el('<div id="r"><ul class="l"><li class="a first" data-n="10">1</li><li class="a" data-n="20" lang="en-GB">2</li><li data-n="30">3</li></ul><p>x</p></div>');
  const q = (s: string) => [...d.querySelectorAll(s)].map(e => e.textContent).join(",");
  assert.equal(q("li.a"), "1,2");
  assert.equal(q("ul > li"), "1,2,3");
  assert.equal(q("li + li"), "2,3");
  assert.equal(q("li.first ~ li"), "2,3");
  assert.equal(q("[data-n^='1']"), "1");
  assert.equal(q("[data-n$='0']"), "1,2,3");
  assert.equal(q("[data-n*='2']"), "2");
  assert.equal(q("[lang|=en]"), "2");
  assert.equal(q("[class~=first]"), "1");
  assert.equal(q("#r p"), "x");
  assert.equal(q("li:not(.a)"), "3");
  assert.equal(q("li:nth-child(2n+1)"), "1,3");
  assert.equal(q("li:last-child"), "3");
  assert.equal(q("ul:has(> li.first)"), "123");
  assert.equal(q(":is(p, .first)"), "x,1".split(",").reverse().join(",") === "1,x" ? "1,x" : "");
  assert.throws(() => d.querySelector("li:nope"), /not a valid selector/);
  cleanup();
});
test("selectors: element state", () => {
  const f = el('<form><input id="a" type="checkbox" checked><input id="b" disabled><fieldset id="fs" disabled><input id="c"></fieldset><input id="d" required></form>');
  const q = (s: string) => [...f.querySelectorAll(s)].map(e => e.id).join(",");
  assert.equal(q(":checked"), "a");
  assert.equal(q(":disabled"), "b,fs,c");
  assert.equal(q(":enabled"), "a,d");
  assert.equal(q(":required"), "d");
  assert.equal(q(":invalid"), "d");
  cleanup();
});
test("closest, matches, contains and getRootNode", () => {
  const d = el("<div class='o'><p><b id='t'>x</b></p></div>");
  const t = d.querySelector("#t")!;
  assert.equal(t.closest(".o"), d);
  assert.equal(t.closest("section"), null);
  assert.ok(t.matches("p > b"));
  assert.ok(d.contains(t));
  assert.equal(t.getRootNode(), document);
  cleanup();
});

/* events */
test("events: capture, target and bubble order, stopPropagation, once, passive default prevention", () => {
  const d = el("<div><p><b>x</b></p></div>");
  const log: string[] = [];
  const b = d.querySelector("b")!, p = d.querySelector("p")!;
  d.addEventListener("go", () => log.push("d-capture"), true);
  d.addEventListener("go", () => log.push("d"));
  p.addEventListener("go", () => log.push("p"));
  b.addEventListener("go", () => log.push("b-once"), { once: true });
  b.dispatchEvent(new Event("go", { bubbles: true }));
  b.dispatchEvent(new Event("go", { bubbles: true }));
  assert.deepEqual(log, ["d-capture", "b-once", "p", "d", "d-capture", "p", "d"]);
  p.addEventListener("stop", e => e.stopPropagation()); d.addEventListener("stop", () => log.push("never"));
  b.dispatchEvent(new Event("stop", { bubbles: true }));
  assert.ok(!log.includes("never"));
  const ev = new Event("c", { cancelable: true });
  d.addEventListener("c", e => e.preventDefault(), { passive: true });
  assert.equal(d.dispatchEvent(ev), true);
  d.addEventListener("c", e => e.preventDefault());
  assert.equal(d.dispatchEvent(new Event("c", { cancelable: true })), false);
  cleanup();
});
test("events: a non-bubbling event does not reach the parent; AbortSignal removes a listener", () => {
  const d = el("<div><b></b></div>");
  let n = 0;
  d.addEventListener("x", () => n++);
  d.querySelector("b")!.dispatchEvent(new Event("x"));
  assert.equal(n, 0);
  const ac = new AbortController();
  d.addEventListener("y", () => n++, { signal: ac.signal });
  d.dispatchEvent(new Event("y")); ac.abort(); d.dispatchEvent(new Event("y"));
  assert.equal(n, 1);
  cleanup();
});
test("events: CustomEvent detail, an event cannot be dispatched twice at the same time", () => {
  const d = el("<div></div>");
  let seen: unknown;
  d.addEventListener("c", e => { seen = (e as CustomEvent).detail; });
  d.dispatchEvent(new CustomEvent("c", { detail: { a: 1 } }));
  assert.deepEqual(seen, { a: 1 });
  d.addEventListener("again", e => { assert.throws(() => d.dispatchEvent(e), /already being dispatched/); });
  d.dispatchEvent(new Event("again"));
  cleanup();
});
test("events: events on the document reach the window", () => {
  let hit = 0;
  const f = () => { hit++; };
  addEventListener("probe", f);
  document.dispatchEvent(new Event("probe", { bubbles: true }));
  removeEventListener("probe", f);
  assert.equal(hit, 1);
});
test("click: dispatches a bubbling, composed click, and does nothing on a disabled button", () => {
  const d = el("<div><button>go</button><button disabled>no</button></div>");
  const seen: string[] = [];
  d.addEventListener("click", e => seen.push((e.target as Element).textContent ?? ""));
  d.querySelectorAll("button").forEach(b => b.click());
  assert.deepEqual(seen, ["go"]);
  cleanup();
});
test("focus: focus and blur events, activeElement, focus moves, a disabled or hidden element cannot be focused", () => {
  const d = el("<div><input id='a'><input id='b'><input id='c' disabled><input id='h' hidden><div id='plain'></div><div id='ti' tabindex='0'></div></div>");
  const a = d.querySelector<HTMLInputElement>("#a")!, b = d.querySelector<HTMLInputElement>("#b")!;
  const log: string[] = [];
  for (const [n, x] of [["a", a], ["b", b]] as const) for (const t of ["focus", "blur", "focusin", "focusout"]) x.addEventListener(t, () => log.push(`${n}:${t}`));
  a.focus();
  assert.equal(document.activeElement, a);
  b.focus();
  assert.deepEqual(log, ["a:focus", "a:focusin", "a:blur", "a:focusout", "b:focus", "b:focusin"]);
  d.querySelector<HTMLElement>("#c")!.focus(); d.querySelector<HTMLElement>("#h")!.focus(); d.querySelector<HTMLElement>("#plain")!.focus();
  assert.equal(document.activeElement, b);
  d.querySelector<HTMLElement>("#ti")!.focus();
  assert.equal(document.activeElement?.id, "ti");
  b.blur();
  d.remove();
  assert.equal(document.activeElement, document.body);
  cleanup();
});

/* custom elements and shadow DOM */
test("custom elements: upgrade, lifecycle order, attributeChangedCallback, observedAttributes", async () => {
  const log: string[] = [];
  class Probe extends HTMLElement {
    static observedAttributes = ["a"];
    constructor() { super(); log.push("ctor"); }
    connectedCallback() { log.push("connected"); }
    disconnectedCallback() { log.push("disconnected"); }
    attributeChangedCallback(n: string, o: string | null, v: string | null) { log.push(`attr ${n} ${o}->${v}`); }
  }
  const early = mount<HTMLElement>('<x-probe a="1"></x-probe>');
  assert.equal(log.length, 0);
  customElements.define("x-probe", Probe);
  assert.ok(early instanceof Probe);
  assert.deepEqual(log, ["ctor", "attr a null->1", "connected"]);
  early.setAttribute("a", "2"); early.setAttribute("b", "x"); early.remove();
  assert.deepEqual(log.slice(3), ["attr a 1->2", "disconnected"]);
  log.length = 0;
  const made = document.createElement("x-probe");
  assert.ok(made instanceof Probe);
  assert.deepEqual(log, ["ctor"]);
  document.body.append(made);
  assert.deepEqual(log, ["ctor", "connected"]);
  assert.equal(customElements.get("x-probe"), Probe);
  assert.throws(() => customElements.define("x-probe", class extends HTMLElement {}), /already been used/);
  assert.throws(() => customElements.define("nodash", class extends HTMLElement {}), /not a valid custom element name/);
  await customElements.whenDefined("x-probe");
  cleanup();
});
test("shadow DOM: slots, assignedNodes, slotchange, event retargeting and composed", async () => {
  class Card extends HTMLElement {
    root = this.attachShadow({ mode: "open" });
    constructor() { super(); this.root.innerHTML = '<div id="in"><slot name="h"></slot><slot></slot></div>'; }
  }
  customElements.define("x-card", Card);
  const c = mount<Card>('<x-card><b slot="h">T</b><i>body</i>text</x-card>');
  const slots = c.root.querySelectorAll("slot");
  assert.deepEqual([...(slots[0] as HTMLSlotElement).assignedNodes()].map(n => n.nodeName), ["B"]);
  assert.deepEqual([...(slots[1] as HTMLSlotElement).assignedNodes()].map(n => n.nodeName), ["I", "#text"]);
  assert.equal(c.querySelector("b")!.assignedSlot, slots[0]);
  assert.equal(c.shadowRoot, c.root);
  assert.equal(c.querySelector("#in"), null);
  let changes = 0;
  slots[0]!.addEventListener("slotchange", () => changes++);
  c.append(Object.assign(document.createElement("u"), { slot: "h" }));
  await settle();
  assert.equal(changes, 1);
  const seen: string[] = [];
  document.addEventListener("ping", e => seen.push((e.target as Element).localName));
  c.root.querySelector("#in")!.dispatchEvent(new Event("ping", { bubbles: true }));
  c.root.querySelector("#in")!.dispatchEvent(new Event("ping", { bubbles: true, composed: true }));
  assert.deepEqual(seen, ["x-card"]);
  assert.throws(() => c.attachShadow({ mode: "open" }), /already hosts/);
  cleanup();
});
test("shadow DOM: focus delegation and activeElement through shadow roots", () => {
  class Wrap extends HTMLElement {
    static delegates = true;
    root = this.attachShadow({ mode: "open", delegatesFocus: true });
    constructor() { super(); this.root.innerHTML = "<span></span><input>"; }
  }
  customElements.define("x-wrap", Wrap);
  const w = mount<Wrap>("<x-wrap></x-wrap>");
  w.focus();
  assert.equal(document.activeElement, w);
  assert.equal(w.root.activeElement, w.root.querySelector("input"));
  cleanup();
});
test("template: content is a separate fragment and clones into the page", () => {
  const t = document.createElement("template");
  t.innerHTML = "<p>a</p><p>b</p>";
  assert.equal(t.childNodes.length, 0);
  assert.equal(t.content.childNodes.length, 2);
  const host = el("<div></div>");
  host.append(t.content.cloneNode(true));
  assert.equal(host.querySelectorAll("p").length, 2);
  assert.equal(t.content.childNodes.length, 2);
  cleanup();
});

/* observers */
test("MutationObserver: childList, attributes (filter, old value), characterData, subtree, disconnect", async () => {
  const d = el("<div><p>t</p></div>");
  const seen: string[] = [];
  const mo = new MutationObserver(rs => rs.forEach(r => seen.push(r.type + (r.attributeName ? ":" + r.attributeName + ":" + r.oldValue : ""))));
  mo.observe(d, { childList: true, attributes: true, attributeFilter: ["a"], attributeOldValue: true, subtree: true, characterData: true });
  d.append(document.createElement("i"));
  d.setAttribute("a", "1"); d.setAttribute("b", "2"); d.setAttribute("a", "3");
  d.querySelector("p")!.firstChild!.textContent = "u";
  await settle();
  assert.deepEqual(seen, ["childList", "attributes:a:null", "attributes:a:1", "characterData"]);
  mo.disconnect(); seen.length = 0;
  d.append("more"); await settle();
  assert.deepEqual(seen, []);
  cleanup();
});

/* layout stand-ins and helpers */
test("there is no layout: boxes are zero until a test sets one; hidden elements stay zero", async () => {
  const { box } = await import("./index");
  const d = el("<div></div>");
  assert.equal(d.getBoundingClientRect().width, 0);
  box(d, { width: 200, height: 40 });
  assert.equal(d.clientWidth, 200);
  d.hidden = true;
  assert.equal(d.clientWidth, 0);
  assert.equal(d.checkVisibility(), false);
  cleanup();
});
test("matchMedia follows the window size and can be overridden; requestAnimationFrame runs callbacks", async () => {
  const { media, frame } = await import("./index");
  assert.equal(matchMedia("(min-width: 800px)").matches, true);
  assert.equal(matchMedia("(max-width: 600px)").matches, false);
  assert.equal(matchMedia("(pointer: coarse)").matches, false);
  const list = matchMedia("(pointer: coarse)");
  let changed = 0;
  list.addEventListener("change", () => changed++);
  media("(pointer: coarse)", true);
  assert.equal(list.matches, true);
  assert.equal(changed, 1);
  await frame();
  cleanup();
});
test("dialog: showModal, Escape closes it (cancel can be prevented), close sends an event and returns focus", async () => {
  const d = el("<div><button id='opener'>o</button><dialog><button id='in'>x</button></dialog></div>");
  const dialog = d.querySelector("dialog") as HTMLDialogElement;
  const opener = d.querySelector<HTMLElement>("#opener")!;
  opener.focus();
  dialog.showModal();
  assert.equal(dialog.open, true);
  assert.equal(document.activeElement?.id, "in");
  const closed: string[] = [];
  dialog.addEventListener("close", () => closed.push(dialog.returnValue));
  let prevent = true;
  dialog.addEventListener("cancel", e => { if (prevent) e.preventDefault(); });
  dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  assert.equal(dialog.open, true);
  prevent = false;
  dialog.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }));
  await settle();
  assert.equal(dialog.open, false);
  assert.deepEqual(closed, [""]);
  assert.equal(document.activeElement, opener);
  dialog.show(); dialog.close("done"); await settle();
  assert.equal(closed[1], "done");
  cleanup();
});
test("details: open toggles asynchronously with a toggle event; summary click toggles it", async () => {
  const d = el("<div><details><summary>s</summary>body</details></div>");
  const det = d.querySelector("details")!;
  const states: string[] = [];
  det.addEventListener("toggle", e => states.push((e as ToggleEvent).newState));
  det.querySelector("summary")!.click();
  assert.equal(det.open, true);
  assert.deepEqual(states, []);
  await settle();
  det.querySelector("summary")!.click(); await settle();
  assert.deepEqual(states, ["open", "closed"]);
  cleanup();
});
test("canvas records what is drawn and measures text", () => {
  const c = el("<canvas width='100' height='50'></canvas>") as HTMLCanvasElement;
  const g = c.getContext("2d")!;
  g.fillStyle = "red"; g.beginPath(); g.arc(1, 2, 3, 0, 6); g.fill();
  assert.equal(g.measureText("abcd").width, 24);
  assert.deepEqual((g as unknown as { calls: unknown[] }).calls.map(x => (x as unknown[])[0]), ["beginPath", "arc", "fill"]);
  assert.equal(c.getContext("webgl"), null);
  cleanup();
});
test("the clipboard, storage and getComputedStyle exist", async () => {
  await navigator.clipboard.writeText("hi");
  assert.equal(await navigator.clipboard.readText(), "hi");
  localStorage.setItem("k", "v"); assert.equal(localStorage.getItem("k"), "v"); assert.equal(localStorage["k"], "v");
  const d = el("<div style='display:none'></div>");
  assert.equal(getComputedStyle(d).display, "none");
  cleanup();
});
