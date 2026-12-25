import { DlCheckbox } from "../checkbox";
import html from "./switch.html?raw";
import css from "./switch.css?raw";

/**
 * <dl-switch name="think" checked>Show reasoning</dl-switch>
 * An on/off switch. It works exactly like <dl-checkbox> (checked, value, name, disabled, change event, form submission) and announces itself as a switch.
 * Parts: box, input, track, thumb, label.
 */
export class DlSwitch extends DlCheckbox {
  static override tag = "dl-switch";
  static override html = html;
  static override css = css;
}

DlSwitch.define();
