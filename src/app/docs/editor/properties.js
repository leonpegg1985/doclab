// Page property editor: a <dl-properties> from @doclab/lib-ui, filled from ed.meta and writing every edit back to it.
import { $ } from "../../core/dom.js";
import { ed, markDirty } from "./state.js";
import { warn } from "../../ui/dialogs.js";

/** Marks the properties as edited (so they are written again when saving) and updates the unsaved state. */
export const touchProps = () => { ed.propsTouched = true; markDirty(); };

const list = $("edPropList");
list.suggestions = ["title", "tags", "aliases", "description", "created", "updated", "date", "status", "author"];
const showCount = () => { $("edProps").heading = `Properties (${Object.keys(ed.meta).length})`; };
// every edit (typing, a new type, adding, removing or renaming a property) arrives with the whole set of properties
list.addEventListener("dl-change", e => { ed.meta = e.detail.value; showCount(); touchProps(); });
list.addEventListener("dl-reject", e => warn("Property exists", `There is already a property named “${e.detail.name}”.`));

/** Shows ed.meta in the form (after a page is opened, or the raw text was parsed again). */
export function renderPropForm() {
  list.value = ed.meta;
  showCount();
}
