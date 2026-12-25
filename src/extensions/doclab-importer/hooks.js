// A small async hook bus. Handlers run in priority order (higher first, then registration order).
//   filter(name, value, ctx)  each handler receives the current value and returns a new one (undefined = unchanged)
//   emit(name, payload, ctx)  handlers are notified in turn; return values are ignored
// A handler that throws is reported with ctx.warn() and skipped, so one faulty extension can't stop an import.
export function createHooks() {
  const table = new Map();
  let seq = 0;
  const list = name => table.get(name) || [];
  const live = (name, ctx) => list(name).filter(h => { try { return !h.when || h.when(ctx); } catch { return false; } });
  const hctx = (h, ctx) => ({ ...ctx, owner: h.owner, options: ctx.optionsOf ? ctx.optionsOf(h.owner) : ctx.options });
  const fail = (name, h, ctx, e) => { if (e?.name === "AbortError") throw e; (ctx.warn || console.warn)(`${h.owner || h.id || "A handler"} failed in ${name}: ${e?.message || e}`); };
  return {
    on(name, fn, { id = "", owner = "", priority = 0, when } = {}) {
      if (typeof fn !== "function") throw new Error(`The handler for "${name}" must be a function.`);
      const h = { fn, id, owner, priority, when, seq: seq++ };
      table.set(name, [...list(name), h].sort((a, b) => b.priority - a.priority || a.seq - b.seq));
      return () => table.set(name, list(name).filter(x => x !== h));
    },
    async filter(name, value, ctx = {}, { stopWhen } = {}) {
      for (const h of live(name, ctx)) {
        try { const r = await h.fn(value, hctx(h, ctx)); if (r !== undefined) value = r; }
        catch (e) { fail(name, h, ctx, e); continue; }
        if (stopWhen?.(value)) break;
      }
      return value;
    },
    async emit(name, payload, ctx = {}) {
      for (const h of live(name, ctx)) { try { await h.fn(payload, hctx(h, ctx)); } catch (e) { fail(name, h, ctx, e); } }
    },
    count: name => list(name).length,
    names: () => [...table.keys()],
  };
}
