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

export const dbg = {
  entries, subs, addLog,
  get errCount() { return errCount; },
  clear() { entries.length = 0; errCount = 0; subs.forEach(f => f(null)); },
};
