// The "Save as doc" button under answers.
import { docLink, escTitle, slugify, today } from "../core/util.js";
import { refresh } from "../docs/library.js";
import { saveDoc } from "../docs/save.js";

export function addSaveButton(el, q, raw, srcs, m) {
  const b = document.createElement("button");
  b.textContent = "💾 Save as doc";
  b.style.marginTop = "6px";
  b.onclick = async () => {
    const answer = raw.replace(/<think>[\s\S]*?(<\/think>|$)/, "").trim();
    const sources = srcs.map((c, i) =>
      c.url ? `${i + 1}. [${c.doc}](${c.url})` : `${i + 1}. [${c.doc}](${docLink(c.doc)})`).join("\n");
    const text =
      `# ${escTitle(q)}\n\n> Research note generated ${today()} by ${m.label}. Generated text may contain errors.\n\n` +
      `${answer}\n\n## Sources\n\n${sources || "_None_"}\n`;
    await saveDoc({ name: `research/${slugify(q)}`, title: q, text, source: "research" });
    await refresh();
    b.textContent = "✓ Saved to library";
    b.disabled = true;
  };
  el.append(b);
}
