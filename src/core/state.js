import { STATES, TRANSITIONS } from './contracts.js';

/**
 * Explicit state machine. Only director.js may call set().
 * @param {(state: string, prev: string) => void} [onChange]
 */
export function createStateMachine(onChange) {
  let current = STATES.BOOT;

  return {
    /** @returns {string} */
    get() { return current; },
    /** @param {string} next */
    can(next) { return (TRANSITIONS[current] ?? []).includes(next); },
    /** @param {string} next */
    set(next) {
      if (!(next in STATES)) throw new Error(`Unknown state: ${next}`);
      if (!this.can(next)) throw new Error(`Illegal transition: ${current} -> ${next}`);
      const prev = current;
      current = next;
      onChange?.(next, prev);
    },
    /** @param {string} next */
    is(next) { return current === next; },
    /** @returns {boolean} */
    isTransitioning() {
      return current === STATES.SEALING || current === STATES.PICKING || current === STATES.RETURNING;
    },
  };
}
