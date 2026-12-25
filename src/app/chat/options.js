// The docs / web fallback options menu next to Send.
import { $ } from "../core/dom.js";

export const setOptsOpen = on => { $("opts").hidden = !on; $("optsBtn").setAttribute("aria-expanded", String(on)); };
export const syncOptsFlag = () => $("optsBtn").classList.toggle("flag", !$("useDocs").checked || $("autoWeb").checked);   // a dot when something differs from the default
