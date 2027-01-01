/**
 * Global light haptic feedback for buttons, icon controls, menu items and
 * other tappable UI elements. Uses native Capacitor Haptics when available
 * (with the built-in web vibration fallback where supported).
 */

const TAP_SELECTOR = [
  'button',
  '[role="button"]',
  '[role="menuitem"]',
  '[role="menuitemradio"]',
  '[role="menuitemcheckbox"]',
  '[role="tab"]',
  '[role="radio"]',
  '[role="switch"]',
  '[role="option"]',
  '[role="checkbox"]',
  'a[href]',
  'input[type="checkbox"]',
  'input[type="radio"]',
  'input[type="range"]',
  'select',
  '.mj-polaroid.is-editable',
  '.mj-photo-resize',
].join(', ');

let featuresPromise = null;

function loadFeatures() {
  if (!featuresPromise) {
    featuresPromise = import('../native/features.js').catch(() => null);
  }
  return featuresPromise;
}

/**
 * Install the global pointerdown haptic listener.
 * @returns {() => void} dispose
 */
export function initUiHaptics() {
  if (typeof document === 'undefined') return () => {};

  // Preload plugin + persisted preference so the first tap is instant.
  loadFeatures().then((features) => features?.warmUpHaptics?.()).catch(() => {});

  const onPointerDown = (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    const target = e.target instanceof Element ? e.target : null;
    const el = target?.closest(TAP_SELECTOR);
    if (!el) return;
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    if (el.closest('[data-haptic="off"]')) return;
    loadFeatures()
      .then((features) => features?.hapticLightTap?.())
      .catch(() => {});
  };

  document.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });

  return () => {
    document.removeEventListener('pointerdown', onPointerDown, { capture: true });
  };
}
