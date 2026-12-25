// The current chat: create, switch, save.
import { updateChatHead } from "./head.js";
import { closeChats, renderChatList } from "./history-panel.js";
import { addAction, addMsg, renderOut } from "./render.js";
import { addSaveButton } from "./save.js";
import { $, mkEl } from "../core/dom.js";
import { hooks } from "../core/hooks.js";
import { chatGet, chatPutMany } from "../db/chats.js";
import { uid } from "../docs/layout.js";
import { addProjectButton } from "../project/create.js";
import { refreshProjectButtons } from "../project/session.js";
import { state } from "../state.js";
import { warn } from "../ui/dialogs.js";
import { setView } from "../ui/views.js";

const mkChat = () => ({ id: uid(), title: "New chat", created: Date.now(), updated: Date.now(), model: null, messages: [] });
/**
 * The chat on screen: `{ id, title, created, updated, model, messages: [{ role, content, raw?, sources?, stats?, model?, t }] }`, plus `projectId` when a coding project is linked
 * and `titleSet` once the title was typed by hand. Other modules read it through this live binding; it is replaced when a chat is opened or started.
 */
export let chat = mkChat();
const rebuildHistory = () => { state.history = chat.messages.map(m => ({ role: m.role, content: m.content })); };
/** Stamps the current chat as updated, stores it, announces `chat:saved`, and refreshes the chat list when that is open. */
export async function persistChat() {
  chat.updated = Date.now();
  await chatPutMany([chat]);
  hooks.emit("chat:saved", { id: chat.id });
  if ($("chatPanel").open) renderChatList();
}
function renderChat() {
  const log = $("log");
  log.innerHTML = "";
  let q = "";
  for (const [idx, m] of chat.messages.entries()) {
    if (m.role === "user") { q = m.content; addMsg("user").value = m.content; continue; }
    const el = addMsg("bot"), raw = m.raw ?? m.content, srcs = m.sources || [];
    renderOut(el, raw, srcs);
    if (m.stats) { addAction(el, mkEl("span", "src", m.stats)); }
    addSaveButton(el, q, raw, srcs, { label: m.model || "the model" });
    addProjectButton(el, m.content, idx);
    state.ext.decorateMessage(el, { question: q, answer: m.content, sources: srcs });
  }
  state.logStick = true;
  log.scrollTop = log.scrollHeight;
  refreshProjectButtons();
}
/** Starts a new, empty chat (without asking: callers check that nothing is being answered), clears the log and announces `chat:new`. */
export function startFreshChat() {
  chat = mkChat();
  localStorage.chatId = chat.id;
  state.history = [];
  $("log").innerHTML = "";
  refreshProjectButtons();
  hooks.emit("chat:new", { id: chat.id });
}
/** Tells the user to wait for the current answer (or stop it) before switching chats. */
export const busyWarn = () => warn("Busy", "Wait for the current answer to finish, or stop it, before switching chats.");
/** "New chat": starts one unless the current chat is already empty, shows the chat view and puts the cursor in the message box. Refused while an answer is being written or a model loads. */
export function newChat() {
  if (state.generating || state.loading) return busyWarn();
  if (chat.messages.length) { startFreshChat(); if ($("chatPanel").open) renderChatList(); }
  setView("chat", true);
  $("msgBox").focus();
}
/**
 * Opens a saved chat: loads it, rebuilds the model's context from its messages, draws every message again (with sources, speed note and buttons), announces `chat:switched`,
 * closes the chat list and shows the chat view. Refused while an answer is being written.
 * @param {string} id
 */
export async function openChat(id) {
  if (state.generating || state.loading) return busyWarn();
  if (id !== chat.id) {
    const c = await chatGet(id);
    if (!c) return;
    chat = c;
    localStorage.chatId = id;
    rebuildHistory();
    renderChat();
    hooks.emit("chat:switched", { id });
  }
  closeChats();
  setView("chat", true);
}
/** At start-up: reopens the chat that was open last time, or makes a new one, and draws the top bar. */
export async function initChats() {
  const id = localStorage.chatId, c = id ? await chatGet(id) : null;
  if (c) { chat = c; rebuildHistory(); renderChat(); } else { chat = mkChat(); localStorage.chatId = chat.id; }
  updateChatHead();
}
