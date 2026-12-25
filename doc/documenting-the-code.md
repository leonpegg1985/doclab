# Documenting the code

Every exported function, class and constant gets a JSDoc comment (`/** … */`) right above it. The comment says what it is for and how to use it, so a reader does not have
to read the body. The same style is used in the app (`src/app`, JavaScript) and the library (`src/ui`, TypeScript, where the types replace the `{type}` parts).

## What a comment contains

1. **A first sentence** that says what it does, in plain words. Say what the caller gets or what changes on the page, not how it is done.
2. **More detail only when it helps**: limits (such as "at most 500 entries"), what is refused, what happens on failure, what it announces on the hook bus.
3. **`@param <class 'type'> name`** for each parameter, with its meaning and, when optional, `[name]` and the default. **`@returns <class 'type'>`** when it returns something.
   **`@throws`** when it throws an error that a caller is expected to show or handle.
4. **`@example`** with a few lines of real code and, as a trailing `//` comment, what the result is. Examples are checked: the ones in `core/` and `chat/chats.js`
   are run by `src/app/core/doc-examples.test.js`, so they cannot drift from the code. When you add an example to a pure function, add it there too.

```js
/**
 * A chat title made from the first question: white space tidied up, and cut to 58 characters with an ellipsis when longer.
 * @param {string} q The question.
 * @returns {string} The title, or `"New chat"` when the question is empty.
 * @example
 * titleFrom("  How do   closures\n work? ");   // "How do closures work?"
 */
export const titleFrom = q => { … };
```

Comments inside functions are for the *why* of a surprising line, not for restating it. Library components keep their element documentation (attributes, slots, parts, events, an
example in markup) in the comment above the class; see `src/ui/button/index.ts`.

## Progress

Documented so far (69 of 397 exports in `src/app`; the library was already documented, and the class comments of `dl-tree` and `dl-code-block` are now attached to the classes):
`core/dom.js`, `core/util.js`, `core/hooks.js`, `core/debug.js`, `core/scheduler.js`, `core/zip.js`, `core/libs.js`, `chat/chats.js`, `chat/render.js`, `chat/save.js`, `chat/head.js`, `chat/options.js`, `chat/session.js`, `chat/send.js`, `chat/history-panel.js`, `chat/wire.js (module comment)`.

Still to do, most exports first:
- `db/idb.js` (17)
- `llm/localmodels.js` (14)
- `docs/layout.js` (14)
- `settings/explorer.js` (13)
- `project/project.js` (12)
- `docs/openstate.js` (10)
- `settings/data-explorer.js` (9)
- `llm/model-download.js` (9)
- `docs/graph.js` (9)
- `settings/vendorlibs.js` (8)
- `llm/models.js` (8)
- `llm/model-folder.js` (8)
- `docs/tree.js` (8)
- `db/folder-access.js` (8)
- `search/web.js` (7)
- `llm/model-folder-cache.js` (7)
- `llm/device.js` (7)
- `extensions/manifest.js` (7)
- `docs/meta.js` (7)
- `settings/storage.js` (6)
- `settings/storage-panel.js` (6)
- `project/view.js` (6)
- `docs/operations.js` (6)
- `docs/graph-build.js` (6)
- `docs/folder-storage.js` (6)
- and 35 more files.

## Generated pages and their properties

`npm run docs` turns these comments into Markdown pages in `doc/api/` (`npm run docs:check` fails when they are out of date). Each page starts with a properties block in the form DocLab reads,
a fenced `yaml` block at the very start of the page, so the pages can be imported into the library and searched by tag or property:

```yaml
type: api-module
library: DocLab
api: hooks
documentation: src/app/core/hooks.js
tags: [javascript, doclab, api, core]
```

`type` is `api-module` (or `api-element` for a UI component, with `api: <dl-tabs>`, or `api-index` for the index pages), `library` is DocLab, DocLab UI or DocLab extensions,
`api` lists what the file exports, `documentation` is the source file, and `tags` holds the language, the library, `api` and the area (`core`, `chat` …; `web-component` for elements).
