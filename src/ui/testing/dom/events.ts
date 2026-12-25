// @ts-nocheck  (this is an emulator of browser classes: it is checked by running it, see ../dom.test.ts)
// Events: Event and its subclasses, EventTarget, and the dispatch algorithm (capture, target and bubble phases, shadow DOM retargeting, composedPath, default actions).
export class Event {
  static NONE = 0; static CAPTURING_PHASE = 1; static AT_TARGET = 2; static BUBBLING_PHASE = 3;
  NONE = 0; CAPTURING_PHASE = 1; AT_TARGET = 2; BUBBLING_PHASE = 3;
  type; bubbles; cancelable; composed; defaultPrevented = false; isTrusted = false; timeStamp = Date.now();
  eventPhase = 0; target = null; currentTarget = null;
  _stop = false; _stopNow = false; _path = []; _dispatching = false; _passive = false;
  constructor(type, init = {}) {
    this.type = String(type);
    this.bubbles = !!init.bubbles; this.cancelable = !!init.cancelable; this.composed = !!init.composed;
  }
  get srcElement() { return this.target; }
  get returnValue() { return !this.defaultPrevented; }
  get cancelBubble() { return this._stop; }
  preventDefault() { if (this.cancelable && !this._passive) this.defaultPrevented = true; }
  stopPropagation() { this._stop = true; }
  stopImmediatePropagation() { this._stop = true; this._stopNow = true; }
  composedPath() { return this._dispatching ? this._path.map(p => p.node) : []; }
}
export class CustomEvent extends Event {
  detail;
  constructor(type, init = {}) { super(type, init); this.detail = init.detail ?? null; }
}
export class UIEvent extends Event {
  detail; view;
  constructor(type, init = {}) { super(type, init); this.detail = init.detail ?? 0; this.view = init.view ?? null; }
}
export class FocusEvent extends UIEvent {
  relatedTarget;
  constructor(type, init = {}) { super(type, init); this.relatedTarget = init.relatedTarget ?? null; }
}
export class MouseEvent extends UIEvent {
  clientX; clientY; screenX; screenY; button; buttons; ctrlKey; shiftKey; altKey; metaKey; relatedTarget;
  constructor(type, init = {}) {
    super(type, init);
    this.clientX = init.clientX ?? 0; this.clientY = init.clientY ?? 0; this.screenX = init.screenX ?? 0; this.screenY = init.screenY ?? 0;
    this.button = init.button ?? 0; this.buttons = init.buttons ?? 0;
    this.ctrlKey = !!init.ctrlKey; this.shiftKey = !!init.shiftKey; this.altKey = !!init.altKey; this.metaKey = !!init.metaKey;
    this.relatedTarget = init.relatedTarget ?? null;
  }
  get x() { return this.clientX; }
  get y() { return this.clientY; }
}
export class PointerEvent extends MouseEvent {
  pointerId; pointerType; isPrimary; width; height; pressure;
  constructor(type, init = {}) {
    super(type, init);
    this.pointerId = init.pointerId ?? 1; this.pointerType = init.pointerType ?? "mouse"; this.isPrimary = init.isPrimary ?? true;
    this.width = init.width ?? 1; this.height = init.height ?? 1; this.pressure = init.pressure ?? 0;
  }
}
export class WheelEvent extends MouseEvent {
  deltaX; deltaY; deltaZ; deltaMode;
  constructor(type, init = {}) { super(type, init); this.deltaX = init.deltaX ?? 0; this.deltaY = init.deltaY ?? 0; this.deltaZ = init.deltaZ ?? 0; this.deltaMode = init.deltaMode ?? 0; }
}
export class KeyboardEvent extends UIEvent {
  key; code; ctrlKey; shiftKey; altKey; metaKey; repeat; isComposing; location;
  constructor(type, init = {}) {
    super(type, init);
    this.key = init.key ?? ""; this.code = init.code ?? ""; this.repeat = !!init.repeat; this.isComposing = !!init.isComposing; this.location = init.location ?? 0;
    this.ctrlKey = !!init.ctrlKey; this.shiftKey = !!init.shiftKey; this.altKey = !!init.altKey; this.metaKey = !!init.metaKey;
  }
  getModifierState(name) { return !!({ Control: this.ctrlKey, Shift: this.shiftKey, Alt: this.altKey, Meta: this.metaKey })[name]; }
}
export class InputEvent extends UIEvent {
  data; inputType; isComposing;
  constructor(type, init = {}) { super(type, init); this.data = init.data ?? null; this.inputType = init.inputType ?? ""; this.isComposing = !!init.isComposing; }
}
export class SubmitEvent extends Event {
  submitter;
  constructor(type, init = {}) { super(type, init); this.submitter = init.submitter ?? null; }
}
export class ToggleEvent extends Event {
  oldState; newState;
  constructor(type, init = {}) { super(type, init); this.oldState = init.oldState ?? ""; this.newState = init.newState ?? ""; }
}

export class EventTarget {
  _listeners = new Map();
  addEventListener(type, fn, options) {
    if (!fn) return;
    const o = typeof options === "boolean" ? { capture: options } : options || {};
    if (o.signal?.aborted) return;
    let list = this._listeners.get(type);
    if (!list) this._listeners.set(type, list = []);
    const capture = !!o.capture;
    if (list.some(r => r.fn === fn && r.capture === capture)) return;
    list.push({ fn, capture, once: !!o.once, passive: !!o.passive, removed: false });
    o.signal?.addEventListener("abort", () => this.removeEventListener(type, fn, { capture }), { once: true });
  }
  removeEventListener(type, fn, options) {
    const capture = typeof options === "boolean" ? options : !!options?.capture;
    const list = this._listeners.get(type);
    if (!list) return;
    const at = list.findIndex(r => r.fn === fn && r.capture === capture);
    if (at >= 0) { list[at].removed = true; list.splice(at, 1); }
  }
  dispatchEvent(event) {
    if (!(event instanceof Event)) throw new TypeError("Failed to execute 'dispatchEvent' on 'EventTarget': parameter 1 is not of type 'Event'.");
    if (event._dispatching) throw new DOMException("The event is already being dispatched.", "InvalidStateError");
    event.isTrusted = false;
    return dispatch(this, event);
  }
  /** The next target up the event path (nodes override this). */
  _eventParent(_event) { return null; }
}

// The first node, from `a` upwards, that is not hidden inside a shadow tree that `b` is outside of.
function retarget(a, b) {
  for (;;) {
    const root = a?.getRootNode?.();
    if (!root || !root.host || insideShadowOf(b, root)) return a;
    a = root.host;
  }
}
function insideShadowOf(node, root) {
  for (let n = node; n; n = n.parentNode ?? n.host ?? null) if (n === root) return true;
  return false;
}

const hooks = { activation: null, defaultAction: null };
export function setDispatchHooks(h) { Object.assign(hooks, h); }

export function dispatch(target, event) {
  const path = [];
  for (let n = target; n; n = n._eventParent(event)) path.push({ node: n });
  for (const p of path) p.target = retarget(target, p.node);
  event._path = path; event._dispatching = true; event.target = target; event._stop = false; event._stopNow = false;
  const activation = event.type === "click" ? hooks.activation?.(path, event) : null;
  activation?.pre?.();
  const errors = [];
  const invoke = (i, phase, filter) => {
    const p = path[i], list = p.node._listeners?.get(event.type);
    if (!list) return;
    event.eventPhase = phase; event.currentTarget = p.node; event.target = p.target;
    for (const reg of [...list]) {
      if (reg.removed || !filter(reg)) continue;
      if (reg.once) p.node.removeEventListener(event.type, reg.fn, { capture: reg.capture });
      event._passive = reg.passive;
      try { typeof reg.fn === "function" ? reg.fn.call(p.node, event) : reg.fn.handleEvent(event); } catch (e) { errors.push(e); }
      event._passive = false;
      if (event._stopNow) return;
    }
  };
  for (let i = path.length - 1; i >= 0 && !event._stop; i--) invoke(i, i === 0 ? 2 : 1, r => r.capture);
  for (let i = 0; i < path.length && !event._stop; i++) {
    if (i > 0 && !event.bubbles) break;
    invoke(i, i === 0 ? 2 : 3, r => !r.capture);
  }
  event.eventPhase = 0; event.currentTarget = null; event._dispatching = false;
  event.target = path.length ? path[0].target : target;
  if (activation) { if (event.defaultPrevented) activation.cancel?.(); else activation.run?.(); }
  else if (!event.defaultPrevented) hooks.defaultAction?.(event, path);
  event._path = [];
  if (errors.length) throw errors[0];
  return !event.defaultPrevented;
}
