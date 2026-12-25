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
      button/             <dl-button>      index.ts, button.html, button.css
      banner/             <dl-banner>
      dialog/             <dl-dialog>
      menu/               <dl-menu>
      menu-item/          <dl-menu-item>
      tabs/               <dl-tabs>
      tab/                <dl-tab>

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

## Styling

`element/global.css` holds the styles every component shares: the design tokens, the box-sizing and `[hidden]` resets, the focus ring and the host defaults.
`DlElement` turns it into one constructable stylesheet, and every component's shadow root adopts that same object (`adoptedStyleSheets`) ahead of its own
`<name>.css`, so a component's CSS can override anything in it. Browsers without adopted stylesheets get a `<style>` copy instead.

The tokens read the app's colours (`--bg`, `--panel`, `--line`, `--fg`, `--mut`, `--acc`) and expose their own (`--dl-accent`, `--dl-panel`, `--dl-radius` …).
Set a token on an element or a parent to change it. To restyle every component at once, edit the shared sheet:

    import { globalStyles } from "@doclab/lib-ui";
    globalStyles?.insertRule(":host { --dl-radius: 4px; }", globalStyles.cssRules.length);

Inner parts can be styled from outside with `::part()`, for example `dl-button::part(button)`.

## Checking

    npm run typecheck     # tsc, no output files (from the project root; or `npm run typecheck -w @doclab/lib-ui`)

Vite compiles the TypeScript and inlines the `.html` and `.css` files (`?raw` imports) when the app is built or served.
