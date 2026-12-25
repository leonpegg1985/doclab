// Small pure helpers.

/**
 * Turns a title into a file-name-safe slug: lower case, letters and digits separated by single hyphens, at most 60 characters.
 * @param {string} s Any text.
 * @returns {string} The slug, or `"untitled"` when nothing usable is left.
 * @example
 * slugify("How do closures work?");   // "how-do-closures-work"
 * slugify("???");                     // "untitled"
 */
export const slugify = s => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 60) || "untitled";
/**
 * Escapes `<` and `>` so a title can be put in a Markdown heading without becoming a tag.
 * @param {string} s
 * @returns {string}
 * @example
 * escTitle("Use <b> sparingly");   // "Use &lt;b&gt; sparingly"
 */
export const escTitle = s => s.replace(/</g, "&lt;").replace(/>/g, "&gt;");
/**
 * The address of a library page inside the app: a `#doc:` link that the viewer turns into the page.
 * Parentheses are encoded too, so the link survives being written in Markdown `[text](link)`.
 * @param {string} n A document name, such as `"research/closures"`.
 * @returns {string}
 * @example
 * docLink("research/how-to (v2)");   // "#doc:research%2Fhow-to%20%28v2%29"
 */
export const docLink = n => "#doc:" + encodeURIComponent(n).replace(/[()]/g, c => "%" + c.charCodeAt(0).toString(16));
/**
 * Today's date as `YYYY-MM-DD` (UTC), the format used by date properties.
 * @returns {string}
 * @example
 * today();   // "2026-12-25"
 */
export const today = () => new Date().toISOString().slice(0, 10);
/**
 * Is this value a web address (`http://` or `https://`, no spaces)?
 * @param {unknown} s
 * @returns {boolean}
 * @example
 * isUrl("https://example.org/a");   // true
 * isUrl("ftp://example.org");       // false
 */
export const isUrl = s => typeof s === "string" && /^https?:\/\/\S+$/.test(s);
