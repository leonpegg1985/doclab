// Helpers that keep the page responsive during start-up (yield to the browser, time slices, idle callbacks).

export const splash = window.__splash || { set() {}, warn() {}, fail() {}, hide() {} };
const mc = new MessageChannel(), waiters = [];
mc.port1.onmessage = () => waiters.shift()?.();
export const yieldToMain = () => (globalThis.scheduler?.yield ? scheduler.yield() : new Promise(r => { waiters.push(r); mc.port2.postMessage(0); }));
const RESOLVED = Promise.resolve();
// Cooperative time slicing: `await tick()` in long loops hands control back to the browser every ~10 ms.
export function makeSlicer(budget = 10) {
  let t = performance.now();
  return () => (performance.now() - t < budget ? RESOLVED : yieldToMain().then(() => { t = performance.now(); }));
}
export const nextPaint = () => new Promise(r => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 120); });
export const idle = fn => ("requestIdleCallback" in window ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 60));
