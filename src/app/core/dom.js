// Tiny DOM helpers.

export const $ = id => document.getElementById(id);
export const mkEl = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
