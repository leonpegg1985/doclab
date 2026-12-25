// The DocLab UI library. Importing this file registers every element (dl-button, dl-dialog, …) and exports the classes.
// Each component lives in its own folder (index.ts, <name>.html, <name>.css) and extends DlElement from ./element.
import { DlElement, globalStyles } from "./element";
import { DlFormElement } from "./form-element";
import { DlBanner } from "./banner";
import { DlButton } from "./button";
import { DlCard } from "./card";
import { DlCheckbox } from "./checkbox";
import { DlCodeBlock } from "./code-block";
import { DlComposer } from "./composer";
import { DlDialog } from "./dialog";
import { DlEmptyState } from "./empty-state";
import { DlField } from "./field";
import { DlFileButton } from "./file-button";
import { DlGraph } from "./graph";
import { DlIcon } from "./icon";
import { DlIconButton } from "./icon-button";
import { DlInput } from "./input";
import { DlListbox } from "./listbox";
import { DlLogView } from "./log-view";
import { DlMarkdown } from "./markdown";
import { DlMenu } from "./menu";
import { DlMenuItem } from "./menu-item";
import { DlMessage } from "./message";
import { DlPanel } from "./panel";
import { DlProgress } from "./progress";
import { DlProperties } from "./properties";
import { DlSection } from "./section";
import { DlSegment } from "./segment";
import { DlSegmented } from "./segmented";
import { DlSelect } from "./select";
import { DlSidebar } from "./sidebar";
import { DlSlider } from "./slider";
import { DlSpinner } from "./spinner";
import { DlSplash } from "./splash";
import { DlSwitch } from "./switch";
import { DlTab } from "./tab";
import { DlTabs } from "./tabs";
import { DlTag } from "./tag";
import { DlTextarea } from "./textarea";
import { DlToast } from "./toast";
import { DlToastRegion } from "./toast-region";
import { DlTooltip } from "./tooltip";
import { DlTree } from "./tree";
import { DlTreeItem } from "./tree-item";

export { DlElement, DlFormElement, globalStyles, DlBanner, DlButton, DlCard, DlCheckbox, DlCodeBlock, DlComposer, DlDialog, DlEmptyState, DlField, DlFileButton, DlGraph, DlIcon, DlIconButton, DlInput, DlListbox, DlLogView, DlMarkdown, DlMenu, DlMenuItem, DlMessage, DlPanel, DlProgress, DlProperties, DlSection, DlSegment, DlSegmented, DlSelect, DlSidebar, DlSlider, DlSpinner, DlSplash, DlSwitch, DlTab, DlTabs, DlTag, DlTextarea, DlToast, DlToastRegion, DlTooltip, DlTree, DlTreeItem };
export type { BannerLevel } from "./banner";
export type { ButtonType, ButtonVariant } from "./button";
export type { ControlElement, FormValue } from "./form-element";
export type { InputType } from "./input";
export type { TagVariant } from "./tag";
export type { PanelSize } from "./panel";
export type { Placement } from "./tooltip";
export type { LogEntry } from "./log-view";
export type { SplashState } from "./splash";
export type { ToastLevel } from "./toast";
export type { ToastOptions, ToastPosition } from "./toast-region";
export type { EdgeStyle, GraphEdge, GraphNode, Point } from "./graph";
export { radialLayout } from "./graph";
export type { ListboxItem } from "./listbox";
export type { MarkdownEngine } from "./markdown";
export { renderMarkdown } from "./markdown";
export type { MessageAuthor, MessageSource } from "./message";
export { splitReasoning } from "./message/reasoning";
export type { PropertyMap } from "./properties";
export type { PropType } from "./properties/values";
export { convert as convertProperty, typeOf as propertyType } from "./properties/values";

/** Every component, with the tag it registers. */
export const components = [DlElement, DlFormElement, DlBanner, DlButton, DlCard, DlCheckbox, DlCodeBlock, DlComposer, DlDialog, DlEmptyState, DlField, DlFileButton, DlGraph, DlIcon, DlIconButton, DlInput, DlListbox, DlLogView, DlMarkdown, DlMenu, DlMenuItem, DlMessage, DlPanel, DlProgress, DlProperties, DlSection, DlSegment, DlSegmented, DlSelect, DlSidebar, DlSlider, DlSpinner, DlSplash, DlSwitch, DlTab, DlTabs, DlTag, DlTextarea, DlToast, DlToastRegion, DlTooltip, DlTree, DlTreeItem] as const;

/** Registers the elements. Importing this file already does it; this is only here for code that wants to be explicit. */
export function defineAll(): void {
  for (const component of components) component.define();
}
