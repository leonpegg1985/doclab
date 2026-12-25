// Tiny event + filter bus shared by the app core and extensions.
//   emit(name, payload)          observers, run in order, errors isolated
//   filter(name, value, info)    async waterfall: each handler may return a new value (return null to drop)
//   filterSync(name, value, info) same, for synchronous call sites (promises are ignored)
const handlers = new Map();

function list(name) { return [...(handlers.get(name) || [])]; }

/**
 * The hook bus: how the app core and extensions talk without knowing each other. A core module announces what happens (`emit`) or lets handlers change a value on its way
 * through (`filter`); an extension registers handlers with `on`. A handler that throws is logged and skipped, so one broken extension cannot stop the others.
 *
 * Names in use include `chat:send`, `chat:response`, `chat:error`, `chat:saved`, `chat:new`, `chat:switched`, `docs:changed`, `project:updated` (events) and
 * `retrieve:results`, `chat:systemPrompt`, `chat:beforeSend`, `chat:output` (filters).
 * @example
 * const off = hooks.on("chat:output", text => text.replaceAll("teh", "the"), "my-extension");
 * const answer = await hooks.filter("chat:output", "teh answer", { question: "q" });   // "the answer"
 * off();                                       // stop handling
 * hooks.off("my-extension");                   // or remove everything the extension registered
 */
export const hooks = {
  /**
   * Registers a handler.
   * @param {string} name The hook name.
   * @param {(value: any, info?: any) => any} fn For `emit` hooks it gets the payload; for filters it gets `(value, info)` and returns the new value (or nothing to keep it).
   * @param {string} [owner] Who registered it, used by `off(owner)` and in error messages. Default `"core"`.
   * @param {number} [priority] Lower runs first. Default 10.
   * @returns {() => void} A function that removes this handler.
   */
  on(name, fn, owner = "core", priority = 10) {
    const h = { fn, owner, priority };
    const l = handlers.get(name) || [];
    l.push(h);
    l.sort((a, b) => a.priority - b.priority);
    handlers.set(name, l);
    return () => { const cur = handlers.get(name); const i = cur ? cur.indexOf(h) : -1; if (i >= 0) cur.splice(i, 1); };
  },
  /**
   * Removes every handler a given owner registered (what an extension does when it is turned off).
   * @param {string} owner
   */
  off(owner) {
    for (const l of handlers.values()) for (let i = l.length - 1; i >= 0; i--) if (l[i].owner === owner) l.splice(i, 1);
  },
  /**
   * Does anything listen to this hook? Lets a caller skip building a payload nobody will read.
   * @param {string} name
   * @returns {boolean}
   */
  has: name => !!handlers.get(name)?.length,

  /**
   * Tells every handler that something happened, one after the other (each is awaited). Return values are ignored.
   * @param {string} name
   * @param {any} [payload]
   * @returns {Promise<void>}
   */
  async emit(name, payload) {
    for (const h of list(name)) {
      try { await h.fn(payload); }
      catch (e) { console.error(`[ext:${h.owner}] "${name}" handler failed:`, e); }
    }
  },
  /**
   * Passes a value through the handlers in order; each may return a replacement. A handler that returns `null` drops the value: the rest are skipped and `null` is returned.
   * @param {string} name
   * @param {any} value The value to start with.
   * @param {object} [info] Extra context given to every handler (for example `{ question }`).
   * @returns {Promise<any>} The value after all handlers.
   */
  async filter(name, value, info = {}) {
    for (const h of list(name)) {
      if (value === null) break;
      try { const r = await h.fn(value, info); if (r !== undefined) value = r; }
      catch (e) { console.error(`[ext:${h.owner}] "${name}" filter failed:`, e); }
    }
    return value;
  },
  /**
   * Like `filter`, for places that cannot wait. A handler that returns a promise is ignored (with a console warning).
   * @param {string} name
   * @param {any} value
   * @param {object} [info]
   * @returns {any}
   */
  filterSync(name, value, info = {}) {
    for (const h of list(name)) {
      if (value === null) break;
      try {
        const r = h.fn(value, info);
        if (r && typeof r.then === "function") { console.warn(`[ext:${h.owner}] "${name}" must be synchronous; async result ignored.`); continue; }
        if (r !== undefined) value = r;
      } catch (e) { console.error(`[ext:${h.owner}] "${name}" filter failed:`, e); }
    }
    return value;
  },
};
