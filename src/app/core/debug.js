// Captures console output and uncaught errors into a ring buffer.
// Imported first by app.js so boot-time messages are recorded too.
const MAX = 500;
const entries = [];
const subs = new Set();
let errCount = 0;

function fmt(a) {
  if (typeof a === "string") return a;
  if (a instanceof Error) return a.stack || `${a.name}: ${a.message}`;
  try {
    const seen = new WeakSet();
    const s = JSON.stringify(a, (k, v) => {
      if (typeof v === "bigint") return v + "n";
      if (typeof v === "function") return "[function]";
      if (typeof v === "object" && v) { if (seen.has(v)) return "[Circular]"; seen.add(v); }
      return v;
    }, 2);
    return s === undefined ? String(a) : s;
  } catch { return String(a); }
}
const clip = s => (s.length > 4000 ? s.slice(0, 4000) + "… (truncated)" : s);

/**
 * Adds one line to the debug log (what the debug console shows) and tells the subscribers. Console calls and uncaught errors arrive here by themselves;
 * the model worker's messages are added with `src` `"worker"`. Each text is cut at 4000 characters, and only the last 500 entries are kept.
 * @param {"log" | "info" | "warn" | "error" | "debug"} level
 * @param {string} src Where it came from: `"app"` or `"worker"`.
 * @param {unknown[]} args What was logged. Errors keep their stack; objects are written as JSON (circular references as `[Circular]`).
 * @example
 * addLog("warn", "worker", ["WebGPU adapter lost"]);
 */
export function addLog(level, src, args) {
  const e = { t: Date.now(), level, src, text: clip(args.map(fmt).join(" ")) };
  entries.push(e);
  if (entries.length > MAX) entries.shift();
  if (level === "error") errCount++;
  subs.forEach(f => f(e));
}

for (const lvl of ["log", "info", "warn", "error", "debug"]) {
  const orig = console[lvl].bind(console);
  console[lvl] = (...a) => { orig(...a); addLog(lvl, "app", a); };
}
addEventListener("error", e => addLog("error", "app", [`Uncaught: ${e.message} (${(e.filename || "").split("/").pop()}:${e.lineno})`]));
addEventListener("unhandledrejection", e => addLog("error", "app", ["Unhandled rejection:", e.reason]));

/**
 * The debug log. Importing this module (first, in `main.js`) starts capturing `console.*` calls, `error` and `unhandledrejection`.
 * - `entries`: the kept entries, `{ t, level, src, text }`, oldest first.
 * - `subs`: a Set of functions called with each new entry, and with `null` after `clear()`.
 * - `errCount`: errors since the start or the last `clear()` (the number on the debug button).
 * @example
 * dbg.subs.add(entry => { if (entry === null) log.clear(); else log.add(entry); });
 */
export const dbg = {
  entries, subs, addLog,
  get errCount() { return errCount; },
  clear() { entries.length = 0; errCount = 0; subs.forEach(f => f(null)); },
};
