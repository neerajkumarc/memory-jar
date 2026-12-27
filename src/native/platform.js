import { Capacitor } from '@capacitor/core';

/**
 * Initialize native Capacitor platform listeners (Keyboard, Android back button, App lifecycle).
 * Safe no-op on web builds (`!Capacitor.isNativePlatform()`).
 *
 * @param {{
 *   onBack?: () => boolean | void,
 *   onBackground?: () => void,
 *   onForeground?: () => void,
 * }} [opts]
 * @returns {Promise<() => void>} cleanup function
 */
export async function initNativePlatform({ onBack, onBackground, onForeground } = {}) {
  let isNative = false;
  try {
    isNative = typeof Capacitor?.isNativePlatform === 'function' && Capacitor.isNativePlatform();
  } catch {
    isNative = false;
  }
  if (!isNative) {
    return () => {};
  }

  /** @type {Array<{ remove: () => Promise<void> | void }>} */
  const handles = [];
  const rootStyle = typeof document !== 'undefined' ? document.documentElement.style : null;

  const setKeyboardHeight = (px) => {
    if (!rootStyle) return;
    const h = Math.max(0, Math.round(Number(px) || 0));
    rootStyle.setProperty('--kb-height', `${h}px`);
    rootStyle.setProperty('--vv-bottom', `${h}px`);
  };

  try {
    const { Keyboard } = await import('@capacitor/keyboard');
    if (Keyboard?.addListener) {
      handles.push(await Keyboard.addListener('keyboardWillShow', (info) => {
        setKeyboardHeight(info?.keyboardHeight ?? 0);
      }));
      handles.push(await Keyboard.addListener('keyboardDidShow', (info) => {
        setKeyboardHeight(info?.keyboardHeight ?? 0);
      }));
      handles.push(await Keyboard.addListener('keyboardWillHide', () => {
        setKeyboardHeight(0);
      }));
      handles.push(await Keyboard.addListener('keyboardDidHide', () => {
        setKeyboardHeight(0);
      }));
    }
  } catch {
    // ignore if keyboard plugin unavailable
  }

  try {
    const { App } = await import('@capacitor/app');
    if (App?.addListener) {
      handles.push(await App.addListener('backButton', () => {
        const handled = onBack?.();
        if (!handled) {
          App.exitApp?.();
        }
      }));
      handles.push(await App.addListener('appStateChange', (state) => {
        if (state?.isActive) {
          onForeground?.();
        } else {
          onBackground?.();
        }
      }));
    }
  } catch {
    // ignore if app plugin unavailable
  }

  return () => {
    setKeyboardHeight(0);
    for (const h of handles) {
      try {
        h?.remove?.();
      } catch {
        // ignore
      }
    }
    handles.length = 0;
  };
}
