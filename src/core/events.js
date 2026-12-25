/**
 * @typedef {(payload?: any) => void} Listener
 */

/** Tiny synchronous event bus. */
export function createBus() {
  /** @type {Map<string, Set<Listener>>} */
  const listeners = new Map();

  return {
    /** @param {string} name @param {Listener} fn */
    on(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
      return () => this.off(name, fn);
    },
    /** @param {string} name @param {Listener} fn */
    off(name, fn) {
      listeners.get(name)?.delete(fn);
    },
    /** @param {string} name @param {any} [payload] */
    emit(name, payload) {
      for (const fn of listeners.get(name) ?? []) fn(payload);
    },
    clear() {
      listeners.clear();
    },
  };
}
