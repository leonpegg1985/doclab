# Project structure

```
src/app/          @doclab/app: the web app and its Vite settings; the Vite root (index.html, sw.js and main.js are at its root; static files are in public/)
src/extensions/   extension sources, one folder per extension (built into zips by `npm run build:extensions`)
src/ui/           @doclab/lib-ui: TypeScript web components, one folder per component (see src/ui/README.md)
scripts/          Vite service worker plugin, extension packager
dist/             build output (npm run build)
doc/              documentation
```

Every folder in `src/app/` is one area of the app. Each folder with page wiring also has a `wire.js` that attaches the
event handlers; `main.js` loads every module, then the wiring, then starts the app (`boot.js`).
Variables that several modules assign to live in the shared `state` object (`state.js`).

## Modules

### Entry and state

- `boot.js`: Start-up sequence.
- `main.js`: Entry point: loads every module, then the event wiring, then starts the app.
- `state.js`: Shared mutable state.

### Core helpers

- `core/dom.js`: Tiny DOM helpers.
- `core/libs.js`: Loads the markdown libraries (marked, DOMPurify) from the local vendor folder or the CDN.
- `core/scheduler.js`: Helpers that keep the page responsive during start-up (yield to the browser, time slices, idle callbacks).
- `core/util.js`: Small pure helpers.

### Database access

- `db/chats.js`: IndexedDB access for chats.
- `db/idb.js`: IndexedDB access for documents, the search index and metadata.
- `db/projects.js`: IndexedDB access for coding projects.

### Documents, search and the knowledge graph

- `docs/chunking.js`: Splits pages into chunks for search.
- `docs/editor/editor.js`: The page editor.
- `docs/editor/properties.js`: Page property editor.
- `docs/editor/state.js`: Editor state.
- `docs/editor/toolbar.js`: Markdown toolbar.
- `docs/graph-build.js`: Builds the knowledge graph.
- `docs/graph-view.js`: The knowledge graph view.
- `docs/import.js`: Imports markdown files and folders.
- `docs/layout.js`: Groups and placement of pages in the document tree.
- `docs/library.js`: Loads the library from the database and keeps the index in step.
- `docs/list.js`: Renders the document list.
- `docs/openstate.js`: Which tree nodes are open, and search-driven expansion.
- `docs/operations.js`: Page, folder and group operations (new, rename, move, delete).
- `docs/properties-view.js`: Page properties display.
- `docs/save.js`: Saves pages from the app and from extensions.
- `docs/search.js`: Builds the search index and retrieves chunks for a question.
- `docs/tree.js`: Builds the document tree.
- `docs/viewer.js`: Shows a page.

### Chat

- `chat/composer.js`: The message box and its buttons.
- `chat/head.js`: Chat title and model label in the top bar.
- `chat/history-panel.js`: The chat history panel.
- `chat/options.js`: The docs / web fallback options menu next to Send.
- `chat/render.js`: Chat messages and answer rendering.
- `chat/save.js`: The "Save as doc" button under answers.
- `chat/send.js`: Sends a question: retrieval, web fallback, generation.
- `chat/session.js`: The current chat: create, switch, save.

### Language models

- `llm/config.js`: The model list and the current model selection.
- `llm/device.js`: WebGPU/WASM detection and runtime preferences.
- `llm/download.js`: Model download progress.
- `llm/local-models.js`: Local model folder and model export.
- `llm/model-editor.js`: The model list editor.
- `llm/switcher.js`: Model cards, loading and switching models.
- `llm/worker-client.js`: Talks to the inference Web Worker.

### Web search

- `search/panel.js`: The web search panel.
- `search/web.js`: Web search providers and page fetching.

### Coding projects

- `project/create.js`: Creates a project from a chat.
- `project/session.js`: The current coding project.
- `project/view.js`: The project view.

### Settings, storage and data explorer

- `settings/data-explorer.js`: The app data explorer.
- `settings/library-cache.js`: Locally cached libraries.
- `settings/sidebar.js`: Settings sidebar sections.
- `settings/storage-panel.js`: The storage and cache panel.

### Extension host

- `extensions/bridge.js`: The API the extension host uses to reach the app.

### Shared interface

- `ui/banner.js`: The dismissible status banner and friendly error messages.
- `ui/debug-panel.js`: The debug panel.
- `ui/dialogs.js`: Generic dialog and context menu.
- `ui/drawers.js`: Side panels (documents, settings).
- `ui/menu.js`: Top-level menus and tabs.
- `ui/network.js`: Online/offline handling.
- `ui/views.js`: Chat / page / project views and the reader.

### Pure modules that already existed as separate files

- core/hooks.js: the event and filter bus shared by the app and extensions
- core/zip.js: zip reader and writer
- core/debug.js: error capture for the debug panel
- docs/meta.js: page properties (YAML front matter)
- docs/graph.js: knowledge graph algorithms
- chat/chats.js: chat export, import and Markdown helpers
- project/project.js: project files, versions, preview and zip helpers
- llm/models.js: default model list and validation
- llm/localmodels.js: local model folder and model export
- llm/worker.js: the inference Web Worker
- settings/storage.js: storage figures
- settings/explorer.js: data explorer tree model
- settings/vendorlibs.js: cached library zip
- extensions/manifest.js: permissions and manifest validation
- extensions/host.js: install, activate and the ctx object

## Folders the app creates at run time

`models/` (local model files), `vendor/` (locally cached libraries) and `ext/` (installed extensions) are served from the web root, so
those three names are not used for source code.

## Document storage

Pages are written through `db/idb.js` (`putDoc`, `putMany`, `delDocs`, `loadAllDocs`), which sends them to the browser database or, when
the user has opted in, to a folder store:

- `db/folder-store.js`: pages as Markdown files in a folder handle (names, file paths, change detection); no browser APIs of its own.
- `db/folder-access.js`: picking a folder, remembering its handle in IndexedDB, permission checks.
- `docs/folder-storage.js`: the current mode and the flows (connect, reconnect, switch back, rescan).
- `settings/docs-storage-panel.js`: the "Document storage" section in Settings.

When the folder is the chosen store but isn't connected (permission needed, folder forgotten, unsupported browser), pages are not read
from or written to the browser database; the app shows a banner and the Settings section explains what to do.

## Model storage

Models are kept in the browser cache (Transformers.js's default) or, when the user opts in, in a folder:

- `llm/model-folder.js`: the current mode and the flows (connect, reconnect, switch back). The folder handle is remembered in IndexedDB (`db/folder-access.js`).
- `llm/model-folder-cache.js`: reads and writes the folder as a Transformers.js `env.customCache` (`match` and `put`); also lists what the folder holds. No DOM, so the worker uses it too.
- `llm/model-download.js`: lists a repository on the Hugging Face Hub, groups its ONNX files by precision and streams the chosen files into the folder.
- `llm/worker.js`: gets the folder handle with each load message and switches `env` between the browser cache and the folder cache.
- `llm/local-models.js`: the "Model storage" section and the per-model "Download to folder…" button.
- `db/fake-fs.js`: an in-memory folder for unit tests (not part of the app).

## Build

`npm run build` bundles `src/app` with Vite into `dist/`. The only custom step is `scripts/vite-service-worker.js`: it writes
`dist/sw.js` with the bundle's hashed file names in the `SHELL` list (what is cached for offline use) and copies `sw/vendor.js`
and `sw/models.js` next to it. Bump `VERSION` in `src/app/sw.js` when you release a new build so old caches are removed.

Dynamic `import()` calls that must stay untouched (libraries from `vendor/` or the CDN, extension files from `ext/`) are marked
`/* @vite-ignore */`.
