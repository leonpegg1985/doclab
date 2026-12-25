// The docs / web fallback options (the pop-up itself is <dl-composer>'s); a dot on its button shows when they differ from the default.
import { $ } from "../core/dom.js";

/** Puts a dot on the composer's options button when "Use my docs" or "Web fallback" differs from its default (docs on, web off), so a changed setting is visible. */
export const syncOptsFlag = () => $("msgBox").classList.toggle("flag", !$("useDocs").checked || $("autoWeb").checked);   // a dot when something differs from the default
