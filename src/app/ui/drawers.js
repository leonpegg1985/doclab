// Side panels (documents, settings): <dl-sidebar> elements, columns on wide screens and drawers on narrow ones.
import { $ } from "../core/dom.js";

const panes = { docs: $("docsPane"), models: $("modelPane") };
export function closeDrawers() { Object.values(panes).forEach(p => p.close()); }
export function openDrawer(k) {
  closeDrawers();
  panes[k].show();
}
