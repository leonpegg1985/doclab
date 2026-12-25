export interface SplitMessage {
  /** The text inside <think>…</think> (not trimmed). */
  reasoning: string;
  /** Everything else. */
  answer: string;
  /** True while a <think> block has been opened and not yet closed (the model is still reasoning). */
  thinking: boolean;
}

/** Separates a model's reasoning (<think>…</think>) from its answer. Works on partial text while the answer streams in. */
export function splitReasoning(raw: string): SplitMessage {
  const match = /<think>([\s\S]*?)(<\/think>|$)/.exec(raw);
  if (!match) return { reasoning: "", answer: raw, thinking: false };
  return {
    reasoning: match[1] ?? "",
    answer: raw.replace(/<think>[\s\S]*?(<\/think>|$)/, ""),
    thinking: raw.includes("<think>") && !raw.includes("</think>"),
  };
}
