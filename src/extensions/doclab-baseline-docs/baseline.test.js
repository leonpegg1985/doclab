import { test } from "node:test";
import assert from "node:assert/strict";
import { ago, addMonths, buildBaseline, dayOf, detectHint, missingBrowsers, releaseDate, statusOf, widelyDate } from "./baseline.js";
import { parseDoc } from "../../app/docs/meta.js";

const TODAY = new Date("2026-12-25T10:00:00Z");
const rel = (v, date) => ({ version: v, date });
const data = {
  browsers: {
    chrome: { name: "Chrome", releases: [rel("57", "2017-03-09"), rel("117", "2023-09-12"), rel("120", "2023-12-05")] },
    chrome_android: { name: "Chrome Android", releases: [rel("57", "2017-03-09"), rel("117", "2023-09-12")] },
    edge: { name: "Edge", releases: [rel("16", "2017-10-17"), rel("117", "2023-09-15")] },
    firefox: { name: "Firefox", releases: [rel("52", "2017-03-07"), rel("121", "2023-12-19")] },
    firefox_android: { name: "Firefox for Android", releases: [rel("52", "2017-03-07")] },
    safari: { name: "Safari", releases: [rel("10.1", "2017-03-27"), rel("17", "2023-09-18")] },
    safari_ios: { name: "Safari on iOS", releases: [rel("10.3", "2017-03-27")] },
  },
  groups: { css: { name: "CSS" }, "css-layout": { name: "Layout", parent: "css" }, javascript: { name: "JavaScript" }, api: { name: "Web APIs" } },
  snapshots: { ecmascript: { name: "ECMAScript 2020", spec: "https://tc39.es/ecma262/" } },
  features: {
    grid: {
      kind: "feature", name: "Grid", description: "Two-dimensional layout with rows and columns.", spec: ["https://drafts.csswg.org/css-grid/"], group: ["css-layout"], caniuse: ["css-grid"],
      compat_features: ["css.properties.grid", "css.properties.grid-template-columns"],
      status: { baseline: "high", baseline_low_date: "2017-10-17", baseline_high_date: "2020-04-17", support: { chrome: "57", chrome_android: "57", edge: "16", firefox: "52", firefox_android: "52", safari: "10.1", safari_ios: "10.3" } },
    },
    "text-wrap-balance": {
      kind: "feature", name: "text-wrap: balance", description: "Balances the lines of a short block of text.", group: "css", compat_features: ["css.properties.text-wrap-balance"],
      status: { baseline: "low", baseline_low_date: "2024-08-01", support: { chrome: "114", chrome_android: "114", edge: "114", firefox: "121", firefox_android: "121", safari: "17.5", safari_ios: "17.5" },
        by_compat_key: { "css.properties.text-wrap-balance": { baseline: "low", baseline_low_date: "2024-08-01", support: {} }, "css.properties.text-wrap-balance.flexbox": { baseline: false, support: {} } } },
    },
    "popover-new": {
      kind: "feature", name: "Fresh popover", description: "A very new thing.", group: "api", compat_features: ["api.HTMLElement.showFreshPopover"],
      status: { baseline: "low", baseline_low_date: "2026-11-20", support: { chrome: "130", chrome_android: "130", edge: "130", firefox: "132", firefox_android: "132", safari: "18", safari_ios: "18" } },
    },
    "view-transitions": {
      kind: "feature", name: "View transitions", description: "Animated transitions between views.", group: ["css", "api"], compat_features: ["api.Document.startViewTransition"],
      status: { baseline: false, support: { chrome: "111", chrome_android: "111", edge: "111", safari: "18", safari_ios: "18" } },
    },
    marquee: {
      kind: "feature", name: "<marquee>", description: "Scrolling text.", group: "api", compat_features: ["html.elements.marquee"],
      discouraged: { according_to: ["https://html.spec.whatwg.org/#the-marquee-element"], reason: "Obsolete. Use CSS animations <b>instead</b>.", alternatives: ["grid"] },
      status: { baseline: false, support: { chrome: "1" } },
    },
    "old-name": { kind: "moved", redirect_target: "grid" },
    "no-status": { kind: "feature", name: "Broken", description: "x" },
  },
};

const build = options => buildBaseline(data, { today: TODAY, version: "3.14.0", ...options });
const props = (pages, path) => parseDoc(pages.get(path)).meta;

test("dates: day parsing, month arithmetic and words", () => {
  assert.equal(dayOf("≤2018-03-30"), Date.UTC(2018, 2, 30));
  assert.equal(dayOf("soon"), null);
  assert.equal(addMonths("2023-09-15", 30), "2026-03-15");
  assert.equal(addMonths("2023-08-31", 6), "2024-02-29");
  assert.equal(addMonths("≤2020-01-31", 1), "2020-02-29");
  assert.equal(addMonths("", 1), "");
  const now = Date.UTC(2026, 11, 25);
  assert.equal(ago(Date.UTC(2023, 0, 1), now), "3 years ago");
  assert.equal(ago(Date.UTC(2026, 6, 25), now), "5 months ago");
  assert.equal(ago(Date.UTC(2026, 11, 11), now), "2 weeks ago");
  assert.equal(ago(Date.UTC(2026, 11, 24), now), "1 day ago");
  assert.equal(ago(Date.UTC(2027, 1, 1), now), "in 5 weeks");
  assert.equal(ago(now, now), "today");
});

test("status: widely, newly, limited, and discouraged beats the rest", () => {
  assert.equal(statusOf({ status: { baseline: "high" } }), "widely");
  assert.equal(statusOf({ status: { baseline: "low" } }), "newly");
  assert.equal(statusOf({ status: { baseline: false } }), "limited");
  assert.equal(statusOf({ status: { baseline: false }, discouraged: { reason: "x" } }), "discouraged");
  assert.equal(widelyDate(data.features.grid), "2020-04-17");
  assert.equal(widelyDate(data.features["text-wrap-balance"]), "2027-02-01");
  assert.equal(widelyDate(data.features["view-transitions"]), "");
});

test("support helpers: missing browsers and release dates", () => {
  assert.deepEqual(missingBrowsers(data.features["view-transitions"], data.browsers), ["Firefox", "Firefox for Android"]);
  assert.deepEqual(missingBrowsers(data.features.grid, data.browsers), []);
  assert.equal(releaseDate(data.browsers, "chrome", "117"), "2023-09-12");
  assert.equal(releaseDate(data.browsers, "chrome", "≤57"), "2017-03-09");
  assert.equal(releaseDate(data.browsers, "chrome", "999"), "");
});

test("detectHint works out a feature test from the compatibility key", () => {
  assert.equal(detectHint(["css.properties.text-wrap-balance"]).code, "@supports (text-wrap-balance: initial) {\n  /* uses text-wrap-balance */\n}");
  assert.match(detectHint(["css.selectors.has"]).code, /^@supports selector\(:has\)/);
  assert.match(detectHint(["api.Document.startViewTransition"]).code, /"startViewTransition" in Document\.prototype/);
  assert.match(detectHint(["api.Document.startViewTransition"]).note, /static member/);
  assert.match(detectHint(["api.Navigator"]).code, /"Navigator" in globalThis/);
  assert.match(detectHint(["javascript.builtins.Array.at"]).code, /"at" in Array\.prototype/);
  assert.match(detectHint(["html.elements.dialog"]).code, /HTMLUnknownElement/);
  assert.equal(detectHint(["http.headers.Foo"]), null);
  assert.equal(detectHint([]), null);
});

test("the pages: overview, one list per status, groups and features, and nothing for moved or status-less features", () => {
  const { pages, stats } = build();
  assert.deepEqual(stats, { total: 5, widely: 1, newly: 2, limited: 1, discouraged: 1, version: "3.14.0" });
  assert.deepEqual([...pages.keys()].sort(), [
    "Baseline/Discouraged.md", "Baseline/Features/grid.md", "Baseline/Features/marquee.md", "Baseline/Features/popover-new.md", "Baseline/Features/text-wrap-balance.md", "Baseline/Features/view-transitions.md",
    "Baseline/Groups/api.md", "Baseline/Groups/css-layout.md", "Baseline/Groups/css.md", "Baseline/Limited availability.md", "Baseline/Newly available.md", "Baseline/Overview.md", "Baseline/Widely available.md",
  ]);
});

test("every page starts with a yaml properties block that DocLab reads", () => {
  const { pages } = build();
  for (const [path, text] of pages) {
    const doc = parseDoc(text);
    assert.equal(doc.kind, "codeblock", path);
    assert.equal(doc.error, null, path);
    assert.equal(doc.meta.library, "Web platform", path);
    assert.ok(doc.meta.type && doc.meta.documentation && doc.meta.tags.includes("baseline"), path);
  }
  assert.deepEqual(props(pages, "Baseline/Features/grid.md"), {
    type: "web-feature", library: "Web platform", api: "css.properties.grid", documentation: "https://webstatus.dev/features/grid", baseline: "widely-available",
    baseline_low_date: "2017-10-17", baseline_high_date: "2020-04-17", tags: ["baseline", "baseline/widely-available", "css"],
  });
  assert.equal(props(pages, "Baseline/Features/text-wrap-balance.md").baseline, "newly-available");
  assert.equal(props(pages, "Baseline/Features/view-transitions.md").baseline, "limited-availability");
  assert.deepEqual(props(pages, "Baseline/Features/view-transitions.md").tags, ["baseline", "baseline/limited-availability", "css", "api"]);
  assert.equal(props(pages, "Baseline/Overview.md").type, "baseline-overview");
});

test("a Widely available feature says it is ready to use now, with its dates and support table", () => {
  const md = build().pages.get("Baseline/Features/grid.md");
  assert.match(md, /# Grid\n\n> ✅ \*\*Baseline Widely available\*\* since 2020-04-17 \(6 years ago\)\. Supported in all core browsers\. \*\*Ready to use in projects now\.\*\*/);
  assert.match(md, /\| Chrome \| 57 \| 2017-03-09 \(9 years ago\) \|/);
  assert.match(md, /\| Safari on iOS \| 10\.3 \| 2017-03-27/);
  assert.match(md, /\*\*Area:\*\* \[CSS › Layout\]\(\.\.\/Groups\/css-layout\.md\)/);
  assert.match(md, /\*\*Can I use:\*\* \[css-grid\]\(https:\/\/caniuse\.com\/css-grid\)/);
  assert.match(md, /\*\*Specification:\*\* <https:\/\/drafts\.csswg\.org\/css-grid\/>/);
  assert.doesNotMatch(md, /Detect support/);
});

test("a Newly available feature says when it becomes Widely available, and how to detect it", () => {
  const md = build().pages.get("Baseline/Features/text-wrap-balance.md");
  assert.match(md, /> 🆕 \*\*Baseline Newly available\*\* since 2024-08-01 \(2 years ago\)\./);
  assert.match(md, /becomes Widely available on \*\*2027-02-01\*\* \(in 5 weeks\)/);
  assert.match(md, /## Detect support\n\n```css\n@supports \(text-wrap-balance: initial\)/);
  assert.match(md, /## Parts that are not Widely available[\s\S]*`css\.properties\.text-wrap-balance\.flexbox` \| ⚠️ Limited availability/);
});

test("a Limited availability feature names the browsers that lack it", () => {
  const md = build().pages.get("Baseline/Features/view-transitions.md");
  assert.match(md, /> ⚠️ \*\*Limited availability\*\*\. Not supported in all core browsers yet: missing in Firefox, Firefox for Android\./);
  assert.match(md, /\| Firefox \| Not supported \|/);
  assert.match(md, /```js\nif \("startViewTransition" in Document\.prototype\)/);
});

test("a discouraged feature says why, what to use instead, and links the alternative", () => {
  const md = build().pages.get("Baseline/Features/marquee.md");
  assert.match(md, /^# &lt;marquee&gt;$/m);
  assert.match(md, /> ⛔ \*\*Discouraged\*\*\. Avoid it in new projects\./);
  assert.match(md, /Obsolete\. Use CSS animations &lt;b&gt;instead&lt;\/b&gt;\./);
  assert.match(md, /\*\*Use instead:\*\* \[Grid\]\(grid\.md\)/);
});

test("the overview answers 'what can I use now' with counts, a target table and what changes soon", () => {
  const md = build().pages.get("Baseline/Overview.md");
  assert.match(md, /# Web platform features: what is ready to use now/);
  assert.match(md, /\*\*5 features\*\*/);
  assert.match(md, /version 3\.14\.0\) on 2026-12-25/);
  assert.match(md, /✅ \*\*\[Widely available\]\(Widely%20available\.md\): 1\.\*\* Ready to use now\./);
  assert.match(md, /🆕 \*\*\[Newly available\]\(Newly%20available\.md\): 2\.\*\*/);
  assert.match(md, /\| needs to work for nearly everyone \(the usual case\) \| ✅ Widely available \|/);
  assert.match(md, /\| \[CSS\]\(Groups\/css\.md\) \| 1 \| 1 \| 1 \| 3 \|/);
  assert.match(md, /## Becoming Widely available soon[\s\S]*\| \[text-wrap: balance\]\(Features\/text-wrap-balance\.md\) \| 2027-02-01 \| 5 weeks \|/);
  assert.match(md, /## Became Baseline in the last 90 days[\s\S]*\| \[Fresh popover\]\(Features\/popover-new\.md\) \| 2026-11-20 \| Newly available \|/);
});

test("the status lists are grouped by area and carry the dates that matter for each status", () => {
  const { pages } = build();
  const widely = pages.get("Baseline/Widely available.md");
  assert.match(widely, /\*\*1 feature\.\*\*/);
  assert.match(widely, /## CSS \(1\)[\s\S]*\| \[Grid\]\(Features\/grid\.md\) \| Two-dimensional layout with rows and columns\. \| 2020-04-17 \|/);
  const newly = pages.get("Baseline/Newly available.md");
  assert.match(newly, /\| Feature \| What it does \| Newly available since \| Widely available from \|/);
  assert.match(newly, /\| \[text-wrap: balance\]\(Features\/text-wrap-balance\.md\) \| .* \| 2024-08-01 \| 2027-02-01 \|/);
  const limited = pages.get("Baseline/Limited availability.md");
  assert.match(limited, /\| \[View transitions\]\(Features\/view-transitions\.md\) \| .* \| Firefox, Firefox for Android \|/);
  assert.match(pages.get("Baseline/Discouraged.md"), /\| \[&lt;marquee&gt;\]\(Features\/marquee\.md\) \| Obsolete\. .* \| \[Grid\]\(Features\/grid\.md\) \|/);
});

test("a group page counts its sub-areas and lists features by status", () => {
  const { pages } = build();
  const css = pages.get("Baseline/Groups/css.md");
  assert.match(css, /# CSS: what is ready to use/);
  assert.match(css, /3 features: ✅ 1 Widely available, 🆕 1 Newly available, ⚠️ 1 Limited availability\./);
  assert.match(css, /Sub-areas: \[Layout\]\(css-layout\.md\)\./);
  assert.match(pages.get("Baseline/Groups/css-layout.md"), /Part of \[CSS\]\(css\.md\)\./);
});

test("the per-feature and per-group pages can be left out", () => {
  const { pages } = build({ featurePages: false, groupPages: false });
  assert.deepEqual([...pages.keys()].sort(), ["Baseline/Discouraged.md", "Baseline/Limited availability.md", "Baseline/Newly available.md", "Baseline/Overview.md", "Baseline/Widely available.md"]);
  assert.match(pages.get("Baseline/Overview.md"), /\| CSS \| 1 \| 1 \| 1 \| 3 \|/);
});
