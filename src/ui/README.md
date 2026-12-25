# DocLab UI

Web components written in TypeScript, to replace the old interface code in `src/app/ui/` piece by piece.
Plain custom elements with Shadow DOM and no runtime dependencies. Every tag starts with `dl-`.

    import "@doclab/lib-ui";          // registers every element
    import { DlButton } from "@doclab/lib-ui";

## Layout

Every component is a folder with three files named after it:

    src/ui/
      index.ts            loads every component and exports the classes
      element/            the base element all components extend
        index.ts          class DlElement
        element.html      the base template (a single <slot>)
        element.css       styles of the bare <dl-element>
        global.css        shared styles and design tokens, adopted by every component
      form-element/       DlFormElement, the base of every form control (extends DlElement)
      button/             <dl-button>      index.ts, button.html, button.css
      banner/             <dl-banner>
      dialog/             <dl-dialog>
      menu/               <dl-menu>
      menu-item/          <dl-menu-item>
      tabs/               <dl-tabs>
      tab/                <dl-tab>
      input/  textarea/  select/  checkbox/  switch/  slider/  file-button/     the form controls
      icon/  icon-button/  tag/  progress/  spinner/  tooltip/  card/  empty-state/     small building blocks
      toast/  toast-region/  splash/  log-view/     feedback: <dl-toast>, <dl-toast-region>, <dl-splash>, <dl-log-view>
      panel/              <dl-panel>, the large modal panel
      code-block/  markdown/  message/  composer/  listbox/  properties/  graph/     app widgets
      field/              <dl-field>, a label, help text and error message around a control
      sidebar/  section/  segmented/  segment/  tree/  tree-item/     navigation: <dl-sidebar>, <dl-section>, <dl-segmented>, <dl-tree>

## Adding a component

1. Make `src/ui/<name>/` with `index.ts`, `<name>.html` and `<name>.css`.
2. In `index.ts`, extend `DlElement`, set `static tag`, `html`, `css` and `observed` (the attributes to watch), then override what you need:
   `ready()` runs once after the template is rendered, `update()` copies attributes into the shadow DOM (and runs after every change of an observed attribute),
   `connected()` and `disconnected()` run when the element enters and leaves the page. End the file with `YourClass.define()`.
3. Import and export it in `src/ui/index.ts` and add it to `components`.

Put anything that more than one component needs (a token, a reset, a utility rule) in `element/global.css`, not in each component's CSS.

`DlElement` also gives you `this.$()` and `this.$$()` (shadow DOM queries), `this.emit()` (events that leave the shadow DOM), attribute helpers
(`bool`, `str`, `num` and their setters) and `this.signal` (aborted when the element leaves the page, for document-level listeners).
Use `override` on every member you replace, and put CSS in the `.css` file rather than in TypeScript.

## Form controls

`dl-input`, `dl-textarea`, `dl-select`, `dl-checkbox`, `dl-switch`, `dl-slider` and `dl-file-button` extend `DlFormElement`, which makes them real form controls:

- they are submitted with their `<form>` (`new FormData(form)`), follow `<fieldset disabled>` and `form.reset()`, and have `name`, `value`, `form`, `labels`, `validity` and `checkValidity()` like native controls;
- validation (`required`, `minlength`, `pattern` …) is done by the native control inside and reported through the element, so `form.reportValidity()` and the `invalid` event work;
- a `<label for="id">` that points at the element works: clicking it focuses the control, and its text becomes the accessible name;
- `input` events cross the shadow DOM as they are, and `change` is sent again from the element.

To write a new control: extend `DlFormElement`, return the native control from `control()` and pass it to `bindControl()` in `ready()`, copy attributes to the shadow DOM in `paint()`,
and say what is submitted in `formValue()` and how to start over in `resetValue()`. The shared box and focus styling is the `dl-control` and `dl-bare` classes in `element/global.css`.

`<dl-field label="Email" help="…">` wraps any control: it names it, shows its validation message under it (and sets the control's `invalid` attribute), and clears the message when the value is valid again.

## Navigation

- `<dl-sidebar heading="Settings" side="end">` is a column of the page layout on wide screens (`breakpoint`, default 1100px) and a slide-in drawer with a backdrop on narrow ones
  (`open`, `show()`, `close()`, Escape and the backdrop close it, and focus goes back to where it was). The title and close button stay at the top, the `footer` slot at the bottom.
- `<dl-section heading="Models" open>` is a collapsible section whose title sticks under the sidebar's header until the section has scrolled past (it reads `--dl-sticky-top`, which the sidebar sets).
- `<dl-segmented>` with `<dl-segment value="…">` children switches between exclusive choices (views, modes). It is a radio group and a form control, with arrow-key navigation and an optional `badge`.
- `<dl-tree>` with nested `<dl-tree-item label="…">` is a keyboard-navigable tree (ARIA tree): one tab stop, arrows to move, open and close branches, `dl-select` when an item is chosen.
  Items can have `icon`, `count` and `actions` slots.

## Building blocks

- `<dl-icon name="close">` draws one of 37 built-in SVG icons (see `icon/icons.ts`) in the text colour; `DlIcon.register(name, markup)` adds more. Give it a `label` to make it meaningful to screen readers.
- `<dl-icon-button icon="trash" label="Delete">` is a square icon-only button (extends `dl-button`); `toggle` makes it a pressed/unpressed switch. `size` is `sm`, default or `lg`.
- `<dl-tag variant="ok">`, `removable` adds a ✕ that sends a cancelable `dl-remove`.
- `<dl-progress value="40" show-value>` (no `value` means indeterminate; turns green at `max`) and `<dl-spinner label="Loading">`.
- `<dl-tooltip for="id">Text</dl-tooltip>` shows on hover (after `delay`) and keyboard focus, in the browser's top layer so scrolling containers don't clip it, and flips to the other side when there is no room.
- `<dl-card heading="…" description="…">` groups a thing's icon, title, tags, actions, body and footer, and hides the parts that are empty. `interactive` makes the whole card a button, `selected` marks it.
- `<dl-empty-state icon="folder" heading="…" description="…">` with an `actions` slot, for lists and panels with nothing in them.

## Feedback

- `<dl-toast-region position="bottom-end">` with `region.show({ level, heading, message, timeout, action })` stacks short messages in a corner. Toasts close themselves (the timer pauses on hover and focus),
  are announced to screen readers (alert for warnings and errors), can carry an action button, and appear above open dialogs. `max` limits how many show at once.
- `<dl-splash heading="DocLab" value="6" text="Starting…">` is the loading screen: logo, bar, status line, optional action buttons. `setProgress()`, `warn()`, `fail()` and `finish()` drive it; `finish()` fades it out and sends `dl-done`.
- `<dl-log-view levels="log info warn error">` is the console for the debug panel: `add({ t, level, src, text })`, level and source filters, a ring buffer of `max` entries, follows the newest entry until you scroll up, and `text()` for copying.

## Panels

`<dl-panel heading="Local models" size="lg">` replaces the app's full-screen overlay panels (settings, models, data explorer, knowledge graph, chat history). It is a modal panel at the top of the window
with a backdrop; the header (title, your `actions` buttons, ✕), the `toolbar` area (search box, status line) and the `footer` stay put while the body scrolls. Sizes `sm`, `md` (default), `lg`, `xl`;
`fill` makes it as tall as the window for panels that lay out their own content. Escape, the backdrop and ✕ close it, and a cancelable `dl-before-close` event can stop that
(for unsaved changes); `persistent` turns off Escape and the backdrop. Panels can be opened on top of one another, and focus returns to where it was when one closes.
`dl-dialog` stays for small questions.

## App widgets

- `<dl-markdown>` shows Markdown with a small built-in converter that escapes everything and only allows safe links (no sanitizer needed); `DlMarkdown.configure({ parse, sanitize })` swaps in marked + DOMPurify.
  Renders at most once per frame while text streams in. Fenced code becomes `<dl-code-block>`; link clicks send a cancelable `dl-link`.
- `<dl-code-block language="js">` shows code as text with a copy button, optional `lines`, `wrap` and `max-height`.
- `<dl-message author="assistant">`: `message.value = "<think>…</think>answer"` shows a collapsible Reasoning section (open while thinking, closed after) and the answer as Markdown. User, error and system messages are plain text.
  `sources`, an `actions` slot, `copyable`, `streaming`, `hide-reasoning` and `flash()`.
- `<dl-composer>`: growing text field, Send/Stop, Enter to send (new line on touch screens), an options pop-up in the `options` slot. Events `dl-send` (cancelable) and `dl-stop`.
- `<dl-listbox filterable>` with `items = [{ value, label, hint, description, keywords, group, disabled }]`: command palette and pickers, with keyboard navigation and match highlighting. Event `dl-select`.
- `<dl-properties>` edits an object of page properties (types text, list, number, checkbox, date, datetime, object). Events `dl-change` and `dl-reject`.
- `<dl-graph>` draws nodes and links on a canvas, with a keyboard-accessible node list. Event `dl-node-select`.

## Recent improvements

- `dl-banner` uses `dl-icon` and `dl-icon-button` instead of emoji and a text ✕.
- `dl-menu` draws its popup in the top layer (above dialogs and panels, never clipped), closes when the page scrolls, and has type-ahead. `dl-menu-item type="checkbox|radio"` with `checked` (and `name` for radio groups) makes entries checkable.
- `dl-tree reorderable` lets items be dragged (before / inside / after, with the drop place marked and closed branches opening on hover) or moved with Alt+arrow keys. The tree sends a cancelable `dl-move`, then moves the element and sends `dl-moved`.
- `dl-code-block` colours JavaScript/TypeScript, JSON, Python, shell, CSS, SQL, HTML/XML and C-like code (`DlCodeBlock.highlighter` replaces the colourer, `no-highlight` turns it off; `--dl-code-*` set the colours).
- `dl-graph` pans (drag), zooms (wheel, buttons, +/−/0) and resets (double-click); `no-zoom` fixes the view.
- `dl-listbox` builds 200 rows at a time, so lists of thousands of items open instantly.

Known limit: a modal dialog blocks clicks on everything outside it, so a toast that appears while a dialog is open can be read but not clicked until the dialog closes.

## Styling

`element/global.css` holds the styles every component shares: the design tokens, the box-sizing and `[hidden]` resets, the focus ring and the host defaults.
`DlElement` turns it into one constructable stylesheet, and every component's shadow root adopts that same object (`adoptedStyleSheets`) ahead of its own
`<name>.css`, so a component's CSS can override anything in it. Browsers without adopted stylesheets get a `<style>` copy instead.

The tokens read the app's colours (`--bg`, `--panel`, `--line`, `--fg`, `--mut`, `--acc`) and expose their own (`--dl-accent`, `--dl-panel`, `--dl-radius` …).
Set a token on an element or a parent to change it. To restyle every component at once, edit the shared sheet:

    import { globalStyles } from "@doclab/lib-ui";
    globalStyles?.insertRule(":host { --dl-radius: 4px; }", globalStyles.cssRules.length);

Inner parts can be styled from outside with `::part()`, for example `dl-button::part(button)`.

## Shared helpers (`element/`)

Behaviour that several components need lives in small modules next to `DlElement`, so each component states what it wants and the details are done once:

| Module | What it does | Used by |
|---|---|---|
| `keys.ts` | `navigate()` works out where the focus goes for arrow keys, Home, End and Page keys (wrapping, orientation, disabled items); `TypeAhead` finds the item that starts with the typed letters; `isPrintable()` | listbox, menu, tabs, segmented, tree |
| `position.ts` | `computePlacement()` (pure) puts a popup beside an anchor, flips to the other side when it does not fit and keeps it inside the window; `placePopup()` applies it to an element | menu, tooltip |
| `popup.ts` | `initPopup`, `openPopup`, `closePopup`, `isPopupOpen`: top-layer popovers with a fixed-position fallback | menu, tooltip, toast-region |
| `focus.ts` | `focusableIn()` lists what Tab stops at through shadow roots and slots; `trapFocus()` keeps Tab inside a container; `rememberFocus()`; `deepActiveElement()` | sidebar drawer |
| `dismiss.ts` | `dismissOn()` calls back on a press outside an element (shadow DOM aware) or on Escape | menu, composer, sidebar |
| `id.ts` | `uid("tab")` gives `dl-tab-1`, `dl-tab-2` … | tabs, tooltip |
| `clipboard.ts` | `copyText()` | code-block, message |

## Unit tests

Files named `*.test.ts` next to the code test the pure parts (key navigation, type-ahead, popup placement, reasoning split, property conversion, graph layout, code colouring) with `node:test`.
They import their subjects with the `.ts` extension, so Node can run them directly (Node 22.18 or later, which includes the Node 24 used in CI; `npm test` finds them). `tsc` checks them too.
Testing the components themselves needs a DOM, which is the next step.

## Checking

    npm run typecheck     # tsc, no output files (from the project root; or `npm run typecheck -w @doclab/lib-ui`)

Vite compiles the TypeScript and inlines the `.html` and `.css` files (`?raw` imports) when the app is built or served.

## Light, dark and system themes

Import `@doclab/lib-ui/theme.css` once in the application entry point, then set `data-dl-theme="light"`, `"dark"` or `"system"` on the document root or a container. `system` follows the OS setting. With no theme attribute, components retain their existing dark defaults and continue to read the legacy app colour variables. For scoped overrides, set `--dl-theme-*` palette variables on the themed container. The stylesheet themes library components, not legacy app markup.

## Testing

`npm test` (from the project root) runs every unit test: the app's (`*.test.js`) and this library's (`*.test.ts`, next to the component they test).
`npm test -- src/ui/tabs` runs only the test files whose path contains that text. The TypeScript is loaded by `src/ui/testing/register.mjs` (Node 20.6 or later), which resolves
extensionless imports and `?raw` files like the bundler does and turns `.ts` into JavaScript with the project's own TypeScript.

The elements need a DOM, so the tests run on a small emulator written for this project (`src/ui/testing/dom/`, no dependencies). It covers what the library uses:
the node tree, parsing and serialising, selectors, events (capture, bubbling, shadow DOM retargeting, composed paths, default actions such as a checkbox click or Escape on a dialog),
custom elements with shadow DOM, slots and form association (`ElementInternals`), form controls with validation and `FormData`, focus, `MutationObserver`, `<dialog>`, `<details>`,
a recording `<canvas>`, `matchMedia`, animation frames, the clipboard and storage. It has **no layout**: every box is zero until a test sets one with `box()` or `resize()`.
It is checked against browser behaviour by `src/ui/testing/dom.test.ts` and `forms.test.ts`.

A test file starts with the setup (which installs the emulator before the library is loaded) and then uses the helpers:

    import "../testing/setup";
    import { test } from "node:test";
    import assert from "node:assert/strict";
    import { cleanup, click, inner, mount, record, settle } from "../testing";
    import "../index";

    test("a button clicks", () => {
      const b = mount("<dl-button>Save</dl-button>");
      const clicks = record(b, "click");
      click(inner(b, "button"));
      assert.equal(clicks.length, 1);
      cleanup();
    });

The helpers (`src/ui/testing/index.ts`): `mount`, `cleanup`, `settle` (microtasks and 0 ms timers: slot changes, mutation observers, toggle events), `frame`, `box` and `resize` (give an element a size),
`media` (make a media query match), `click`, `press` (a key with a browser's default actions for buttons and checkboxes), `type` and `enter` (what typing does to a native control), `commit`,
`inner` (a part of a component's shadow DOM), `shadowText`, `record` (collect events) and `clipboard`.
Things the emulator cannot show, such as layout, painting and the top layer, still need a browser; the browser checks used while building the library remain the way to see those.
