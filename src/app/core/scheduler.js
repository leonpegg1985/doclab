// Helpers that keep the page responsive during start-up (yield to the browser, time slices, idle callbacks).

/**
 * The loading screen's controller: `set(text, percent)`, `warn(text)`, `fail(text)` and `hide()`. It is the `<dl-splash>` helper from `index.html` (`window.__splash`);
 * before that exists (or in tests) every method does nothing.
 */
export const splash = window.__splash || { set() {}, warn() {}, fail() {}, hide() {} };
const mc = new MessageChannel(), waiters = [];
mc.port1.onmessage = () => waiters.shift()?.();
/**
 * Gives the browser a turn to paint and handle input, then continues. Uses `scheduler.yield()` where it exists, otherwise a message-channel hop (faster than `setTimeout(0)`).
 * @returns {Promise<void>}
 * @example
 * for (const doc of docs) { index(doc); await yieldToMain(); }
 */
export const yieldToMain = () => (globalThis.scheduler?.yield ? scheduler.yield() : new Promise(r => { waiters.push(r); mc.port2.postMessage(0); }));
const RESOLVED = Promise.resolve();
// Cooperative time slicing: `await tick()` in long loops hands control back to the browser every ~10 ms.
/**
 * Makes a time-slicing function for long loops: awaiting it costs nothing until `budget` milliseconds have passed since the last yield, then it hands control to the browser.
 * @param {number} [budget] Milliseconds of work to allow between yields. Default 10.
 * @returns {() => Promise<void>}
 * @example
 * const tick = makeSlicer();
 * for (const chunk of chunks) { embed(chunk); await tick(); }
 */
export function makeSlicer(budget = 10) {
  let t = performance.now();
  return () => (performance.now() - t < budget ? RESOLVED : yieldToMain().then(() => { t = performance.now(); }));
}
/**
 * Resolves after the next frame has been drawn (or after 120 ms when the tab is hidden and no frames come).
 * @returns {Promise<void>}
 */
export const nextPaint = () => new Promise(r => { let done = false; const f = () => { if (!done) { done = true; r(); } }; requestAnimationFrame(f); setTimeout(f, 120); });
/**
 * Runs a function when the browser is idle (at the latest after 1.5 s); where `requestIdleCallback` is missing, after 60 ms.
 * @param {() => void} fn
 */
export const idle = fn => ("requestIdleCallback" in window ? requestIdleCallback(fn, { timeout: 1500 }) : setTimeout(fn, 60));
