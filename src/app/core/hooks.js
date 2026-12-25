// Tiny event + filter bus shared by the app core and extensions.
//   emit(name, payload)          observers, run in order, errors isolated
//   filter(name, value, info)    async waterfall: each handler may return a new value (return null to drop)
//   filterSync(name, value, info) same, for synchronous call sites (promises are ignored)
const handlers = new Map();

function list(name) { return [...(handlers.get(name) || [])]; }

export const hooks = {
  on(name, fn, owner = "core", priority = 10) {
    const h = { fn, owner, priority };
    const l = handlers.get(name) || [];
    l.push(h);
    l.sort((a, b) => a.priority - b.priority);
    handlers.set(name, l);
    return () => { const cur = handlers.get(name); const i = cur ? cur.indexOf(h) : -1; if (i >= 0) cur.splice(i, 1); };
  },
  off(owner) {
    for (const l of handlers.values()) for (let i = l.length - 1; i >= 0; i--) if (l[i].owner === owner) l.splice(i, 1);
  },
  has: name => !!handlers.get(name)?.length,

  async emit(name, payload) {
    for (const h of list(name)) {
      try { await h.fn(payload); }
      catch (e) { console.error(`[ext:${h.owner}] "${name}" handler failed:`, e); }
    }
  },
  async filter(name, value, info = {}) {
    for (const h of list(name)) {
      if (value === null) break;
      try { const r = await h.fn(value, info); if (r !== undefined) value = r; }
      catch (e) { console.error(`[ext:${h.owner}] "${name}" filter failed:`, e); }
    }
    return value;
  },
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
