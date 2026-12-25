// The DocLab UI library. Importing this file registers every element (dl-button, dl-dialog, …) and exports the classes.
// Each component lives in its own folder (index.ts, <name>.html, <name>.css) and extends DlElement from ./element.
import { DlElement, globalStyles } from "./element";
import { DlBanner } from "./banner";
import { DlButton } from "./button";
import { DlDialog } from "./dialog";
import { DlMenu } from "./menu";
import { DlMenuItem } from "./menu-item";
import { DlTab } from "./tab";
import { DlTabs } from "./tabs";

export { DlElement, globalStyles, DlBanner, DlButton, DlDialog, DlMenu, DlMenuItem, DlTab, DlTabs };
export type { BannerLevel } from "./banner";
export type { ButtonType, ButtonVariant } from "./button";

/** Every component, with the tag it registers. */
export const components = [DlElement, DlBanner, DlButton, DlDialog, DlMenu, DlMenuItem, DlTab, DlTabs] as const;

/** Registers the elements. Importing this file already does it; this is only here for code that wants to be explicit. */
export function defineAll(): void {
  for (const component of components) component.define();
}
