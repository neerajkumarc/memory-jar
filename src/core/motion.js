/**
 * Cached reduced-motion media query helper (avoids calling window.matchMedia every frame).
 */

/** @type {boolean | null} */
let cachedReducedMotion = null;
/** @type {MediaQueryList | null} */
let mql = null;

function ensureListener() {
  if (mql || typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return;
  }
  try {
    mql = window.matchMedia('(prefers-reduced-motion: reduce)');
    cachedReducedMotion = Boolean(mql.matches);
    const onChange = (e) => {
      cachedReducedMotion = Boolean(e?.matches);
    };
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
    } else if (typeof mql.addListener === 'function') {
      mql.addListener(onChange);
    }
  } catch {
    cachedReducedMotion = false;
  }
}

/**
 * Return whether the user prefers reduced motion.
 * Safe in SSR/Node environments (returns false when window/matchMedia is absent).
 * @returns {boolean}
 */
export function prefersReducedMotion() {
  if (cachedReducedMotion === null) {
    ensureListener();
  }
  return cachedReducedMotion === true;
}
