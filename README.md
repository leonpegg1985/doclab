# DocLab

[![Build and deploy](https://github.com/leonpegg1985/doclab/actions/workflows/build.yml/badge.svg?branch=main&event=push)](https://github.com/leonpegg1985/doclab/actions/workflows/build.yml)
[![Live site](https://img.shields.io/badge/site-GitHub_Pages-blue?logo=github)](https://leonpegg1985.github.io/doclab/)

Offline markdown documentation viewer + LLM research tool.
Runs LFM2.5 models in the browser with Transformers.js, in a Web Worker (WebGPU or WASM).

## Run

    npm install
    npm run dev          # Vite dev server, http://localhost:3000
    npm run build        # bundles the app into dist/ (and the extension zips into dist/extensions/)
    npm run preview      # serves dist/ locally to try the production build
    npm run typecheck    # type-checks the UI library in src/ui

The project is an npm workspace with two packages, `@doclab/app` (`src/app`) and `@doclab/lib-ui` (`src/ui`); `npm install` at the root installs both,
and the scripts above run from the root. `dist/` is a static site: copy it to any web host (HTTPS or localhost is required for service workers). The service worker
(`dist/sw.js`) is written by a small Vite plugin in `scripts/vite-service-worker.js`, which fills its offline file list with the
hashed files of the build. The PWA plugin is not used. Requires Node.js 20.19 or newer.

Local model files (`models/`) and locally cached libraries (`vendor/`) are served from the web root: for development and builds put
them in `src/app/public/models/` and `src/app/public/vendor/`, and they are copied into `dist/`.

## Storing pages in a folder (optional)

By default pages live in the browser's database. In Settings → Document storage you can keep them in a folder on your computer instead,
as ordinary Markdown files (`guide/intro` becomes `guide/intro.md`), so any editor, Git or a sync tool can work with them.

- Choose the folder, and optionally copy your existing pages into it. The Markdown files already in the folder show up in DocLab.
- Page names and extra details (source, link) are kept in `.doclab/docs.json` in that folder; the Markdown files stay plain.
- Changes made outside DocLab appear when you return to the tab or press Rescan.
- After a browser restart the browser may ask for permission to open the folder again; DocLab shows a Reconnect button.
- "Use the browser instead" switches back and can copy the folder's pages into the browser. Files in the folder are never deleted by switching.
- Deleting a page in DocLab deletes its file. Needs a browser with the File System Access API (Chrome, Edge and other Chromium browsers).

## Models in a folder (optional)

By default downloaded models live in the browser's cache, which has a size limit. In **Local models & export → Model storage** you can choose a folder on your
computer instead (Chrome, Edge and other Chromium browsers):

- Models in the folder load from it with no download. A model that isn't there yet is saved into the folder the first time it loads, and the browser cache is not used.
- **Download to folder…** (on each model) streams a model's files straight to disk, so a download is limited by free disk space rather than by browser storage.
  You pick which precisions to fetch (q4f16, q4, q8, fp16 …); files already in the folder are skipped, and an interrupted file is not kept, so run it again to continue.
- The layout is `<owner>/<repository>/<file>`, the same as `./models/` and the ZIP export, so an existing models folder can be chosen as it is.
- If the browser asks again for permission after a restart, models can't load until you press **Reconnect**; DocLab never falls back to downloading into the browser cache behind your back.
- Running a model still needs enough memory (and for WebGPU, graphics memory) to hold its weights.

## Dev container

`.devcontainer/devcontainer.json` sets up VS Code Dev Containers and GitHub Codespaces: Node 24, the GitHub CLI, `npm ci` (or `npm install` until a lock file is committed)
after the container is created, and forwarded ports 3000 (`npm run dev`) and 4173 (`npm run preview`).

## Offline use

1. Open the app online once so the service worker caches the shell and CDN libraries.
2. Click each model card once to download its weights (stored in the browser cache).
3. Cards tagged "offline ready" work with no connection.

## Models

Defaults are in `src/app/llm/models.js` (`DEFAULT_MODELS`) and editable in the UI via "Edit models".
Verify the 230M and 1.2B-Instruct repo IDs; the 350M and 1.2B-Thinking IDs are confirmed on Hugging Face.

## Hardening for fully offline installs

Pin and vendor the CDN libraries (@huggingface/transformers, marked, dompurify): put marked and dompurify under
`src/app/public/vendor/<host>/<path>` (the app looks there first), or change the imports in `src/app/llm/worker.js` for transformers.

## Features

- Model cards with offline-ready status, per-file download progress, device (WebGPU/WASM) and precision selectors.
- Thinking mode toggle (swaps 1.2B Instruct/Thinking), show/hide reasoning, thinking token budget.
- MDN Web Docs are imported with the documentation importer: install the `doclab-mdn-docs` extension (a processor for the importer, with the GitHub source) and pick an "MDN: …" preset. It downloads that section of github.com/mdn/content (en-US) and converts MDN macros to plain Markdown.
- Error/fallback banner. Inference runs in a Web Worker.
- Web search (Wikipedia or your SearXNG instance), auto-search when docs lack an answer, save pages or research notes as markdown docs.
- Extensions: install zip packages that add UI, commands, hooks and settings. See doc/EXTENSIONS.md and src/extensions/.
- Page properties (YAML front matter, as in Obsidian), search by #tag and key:value, and a page editor with Markdown and Raw modes.
- Mobile-first layout: bottom tab bar switches between Chat and the open Page; document actions live in the ⋯ menu beside search.
- Chat history: chats are saved automatically; create, switch, rename, delete, search, and import/export (JSON, Markdown).
- Coding projects: turn code blocks from a chat into a project linked to that chat (editable files, version history, sandboxed HTML preview, zip download). Chat exports include the linked project.
- Knowledge graph: pages, concepts and links are analysed offline (cached per page) and used to boost search and chat retrieval; explore it from the documents menu.
- Staged startup: an instant splash screen, background indexing/graph building in time slices, lazy worker/WebGPU/extension start, and a slow-network fallback in the service worker. Open with ?safe to skip extensions.

## Project layout

    src/app/          @doclab/app: the web app and its Vite settings (static files are in src/app/public/)
    src/ui/           @doclab/lib-ui: the UI library, TypeScript web components (see src/ui/README.md)
    src/extensions/   extension sources; `npm run build:extensions` writes zips to dist/extensions/
    scripts/          the service worker plugin for Vite, and the extension packager
    dist/             the build (not committed)
    doc/              documentation: EXTENSIONS.md, project-structure.md

See doc/project-structure.md for what each module does.

## Tests

    npm test           # Node's built-in test runner (node --test), no dependencies

A unit test sits next to the file it tests and is named `<file>.test.js` (for example `src/app/chat/chats.test.js`).
The tests cover the modules that do not need a browser: hooks, zip, page properties, chunking, chat export/import,
coding projects, model list validation, storage figures, the knowledge graph, the data explorer, library and local-model helpers,
the extension manifest rules and the service worker plugin. Code that needs the page, the database or a model is checked in a browser.
Tests for the extensions are not written yet, apart from the MDN conversion tests that moved with their code (`src/extensions/doclab-mdn-docs/convert.test.js`).
