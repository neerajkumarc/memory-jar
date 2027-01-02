import { Capacitor } from '@capacitor/core';
import { createWebStorage } from './storageWeb.js';
import { createNativeStorage } from './storageNative.js';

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
