import { Capacitor } from '@capacitor/core';
import { getStorage } from '../data/storage.js';

export const REMINDER_ID = 1001;
export const REMINDER_STORAGE_KEY = 'memory-jar:reminder';
export const APPLOCK_STORAGE_KEY = 'memory-jar:applock';
export const HAPTICS_STORAGE_KEY = 'memory-jar:haptics';
export const LOCK_TIMEOUT_MS = 30_000;

/** @returns {boolean} */
export function isNative() {
  try {
    return typeof Capacitor?.isNativePlatform === 'function' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

async function blobToBase64(blob) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

// ---------------------------------------------------------------------------
// Daily Reminder (@capacitor/local-notifications)
// Never puts note content in the notification.
// ---------------------------------------------------------------------------

/** @returns {Promise<{ enabled: boolean, hour: number, minute: number }>} */
export async function getReminderConfig() {
  const fallback = { enabled: false, hour: 20, minute: 0 };
  try {
    const raw = await getStorage().settings.get(REMINDER_STORAGE_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      enabled: Boolean(parsed?.enabled),
      hour: Number.isFinite(Number(parsed?.hour)) ? Math.max(0, Math.min(23, Math.floor(Number(parsed.hour)))) : 20,
      minute: Number.isFinite(Number(parsed?.minute)) ? Math.max(0, Math.min(59, Math.floor(Number(parsed.minute)))) : 0,
    };
  } catch {
    return fallback;
  }
}

async function saveReminderConfig(cfg) {
  await getStorage().settings.set(REMINDER_STORAGE_KEY, JSON.stringify(cfg));
}

async function scheduleReminderNotification({ hour, minute }) {
  const { LocalNotifications } = await import('@capacitor/local-notifications');
  await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] });
  await LocalNotifications.schedule({
    notifications: [
      {
        id: REMINDER_ID,
        title: 'Memory Jar',
        body: "A quiet moment for today's note.",
        schedule: {
          on: { hour, minute },
          repeats: true,
          allowWhileIdle: false,
        },
        actionTypeId: 'OPEN_TODAY_NOTE',
      },
    ],
  });
}

/**
 * Enable or disable the daily reminder. Requests permission ONLY when enabling.
 * @param {boolean} enabled
 * @param {{ hour?: number, minute?: number }} [time]
 * @returns {Promise<{ ok: boolean, reason?: string, config: { enabled: boolean, hour: number, minute: number } }>}
 */
export async function setReminderEnabled(enabled, time = {}) {
  const current = await getReminderConfig();
  const next = {
    enabled: Boolean(enabled),
    hour: Number.isFinite(Number(time.hour)) ? Math.max(0, Math.min(23, Math.floor(Number(time.hour)))) : current.hour,
    minute: Number.isFinite(Number(time.minute)) ? Math.max(0, Math.min(59, Math.floor(Number(time.minute)))) : current.minute,
  };

  if (!isNative()) {
    await saveReminderConfig(next);
    return { ok: true, config: next };
  }

  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    if (!next.enabled) {
      await LocalNotifications.cancel({ notifications: [{ id: REMINDER_ID }] });
      await saveReminderConfig(next);
      return { ok: true, config: next };
    }

    const perm = await LocalNotifications.requestPermissions();
    if (perm?.display !== 'granted') {
      const offCfg = { ...next, enabled: false };
      await saveReminderConfig(offCfg);
      return { ok: false, reason: 'denied', config: offCfg };
    }

    await scheduleReminderNotification(next);
    await saveReminderConfig(next);
    return { ok: true, config: next };
  } catch (err) {
    return { ok: false, reason: err?.message || 'error', config: current };
  }
}

/**
 * Update the reminder time; reschedules if currently enabled.
 * @param {{ hour: number, minute: number }} time
 */
export async function updateReminderTime({ hour, minute }) {
  const current = await getReminderConfig();
  const next = {
    enabled: current.enabled,
    hour: Math.max(0, Math.min(23, Math.floor(Number(hour) || 0))),
    minute: Math.max(0, Math.min(59, Math.floor(Number(minute) || 0))),
  };
  await saveReminderConfig(next);
  if (isNative() && next.enabled) {
    try {
      await scheduleReminderNotification(next);
    } catch {
      // ignore scheduling error
    }
  }
  return { ok: true, config: next };
}

/**
 * Listen for taps on the daily reminder notification and invoke `onOpenTodayNote`.
 * @param {() => void} onOpenTodayNote
 * @returns {Promise<() => void>} cleanup
 */
export async function initReminderTapListener(onOpenTodayNote) {
  if (!isNative()) return () => {};
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications');
    const handle = await LocalNotifications.addListener('localNotificationActionPerformed', () => {
      onOpenTodayNote?.();
    });
    return () => {
      handle?.remove?.();
    };
  } catch {
    return () => {};
  }
}

// ---------------------------------------------------------------------------
// App Lock (@aparajita/capacitor-biometric-auth v11)
// Note: This is a screen lock only, NOT encryption.
// Includes re-lock loop guard (`authInProgress` + `lastBackgroundAt`).
// ---------------------------------------------------------------------------

let authInProgress = false;
let lastBackgroundAt = 0;

/** @returns {Promise<boolean>} */
export async function isAppLockEnabled() {
  try {
    return (await getStorage().settings.get(APPLOCK_STORAGE_KEY)) === '1';
  } catch {
    return false;
  }
}

/** @param {boolean} enabled */
export async function setAppLockEnabled(enabled) {
  await getStorage().settings.set(APPLOCK_STORAGE_KEY, enabled ? '1' : '0');
  return Boolean(enabled);
}

/** Record entering background (ignored while biometric prompt is open). */
export function markAppBackgrounded() {
  if (authInProgress) return;
  lastBackgroundAt = Date.now();
}

/** Whether the app should lock upon returning to foreground. */
export async function shouldLockOnResume() {
  if (authInProgress) return false;
  if (!(await isAppLockEnabled())) return false;
  if (!lastBackgroundAt) return false;
  return Date.now() - lastBackgroundAt >= LOCK_TIMEOUT_MS;
}

/** Check if biometric/device credential auth is available on this device. */
export async function checkBiometricAvailable() {
  if (!isNative()) return { isAvailable: false, reason: 'web' };
  try {
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth');
    const info = await BiometricAuth.checkBiometry();
    return {
      isAvailable: Boolean(info?.isAvailable || info?.deviceIsSecure),
      biometryType: info?.biometryType ?? null,
      reason: info?.reason ?? '',
    };
  } catch (err) {
    return { isAvailable: false, reason: err?.message || 'unavailable' };
  }
}

/**
 * Strict check for `unlockWithBiometrics()` result objects so cancelled, failed,
 * in-progress, or malformed values never grant unlock or enable App Lock.
 * @param {unknown} result
 * @returns {boolean}
 */
export function didBiometricUnlockSucceed(result) {
  return result?.ok === true;
}

/**
 * Prompt Face ID / Touch ID / fingerprint with device passcode fallback.
 * @returns {Promise<{ ok: boolean, reason?: string }>}
 */
export async function unlockWithBiometrics() {
  if (!isNative()) return { ok: true };
  if (authInProgress) return { ok: false, reason: 'in_progress' };
  authInProgress = true;
  try {
    const { BiometricAuth } = await import('@aparajita/capacitor-biometric-auth');
    await BiometricAuth.authenticate({
      reason: 'Unlock Memory Jar',
      cancelTitle: 'Cancel',
      allowDeviceCredential: true,
      iosFallbackTitle: 'Use Passcode',
      androidTitle: 'Unlock Memory Jar',
      androidSubtitle: 'Verify your identity to view your notes',
    });
    lastBackgroundAt = 0;
    return { ok: true };
  } catch (err) {
    return { ok: false, reason: err?.message || 'cancelled' };
  } finally {
    // Small delay so trailing appStateChange from dismissing the OS sheet cannot re-trigger lock.
    setTimeout(() => {
      authInProgress = false;
    }, 350);
  }
}

// ---------------------------------------------------------------------------
// Haptics (@capacitor/haptics)
// ---------------------------------------------------------------------------

let hapticsModulePromise = null;
let hapticsLastAt = 0;

function loadHaptics() {
  if (!hapticsModulePromise) {
    hapticsModulePromise = import('@capacitor/haptics').catch((err) => {
      hapticsModulePromise = null;
      throw err;
    });
  }
  return hapticsModulePromise;
}

/** Haptics are always on by default. @returns {Promise<boolean>} */
export async function isHapticsEnabled() {
  return true;
}

/** @param {boolean} enabled */
export async function setHapticsEnabled(enabled) {
  await getStorage().settings.set(HAPTICS_STORAGE_KEY, enabled ? '1' : '0');
  return Boolean(enabled);
}

/** Preload the haptics plugin so the first tap has no import delay. */
export async function warmUpHaptics() {
  try {
    await loadHaptics();
  } catch {
    // ignore on unsupported devices
  }
}

async function runHaptic(kind = 'light') {
  try {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (now - hapticsLastAt < 45) return;
    hapticsLastAt = now;
    const { Haptics, ImpactStyle } = await loadHaptics();
    const style = ImpactStyle?.[kind === 'medium' ? 'Medium' : kind === 'heavy' ? 'Heavy' : 'Light'];
    await Haptics.impact({ style: style ?? ImpactStyle?.Light });
  } catch {
    // ignore on unsupported devices (e.g. desktop browsers without vibration)
  }
}

/** Gentle light tap for buttons, icons and 3D interactions. */
export async function hapticLightTap() {
  return runHaptic('light');
}

/** Slightly stronger tap for primary confirmations or physical 3D actions. */
export async function hapticMediumTap() {
  return runHaptic('medium');
}

// ---------------------------------------------------------------------------
// Backup Share (@capacitor/filesystem + @capacitor/share)
// ---------------------------------------------------------------------------

/**
 * Share a backup `.zip` Blob via the native share sheet.
 * Returns `false` on web so callers fall back to `<a download>`.
 * @param {Blob} blob
 * @param {string} filename
 * @returns {Promise<boolean>}
 */
export async function shareBackupZip(blob, filename) {
  if (!isNative()) return false;
  try {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const { Share } = await import('@capacitor/share');
    const data = await blobToBase64(blob);
    const saved = await Filesystem.writeFile({
      path: filename,
      data,
      directory: Directory.Cache,
    });
    await Share.share({
      title: 'Memory Jar Backup',
      files: [saved.uri],
      dialogTitle: 'Export Memory Jar backup',
    });
    return true;
  } catch (err) {
    console.warn('[share] failed', err);
    return false;
  }
}

// ---------------------------------------------------------------------------
// StatusBar & SplashScreen
// ---------------------------------------------------------------------------

export async function configureStatusBar() {
  if (!isNative()) return;
  try {
    const { StatusBar, Style } = await import('@capacitor/status-bar');
    await StatusBar.setStyle({ style: Style.Light });
    await StatusBar.setOverlaysWebView?.({ overlay: true });
  } catch {
    // ignore
  }
}

export async function hideSplashScreen() {
  if (!isNative()) return;
  try {
    const { SplashScreen } = await import('@capacitor/splash-screen');
    await SplashScreen.hide({ fadeOutDuration: 300 });
  } catch {
    // ignore
  }
}
