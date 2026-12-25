import "../testing/setup";
import { test } from "node:test";
import assert from "node:assert/strict";
import { box, cleanup, inner, mount, shadowText } from "../testing";
import "../index";

type Entry = { t: number; level: string; src?: string; text: string };
type Log = HTMLElement & { root: ShadowRoot; add(e: Entry): void; addAll(e: Entry[]): void; clear(): void; count(level?: string): number; text(): string; scrollToEnd(): void; levels: string[]; entries: Entry[] };
const e = (level: string, text: string, src = "app", t = Date.UTC(2026, 11, 25, 9, 30, 15, 123)): Entry => ({ t, level, src, text });
const rows = (l: Log) => [...(l as unknown as { root: ShadowRoot }).root.querySelectorAll(".row")].map(r => [...r.children].map(c => c.textContent).join(" "));

test("log-view: entries show time, level, source and text, and levels are classes", () => {
  const l = mount<Log>("<dl-log-view></dl-log-view>");
  l.add(e("error", "boom")); l.add(e("log", "fine", "worker"));
  assert.deepEqual(rows(l), ["09:30:15.123 ERROR [app] boom", "09:30:15.123 LOG [worker] fine"]);
  assert.equal(l.root.querySelector(".row")!.classList.contains("lv-error"), true);
  cleanup();
});
test("log-view: levels filter what is shown, count and text follow the same rules, entries keep everything", () => {
  const l = mount<Log>("<dl-log-view></dl-log-view>");
  l.addAll([e("log", "a"), e("debug", "hidden by default"), e("warn", "b")]);
  assert.equal(rows(l).length, 2);
  assert.equal(l.count(), 3);
  assert.equal(l.count("debug"), 1);
  l.setAttribute("levels", "debug");
  assert.deepEqual(rows(l), ["09:30:15.123 DEBUG [app] hidden by default"]);
  l.setAttribute("levels", "");
  assert.equal(rows(l).length, 0);
  assert.equal(l.text(), "");
  l.setAttribute("levels", "log info warn error");
  assert.equal(l.text(), "09:30:15.123 LOG a\n09:30:15.123 WARN b".replace("LOG a", "LOG [app] a").replace("WARN b", "WARN [app] b").replace(/\[app\] /g, ""));
  cleanup();
});
test("log-view: hide-src hides a source, and the text format marks the worker", () => {
  const l = mount<Log>("<dl-log-view hide-src='worker'></dl-log-view>");
  l.add(e("log", "from app")); l.add(e("log", "from worker", "worker"));
  assert.equal(rows(l).length, 1);
  l.removeAttribute("hide-src");
  assert.equal(rows(l).length, 2);
  assert.match(l.text(), /LOG \[worker\] from worker/);
  cleanup();
});
test("log-view: only the last max entries are kept", () => {
  const l = mount<Log>("<dl-log-view max='3'></dl-log-view>");
  for (let i = 0; i < 5; i++) l.add(e("log", `m${i}`));
  assert.deepEqual(rows(l).map(r => r.split(" ").at(-1)), ["m2", "m3", "m4"]);
  assert.equal(l.count(), 3);
  cleanup();
});
test("log-view: clear empties it", () => {
  const l = mount<Log>("<dl-log-view></dl-log-view>");
  l.add(e("log", "x")); l.clear();
  assert.equal(rows(l).length, 0); assert.equal(l.count(), 0);
  cleanup();
});
test("log-view: text is shown as plain text, never as html", () => {
  const l = mount<Log>("<dl-log-view></dl-log-view>");
  l.add(e("log", "<b>bold</b>"));
  assert.equal(l.root.querySelector(".text b"), null);
  assert.match(shadowText(l), /<b>bold<\/b>/);
  cleanup();
});
test("log-view: follows the newest entry at the bottom, stays put when scrolled up and offers Latest", () => {
  const l = mount<Log>("<dl-log-view></dl-log-view>");
  const log = inner<HTMLElement>(l, ".log");
  box(log, { width: 300, height: 100, scrollHeight: 100 });
  const grow = (h: number) => box(log, { scrollHeight: h });
  l.add(e("log", "1")); grow(300); l.add(e("log", "2"));
  assert.equal(log.scrollTop, 200, "scrolled to the end");
  log.scrollTop = 0; log.dispatchEvent(new Event("scroll"));
  assert.equal(inner<HTMLElement>(l, ".latest").hidden, false);
  grow(400); l.add(e("log", "3"));
  assert.equal(log.scrollTop, 0, "stays where the reader is");
  inner<HTMLElement>(l, ".latest").click();
  assert.equal(log.scrollTop, 300);
  assert.equal(inner<HTMLElement>(l, ".latest").hidden, true);
  cleanup();
});
