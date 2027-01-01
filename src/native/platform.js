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
  const rootEl = typeof document !== 'undefined' ? document.documentElement : null;
  const rootStyle = rootEl?.style ?? null;
  let platform = '';
  try {
    platform = Capacitor.getPlatform?.() ?? '';
  } catch {
    platform = '';
  }

  let lastKbEventHeight = 0;
  let closedWindowHeight = typeof window !== 'undefined' ? (window.innerHeight || 0) : 0;

  const setKeyboardHeight = (px) => {
    if (!rootStyle) return;
    const h = Math.max(0, Math.round(Number(px) || 0));
    lastKbEventHeight = h;

    let inset = h;
    if (h > 0 && platform !== 'ios' && typeof window !== 'undefined') {
      // On Android (resizeOnFullScreen: true), the Activity shrinks window.innerHeight.
      // Only add CSS inset if the WebView itself has not shrunk.
      const shrank = Math.max(0, closedWindowHeight - (window.innerHeight || 0));
      if (shrank >= h * 0.5) {
        inset = 0;
      }
    }

    rootStyle.setProperty('--kb-height', `${inset}px`);
    rootStyle.setProperty('--vv-bottom', `${inset}px`);
    rootEl?.classList.toggle('is-native-keyboard-open', h > 0);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('mj:keyboard', { detail: { height: h, inset } }));
    }
  };

  const onWindowResize = () => {
    if (typeof window === 'undefined') return;
    if (lastKbEventHeight === 0) {
      closedWindowHeight = window.innerHeight || closedWindowHeight;
    } else if (platform !== 'ios') {
      setKeyboardHeight(lastKbEventHeight);
    }
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('resize', onWindowResize);
  }

  let keyboardPlugin = null;
  try {
    const { Keyboard } = await import('@capacitor/keyboard');
    keyboardPlugin = Keyboard ?? null;
    if (platform === 'ios') {
      Keyboard?.setScroll?.({ isDisabled: true })?.catch?.(() => {});
    }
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

  const onHideRequest = () => {
    keyboardPlugin?.hide?.()?.catch?.(() => {});
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('mj:keyboard-hide-request', onHideRequest);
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
    if (typeof window !== 'undefined') {
      window.removeEventListener('resize', onWindowResize);
      window.removeEventListener('mj:keyboard-hide-request', onHideRequest);
    }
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
