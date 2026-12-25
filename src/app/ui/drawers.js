// Side panels (documents, settings).
import { $ } from "../core/dom.js";

const panes = { docs: $("docsPane"), models: $("modelPane") };
export function closeDrawers() {
  Object.values(panes).forEach(p => p.classList.remove("open"));
  $("scrim").hidden = true;
}
export function openDrawer(k) {
  closeDrawers();
  panes[k].classList.add("open");
  $("scrim").hidden = false;
}
