import { $, mkEl } from "../../core/dom.js";
import { closeEditor, openEditor, saveEditor, setMode, setPreview, updatePreview, updateRawState } from "./editor.js";
import { renderPropForm, touchProps } from "./properties.js";
import { ed, markDirty } from "./state.js";
import { edTa, insertLink, prefixLines, touchedInput, wrapSel } from "./toolbar.js";
import { state } from "../../state.js";

$("edAddProp").onclick = () => {
  let k = "property", n = 1;
  while (Object.hasOwn(ed.meta, k)) k = `property${++n}`;
  ed.meta[k] = "";
  touchProps(); renderPropForm();
  const ins = [...$("edPropList").querySelectorAll(".pf input[list]")];
  ins.at(-1)?.focus(); ins.at(-1)?.select();
};
[
  ["B", "Bold (Ctrl+B)", () => wrapSel("**", "**", "bold")],
  ["I", "Italic (Ctrl+I)", () => wrapSel("*", "*", "italic")],
  ["S", "Strikethrough", () => wrapSel("~~", "~~", "text")],
  ["H1", "Heading 1", () => prefixLines("# ")],
  ["H2", "Heading 2", () => prefixLines("## ")],
  ["H3", "Heading 3", () => prefixLines("### ")],
  ["•", "Bulleted list", () => prefixLines("- ")],
  ["1.", "Numbered list", () => prefixLines("1. ")],
  ["☑", "Task list", () => prefixLines("- [ ] ")],
  ["❝", "Quote", () => prefixLines("> ")],
  ["`", "Inline code", () => wrapSel("`", "`", "code")],
  ["{ }", "Code block", () => wrapSel("\n```\n", "\n```\n", "code")],
  ["🔗", "Link", insertLink],
  ["―", "Horizontal rule", () => { const t = edTa(); t.setRangeText("\n\n---\n\n", t.selectionStart, t.selectionEnd, "end"); touchedInput(); }],
].forEach(([label, title, fn]) => {
  const b = mkEl("button", "", label); b.title = title; b.type = "button";
  b.onmousedown = e => e.preventDefault();      // keep the text selection
  b.onclick = fn;
  $("edTools").append(b);
});
$("readerEdit").onclick = () => state.current && openEditor(state.current);
$("edSave").onclick = saveEditor;
$("edDone").onclick = closeEditor;
$("edModeMd").onclick = () => setMode("md");
$("edModeRaw").onclick = () => setMode("raw");
$("edPreviewBtn").onclick = () => setPreview(!ed.preview);
$("edMd").oninput = () => { markDirty(); updatePreview(); };
$("edRaw").oninput = () => { markDirty(); updateRawState(); };
$("editor").addEventListener("keydown", e => {
  const mod = e.ctrlKey || e.metaKey, k = e.key.toLowerCase();
  if (mod && k === "s") { e.preventDefault(); saveEditor(); }
  else if (mod && k === "b" && e.target === $("edMd")) { e.preventDefault(); wrapSel("**", "**", "bold"); }
  else if (mod && k === "i" && e.target === $("edMd")) { e.preventDefault(); wrapSel("*", "*", "italic"); }
});
addEventListener("beforeunload", e => { if (ed.open && ed.dirty) { e.preventDefault(); e.returnValue = ""; } });
