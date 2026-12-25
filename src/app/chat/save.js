// The "Save as doc" button under answers.
import { addAction } from "./render.js";
import { docLink, escTitle, slugify, today } from "../core/util.js";
import { refresh } from "../docs/library.js";
import { saveDoc } from "../docs/save.js";

/**
 * Adds a "Save as doc" button under an answer. It stores a research note in the library (`research/<slug of the question>`) with the question as its title,
 * the answer without its reasoning, a note naming the model, and the sources as links. After saving, the button reads "Saved to library" and is disabled.
 * @param {HTMLElement} el The message to put the button under.
 * @param {string} q The question.
 * @param {string} raw The model's full output.
 * @param {Array<{ doc: string, url?: string }>} srcs The sources used.
 * @param {{ label: string }} m The model (its label goes in the note).
 */
export function addSaveButton(el, q, raw, srcs, m) {
  const b = document.createElement("dl-button");
  b.textContent = "💾 Save as doc";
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
  addAction(el, b);
}
