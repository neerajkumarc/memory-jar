import { Capacitor } from '@capacitor/core';
import { createWebStorage } from './storageWeb.js';
import { createNativeStorage } from './storageNative.js';

export { createWebStorage, createNativeStorage };

/** @returns {boolean} */
export function isNative() {
  try {
    return typeof Capacitor?.isNativePlatform === 'function' && Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

/** @type {Map<string, any>} */
const instances = new Map();

/**
 * Get the active storage implementation (cached per `dbName`).
 * Selects native SQLite + Filesystem + Preferences on iOS/Android,
 * and IndexedDB + localStorage on web.
 *
 * @param {{ dbName?: string }} [opts]
 */
export function getStorage(opts = {}) {
  const dbName = opts.dbName ?? 'memory-jar';
  if (!instances.has(dbName)) {
    const impl = isNative()
      ? createNativeStorage({ dbName })
      : createWebStorage({ dbName });
    instances.set(dbName, impl);
  }
  return instances.get(dbName);
}

/**
 * Convenience settings accessor pointing at the default storage instance.
 */
export const settings = {
  get: (key) => getStorage().settings.get(key),
  set: (key, value) => getStorage().settings.set(key, value),
  remove: (key) => getStorage().settings.remove(key),
  getAll: () => getStorage().settings.getAll(),
};
