// Tiny DOM helpers.

/**
 * Finds an element by its id: shorthand for `document.getElementById`.
 * @param {string} id The element's id (without the `#`).
 * @returns {HTMLElement} The element. It is `null` when the page has no such id, so ids used here must exist in `index.html`.
 * @example
 * $("send").hidden = true;
 */
export const $ = id => document.getElementById(id);
/**
 * Creates an element in one line.
 * @param {string} tag The tag name, such as `"div"` or `"dl-button"`.
 * @param {string} [cls] A class name (or several, separated by spaces).
 * @param {string} [text] Text for the element. It is set as text, never as HTML.
 * @returns {HTMLElement} The new, detached element.
 * @example
 * const row = mkEl("div", "rel", "Links to");   // <div class="rel">Links to</div>
 * parent.append(row);
 */
export const mkEl = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
