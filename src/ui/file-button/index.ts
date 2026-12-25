import { DlFormElement } from "../form-element";
import type { FormValue } from "../form-element";
import "../button";
import html from "./file-button.html?raw";
import css from "./file-button.css?raw";

/**
 * <dl-file-button name="docs" accept=".md,.txt" multiple show-names variant="primary">Import files…</dl-file-button>
 * A button that opens the file picker. Attributes: accept, multiple, directory (choose a folder), show-names (the chosen names appear beside the button),
 * variant (as for dl-button), name, label, disabled, required, invalid. Slots: default (the label) and "start" (an icon). Parts: button, names.
 * Events: change. Properties: files (a FileList), value (like a native file input), clear().
 * It submits the chosen files with its form under its name.
 */
export class DlFileButton extends DlFormElement {
  static override tag = "dl-file-button";
  static override html = html;
  static override css = css;
  static override observed = [...DlFormElement.observed, "accept", "multiple", "directory", "show-names", "variant"] as const;

  get files(): FileList | null { return this.rendered ? this.#file.files : null; }
  override get value(): string { return this.rendered ? this.#file.value : ""; }
  override set value(value: string) {
    if (String(value) !== "") throw new DOMException("A file input's value can only be set to the empty string.", "InvalidStateError");
    this.clear();
  }
  /** Forgets the chosen files. */
  clear(): void {
    this.#file.value = "";
    this.update();
  }

  override control(): HTMLInputElement | null { return this.rendered ? this.#file : null; }
  get #file(): HTMLInputElement { return this.$<HTMLInputElement>("input"); }

  override ready(): void {
    const file = this.#file;
    this.bindControl(file);
    file.addEventListener("change", () => this.update());
    this.$("dl-button").addEventListener("click", () => { if (!this.disabled) file.click(); });
  }

  override paint(): void {
    const file = this.#file, button = this.$("dl-button");
    file.accept = this.str("accept");
    file.multiple = this.bool("multiple");
    file.webkitdirectory = this.bool("directory");
    button.toggleAttribute("disabled", this.disabled);
    const variant = this.getAttribute("variant");
    if (variant === null) button.removeAttribute("variant"); else button.setAttribute("variant", variant);
    const names = this.$(".names"), chosen = [...(file.files ?? [])];
    names.hidden = !this.bool("show-names") || !chosen.length;
    names.textContent = chosen.length === 1 ? chosen[0]!.name : `${chosen.length} files`;
  }

  override formValue(): FormValue {
    const files = this.files;
    if (!this.name || !files?.length) return null;
    const data = new FormData();
    for (const f of files) data.append(this.name, f);
    return data;
  }
  override resetValue(): void { this.#file.value = ""; }
}

DlFileButton.define();
