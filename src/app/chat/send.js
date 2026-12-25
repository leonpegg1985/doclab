// Sends a question: retrieval, web fallback, generation.
import { slimSource, titleFrom } from "./chats.js";
import { SYS, addAction, addMsg, renderOut, setBusy } from "./render.js";
import { addSaveButton } from "./save.js";
import { chat, persistChat } from "./session.js";
import { $ } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { kgNoteFor } from "../docs/graph-build.js";
import { indexTask } from "../docs/library.js";
import { retrieve } from "../docs/search.js";
import { prefs, syncThinkUI } from "../llm/device.js";
import { loadModel, renderModels } from "../llm/switcher.js";
import { call } from "../llm/worker-client.js";
import { addProjectButton } from "../project/create.js";
import { MIN_SCORE, webContext } from "../search/web.js";
import { state } from "../state.js";
import { friendlyError, showBanner } from "../ui/banner.js";
import { setView } from "../ui/views.js";

/**
 * Sends the question in the message box and writes the answer. In order:
 * 1. loads the model (if that fails, the text stays in the box);
 * 2. finds sources: the library (when "Use my docs" is on) and, when the docs don't cover it, a web search ("Web fallback");
 * 3. lets extensions change the sources (`retrieve:results`), the system prompt (`chat:systemPrompt`) and the whole request (`chat:beforeSend`, which can also cancel it);
 * 4. streams the answer into a message, redrawing at most every 80 ms and following it only while you are at the bottom;
 * 5. adds the speed note and buttons, lets extensions change the output (`chat:output`), announces `chat:response`, and stores the exchange in the chat.
 * Does nothing while an answer is being written or a model loads, or when the box is empty. A failed answer is removed and reported in a banner; a model that spends its
 * whole thinking budget gets a banner offering to double it.
 * @returns {Promise<void>}
 * @example
 * $("msgBox").value = "How do closures work?";
 * await send();
 */
export async function send() {
  if (state.generating || state.loading) return;
  const q = $("msgBox").value.trim();
  if (!q) return;
  if (state.view !== "chat") setView("chat", true);
  const m = state.models[state.active];
  try { await loadModel(); } catch { return; }
  $("msgBox").clear();
  renderModels();

  const tUser = Date.now();
  const userEl = addMsg("user");
  userEl.value = q;
  let srcs = $("useDocs").checked ? retrieve(q) : [];
  if ($("autoWeb").checked && (!srcs.length || srcs[0].score < MIN_SCORE)) {
    const prev = $("status").textContent;
    $("status").textContent = "Docs don't cover this. Searching the web…";
    try {
      srcs = [...srcs.slice(0, 2), ...(await webContext(q))];
    } catch (e) {
      showBanner({ level: "warn", title: "Web search unavailable",
        message: friendlyError(e.message) + " Answering from your docs only.", timeout: 7000 });
    }
    $("status").textContent = prev;
  }
  srcs = await hooks.filter("retrieve:results", srcs, { question: q });
  const ctx = srcs.map((c, i) =>
    `[${i + 1}] (${c.url ? "Web: " + c.doc + " — " + c.url : c.doc + " › " + c.heading})\n${c.text}`).join("\n\n");
  const sys = await hooks.filter("chat:systemPrompt", SYS, { question: q, model: m });
  const kgNote = ctx ? kgNoteFor(srcs) : "";
  const messages = [
    { role: "system", content: sys },
    ...state.history.slice(-6),
    { role: "user", content: ctx ? `Documentation:\n${ctx}${kgNote ? "\n\nRelated pages (knowledge graph):\n" + kgNote : ""}\n\nQuestion: ${q}` : q },
  ];
  if (indexTask && !state.index.length && $("useDocs").checked)
    showBanner({ level: "info", title: "Still indexing", message: "Your documents are being indexed in the background, so this answer may not use them yet.", timeout: 6000 });
  const plan = await hooks.filter("chat:beforeSend",
    { question: q, srcs, messages, maxTokens: m.thinking ? prefs.budget : 768, model: m, cancel: null }, {});
  if (plan.cancel) {
    userEl.remove();
    $("msgBox").value = q;
    showBanner({ level: "info", title: "Message not sent", message: String(plan.cancel), timeout: 6000 });
    return;
  }
  srcs = plan.srcs;
  hooks.emit("chat:send", { question: q, model: m });

  const el = addMsg("bot");
  let raw = "", queued = false, failed = false, finished = false, statsText = "";
  const log = $("log");
  let lastPaint = 0, t0 = 0, tFirst = 0, nTok = 0;
  const paint = () => {
    if (queued || finished) return;
    queued = true;
    setTimeout(() => requestAnimationFrame(() => {
      queued = false;
      if (finished) return;
      lastPaint = performance.now();
      const stick = log.scrollHeight - log.scrollTop - log.clientHeight < 80;
      renderOut(el, raw, srcs);
      if (stick) log.scrollTop = log.scrollHeight;
      const s = (performance.now() - tFirst) / 1000;
      if (nTok > 1 && s > 0) $("status").textContent = `Generating… ${((nTok - 1) / s).toFixed(1)} tok/s`;
    }), Math.max(0, 80 - (performance.now() - lastPaint)));
  };

  const prevStatus = $("status").textContent;
  el.streaming = true;
  setBusy(true);
  t0 = performance.now();
  let res = null;
  try {
    res = await call({ type: "generate", messages: plan.messages, maxTokens: plan.maxTokens }, d => {
      if (!tFirst) tFirst = performance.now();
      raw += d.text;
      nTok = d.n || nTok;
      paint();
    });
  } catch (e) {
    failed = true;
    el.remove();
    hooks.emit("chat:error", { question: q, error: e });
    showBanner({ level: "error", title: "Generation failed", message: friendlyError(e.message) });
  } finally {
    finished = true;
    el.streaming = false;
    $("status").textContent = prevStatus;
    setBusy(false);
    if (!failed && state.view !== "chat") $("tabChat").classList.add("unread");
    if (!failed) {
      raw = await hooks.filter("chat:output", raw, { question: q, sources: srcs });
      renderOut(el, raw, srcs);
      if (res?.n > 0) {
        const st = document.createElement("span");
        st.className = "src";
        st.textContent = `${res.n} tokens · ${(res.n / (res.ms / 1000)).toFixed(1)} tok/s · first token ${((tFirst || t0) - t0) / 1000 > 0 ? (((tFirst || t0) - t0) / 1000).toFixed(1) : "0.0"} s`;
        addAction(el, st);
        statsText = st.textContent;
        console.info("[gen] " + st.textContent);
      }
      if (raw) {
        addSaveButton(el, q, raw, srcs, m);
        const answer = raw.replace(/<think>[\s\S]*?(<\/think>|$)/, "").trim();
        addProjectButton(el, answer, chat.messages.length + 1);
        state.ext.decorateMessage(el, { question: q, answer, sources: srcs });
        hooks.emit("chat:response", { question: q, answer, sources: srcs, model: m });
      }
    }
  }

  if (!failed && m.thinking && raw.includes("<think>") && !raw.includes("</think>")) {
    showBanner({
      level: "warn",
      title: "Ran out of thinking budget",
      message: `The model used all ${prefs.budget} tokens reasoning and gave no answer. Raise the budget or switch to Instruct.`,
      action: {
        label: "Double budget",
        run: () => { prefs.budget = Math.min(4096, prefs.budget * 2); localStorage.budget = prefs.budget; syncThinkUI(); },
      },
    });
  }
  if (!failed && raw) {
    const answerText = raw.replace(/<think>[\s\S]*?(<\/think>|$)/, "").trim();
    state.history.push({ role: "user", content: q }, { role: "assistant", content: answerText });
    chat.messages.push(
      { role: "user", content: q, t: tUser },
      { role: "assistant", content: answerText, raw, sources: srcs.map(slimSource), stats: statsText, model: m.label, t: Date.now() }
    );
    if (chat.messages.length === 2 && !chat.titleSet) chat.title = titleFrom(q);
    chat.model = m.label;
    persistChat();
  }
}
