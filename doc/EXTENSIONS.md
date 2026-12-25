# DocLab extensions

Extensions are zip files. They can add, change and remove UI, add commands, change prompts and answers,
register web-search providers and models, and react to app lifecycle events. Install one from
**Models panel → Manage extensions → Install from zip…**. Extensions are stored in the browser and work offline.

> **Security.** An extension is JavaScript running inside the app with access to your documents, chat and
> storage. The permissions below are checked by the `ctx` API and shown before install, but they are not a
> sandbox: a malicious extension can bypass them. Install only extensions you trust.
> Open the app with `?safe` in the address (for example `index.html?safe`) to start with every extension disabled.

## Package layout

```
my-extension.zip
  manifest.json      required
  index.js           ES module (the "main" file)
  style.css          optional, listed in "styles"
  assets/...         optional files, reachable with ctx.assets.url("assets/x.png")
```
A single wrapping folder is fine. Limits: 500 files8, 50 MB unpacked. File names may use letters, digits, `. _ - @ + space /`.
Relative imports between your own files work (`import "./util.js"`).

## manifest.json

```json
{
  "id": "my-extension",
  "name": "My Extension",
  "version": "1.0.0",
  "description": "What it does",
  "author": "You",
  "apiVersion": 1,
  "main": "index.js",
  "styles": ["style.css"],
  "permissions": ["ui", "docs.read"],
  "hosts": ["api.example.com"],
  "settings": [
    { "key": "persona", "label": "Persona", "type": "select", "options": ["a", "b"], "default": "a" },
    { "key": "enabled", "label": "Do the thing", "type": "boolean", "default": true }
  ]
}
```
`id` is lowercase letters, digits, `.`, `-`, `_`. Provide `main`, `styles`, or both. Setting types: `text`, `number`, `boolean`, `select`.
Installing a zip with an existing `id` updates it (the new version replaces the old one).

## Permissions

| Permission | Allows |
|---|---|
| `ui` | add/update/remove elements, patch existing elements, styles, message buttons, dialogs |
| `docs.read` | list, read, search and open pages; doc and index hooks |
| `docs.write` | save and delete pages; `doc:beforeSave` |
| `chat` | `chat:*` hooks and the chat API |
| `models` | list, select and add models; `model:*` hooks |
| `llm` | run the loaded model with `ctx.llm.generate` |
| `network` | `ctx.net.fetch` to the hostnames in `hosts` (`*.example.com` allowed) |
| `commands` | register command-palette commands (Ctrl/Cmd+K) |
| `web` | register web-search providers |

## Lifecycle

Export these from `main` (named exports, or a default-exported object). All are optional and receive `ctx`.

| Function | Called |
|---|---|
| `install(ctx)` | once, the first time the extension is installed |
| `update(ctx, previousVersion)` | after an update, before `activate` |
| `activate(ctx)` | at startup, after install/update, and when enabled |
| `deactivate(ctx)` | when disabled, updated or removed, and before uninstall |
| `uninstall(ctx)` | when removed (only if it was active) |

Everything added through `ctx` (elements, hooks, commands, styles, listeners, timers, patches, models, providers)
is removed automatically when the extension is deactivated.

## The ctx object

- `ctx.id`, `ctx.manifest`, `ctx.app.version`, `ctx.log.info/warn/error` (shown in the debug panel)
- `ctx.on(name, fn, { priority })` register an event observer **or** a filter (see hooks)
- `ctx.emit("my-id:event", payload)` custom events (names must start with your id or `ext:`)
- `ctx.ui.add(slot, content, { id, position: "start"|"end", tag })` returns the element
  - `content`: an HTML string (sanitized), a DOM node, or `el => {...}`
  - slots: `topbar`, `chat-top`, `composer` (inside the chat options menu next to Send), `reader`, `docs-top`, `docs-bottom`, `models-bottom`
- `ctx.ui.update(id, content | { text, html, attrs, style, addClass, removeClass, hidden })`
- `ctx.ui.remove(id)`
- `ctx.ui.patch(selector, spec)` change existing elements; reverted automatically. `ctx.ui.hide(selector)` is a shortcut
- `ctx.ui.query(sel)`, `queryAll(sel)`, `listen(target, type, fn)`, `addStyle(css)`
- `ctx.ui.addMessageAction({ id, label, title, run({ question, answer, sources, el }) })` button under each answer
- `ctx.ui.banner({ level, title, message, timeout, action })`, `ctx.ui.modal({ title, message, content })`, `ctx.ui.prompt({ title, fields })`
- `ctx.commands.register({ id, title, run })`
- `ctx.docs.list() / get(name)` (includes parsed `meta`) / current() / search(q, k) / open(name) / save({ name, title, text, group }) / remove(name)`
  - `ctx.docs.saveMany([{ name, title, text, group, source }]) / removeMany(names)` write or delete many pages with one refresh (use these for imports)
- `ctx.chat.send(text) / addMessage(role, markdown) / history() / clear()` (clear starts a new chat; the old one stays in history)
- `ctx.models.list() / active() / select(id) / add({ label, id, thinking })`
- `ctx.llm.generate(messages, { maxTokens, onToken })` returns the answer text
- `ctx.web.registerProvider({ id, label, search(q, n, signal), fetchPage?(result, signal) })`
  where `search` returns `[{ title, url, snippet }]` and `fetchPage` returns markdown
- `ctx.net.fetch(url, init)`
- `ctx.storage.get/set/remove/keys` and `ctx.settings.get/all/set/onChange`
- `ctx.assets.url(path) / text(path) / json(path) / blob(path)`
- `ctx.setTimeout`, `ctx.setInterval` (cleared on deactivate)

## Hooks

**Events** (observers; return value ignored): `app:ready`, `docs:changed {count}`, `index:updated {chunks}`,
`doc:opened {name}`, `doc:rendered {name, el}`, `doc:saved {name}`, `doc:deleted {names}`, `model:loading {model, device, dtype}`,
`model:ready {model, device, dtype}`, `chat:send {question, model}`, `chat:response {question, answer, sources, model}`,
`chat:error {question, error}`, `kg:updated {docs, concepts, links}`, `project:created {id, added, updated, same}`, `project:updated {id, ...}`, `chat:saved {id}`, `chat:new {id}`, `chat:switched {id}`, `ext:activated {id}`, `ext:deactivated {id}`.

**Filters** (receive a value and an info object; return a new value, or nothing to leave it unchanged):

| Name | Value | Notes |
|---|---|---|
| `retrieve:results` | array of sources | rerank, filter or add sources before prompting |
| `chat:systemPrompt` | string | change the system prompt |
| `chat:beforeSend` | `{ question, srcs, messages, maxTokens, model, cancel }` | edit any field; set `cancel` to a message to stop sending |
| `chat:output` | string | final answer text, before it is saved or shown |
| `doc:markdown` | string | **synchronous**; the page body (properties block removed) before the viewer renders it |
| `doc:beforeSave` | doc object | before imports, saves and editor saves (`info.source` is `import`, `edit` or `app`); return `null` to skip the doc |

Handlers run in `priority` order (lower first, default 10). An error in one handler is logged and skipped.

## Packaging

```
cd my-extension && zip -r ../my-extension.zip .
```
See `src/extensions/` for working examples: `prompt-tools` (filters, settings, commands, model calls) and the documentation importer
extensions (`doclab-importer`, its sources and processors). Build zips from that folder with `npm run build:extensions`.

## Page properties written by the importer

Every page the documentation importer saves starts with a fenced `yaml` properties block, the form DocLab reads (`splitMeta` in `src/app/docs/meta.js`):

```yaml
type: api-method
library: JavaScript
api: Array.prototype.map(callbackFn)
documentation: https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Array/map
title: Array.prototype.map()
tags: [javascript, mdn, api, javascript-instance-method]
source_url: https://github.com/mdn/content/blob/main/files/en-us/web/javascript/reference/global_objects/array/map/index.md
imported_from: mdn/content
```

A processor sets `type`, `library`, `api` and `documentation` in the `meta` of the page draft its `page:process` hook returns, and `tags` on the draft itself; `composePage` (in `doclab-importer/core.js`)
writes them in that order, then `title`, `aliases`, `tags`, any other `meta` keys, `source_url` and `imported_from`. Whatever a processor leaves out is filled in: `type` becomes `documentation`,
`library` the repository's name (or the source's label) and `documentation` the address of the file the page came from. Use `api-method`, `api-function`, `api-constructor`, `api-property`, `api-event`,
`api-class`, `api-element`, `api-module` for pages that document one API, and `documentation` for guides. The MDN, Node.js and Docusaurus processors are examples
(`mdnMeta` in `doclab-mdn-docs/convert.js`, `nodeMeta` in `doclab-nodejs-docs/meta.js`); a page that already has a properties block, in either form, is read back without being wrapped twice.

## Baseline documentation (`doclab-baseline-docs`)

A documentation source that is not a repository. It downloads the [web-features](https://github.com/web-platform-dx/web-features) data behind web.dev's Baseline (from jsDelivr, the newest release or a version you choose)
and writes pages that say which web platform features are ready to use now: an **Overview** (the short answer, a table for choosing a target, counts per area, what becomes Widely available soon and what became Baseline
in the last 90 days), a list per status (**Widely available**, **Newly available**, **Limited availability**, **Discouraged**), a page per area and a page per feature (first supported version per browser, the date it became or will become
Widely available, a way to detect it in code, specifications and links). Pages carry the properties `type` (`web-feature`, `baseline-overview` …), `library: Web platform`, `api` (the feature's compatibility key),
`documentation`, `baseline` (`widely-available`, `newly-available`, `limited-availability`) and `tags` such as `baseline/widely-available`, so you can search the library with `baseline:widely` or `#baseline/widely-available`.
Choose "Baseline: what is ready to use now" in the importer; the pure page builder is `baseline.js`.

## How it works

Files are saved to Cache Storage and served by the service worker from `ext/<id>-r<revision>/…`, so relative
imports, images and fonts work offline. Each install bumps the revision, so updates never load stale modules.
Extensions need the service worker to be controlling the page: reload once after the first visit.
