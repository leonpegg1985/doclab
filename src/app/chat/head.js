// Chat title and model label in the top bar.
import { chat } from "./session.js";
import { $ } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { chatPutMany } from "../db/chats.js";
import { state } from "../state.js";

state.cachedSet = new Set();
/** Fills the model list in the top bar: every model, marked "● loaded" or "· offline" (cached), and disabled while a model loads or an answer is written. */
export function renderModelSelect() {
  const sel = $("modelSel");
  sel.innerHTML = "";
  state.models.forEach((m, i) => {
    const o = document.createElement("option");
    o.value = i;
    o.textContent = m.label + (state.loadedId === m.id ? "  ● loaded" : state.cachedSet.has(m.id) ? "  · offline" : "");
    sel.append(o);
  });
  sel.value = state.active;
  sel.disabled = state.loading || state.generating;
  try { updateChatHead(); } catch {}   // the chat is created further down at start-up; the head is drawn again once it exists
}
/** Shows the chat's title and the selected model (with "loading…" or "loaded") in the top bar. */
export function updateChatHead() {
  const m = state.models[state.active];
  $("chatTitle").textContent = chat.title || "New chat";
  $("chatModel").textContent = m ? m.label + (state.loading ? " · loading…" : state.loadedId === m.id ? " · loaded" : "") : "";
  $("chatLabel").title = "Rename this chat or change the model";
}
/** Turns the title in the top bar into a text box so the chat can be renamed (Enter or leaving it saves, Escape cancels; see `closeChatEdit`). */
export function openChatEdit() {
  $("chatTitleIn").value = chat.title || "";
  $("chatLabel").hidden = true;
  $("chatEdit").hidden = false;
  $("chatTitleIn").focus();
  $("chatTitleIn").select();
}
/**
 * Leaves title editing. A changed, non-empty title is stored; a title typed by hand is never replaced by the automatic one.
 * @param {boolean} save `true` to keep what was typed, `false` to drop it.
 */
export async function closeChatEdit(save) {
  if (!$("chatEdit") || $("chatEdit").hidden) return;
  const t = $("chatTitleIn").value.trim().slice(0, 120);
  $("chatEdit").hidden = true;
  $("chatLabel").hidden = false;
  if (save && t && t !== chat.title) {
    chat.title = t; chat.titleSet = true;          // a title you typed is never replaced by the automatic one
    if (chat.messages.length) { await chatPutMany([chat]); hooks.emit("chat:saved", { id: chat.id }); }
  }
  updateChatHead();
}
