/** Barramento de eventos minimo — desacopla fisica, render e interface. */
export class EventBus {
  constructor() { this._m = new Map(); }
  on(evt, fn) {
    if (!this._m.has(evt)) this._m.set(evt, new Set());
    this._m.get(evt).add(fn);
    return () => this.off(evt, fn);
  }
  once(evt, fn) {
    const off = this.on(evt, (...a) => { off(); fn(...a); });
    return off;
  }
  off(evt, fn) { this._m.get(evt)?.delete(fn); }
  emit(evt, ...args) {
    const s = this._m.get(evt);
    if (!s) return;
    for (const fn of [...s]) {
      try { fn(...args); } catch (e) { console.error(`[bus:${evt}]`, e); }
    }
  }
  clear() { this._m.clear(); }
}

export const bus = new EventBus();
