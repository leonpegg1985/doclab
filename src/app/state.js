// Shared mutable state.

/** Shared mutable application state.
 * A variable lives here (and is used as state.name) when more than one module assigns to it,
 * because an imported binding cannot be reassigned from another module. */
export const state = {};

state.docs = [], state.current = null, state.byName = new Map();
state.index = [], state.stats = { df: {}, avg: 1, N: 0 };
