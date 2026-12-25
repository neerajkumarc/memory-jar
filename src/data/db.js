import { openDB as idbOpenDB } from 'idb';

export const DB_NAME = 'memory-jar';
export const SEED_DB_NAME = 'memory-jar-seed';
export const DB_VERSION = 1;

/**
 * Open the Memory Jar IndexedDB database.
 * @param {string} [name]
 * @returns {Promise<import('idb').IDBPDatabase>}
 */
export async function openDB(name = DB_NAME) {
  return idbOpenDB(name, DB_VERSION, {
    upgrade(db) {
      if (!db.objectStoreNames.contains('entries')) {
        const entries = db.createObjectStore('entries', { keyPath: 'id' });
        entries.createIndex('dateKey', 'dateKey', { unique: false });
      }
      if (!db.objectStoreNames.contains('meta')) {
        db.createObjectStore('meta', { keyPath: 'key' });
      }
    },
  });
}

/**
 * @param {import('idb').IDBPDatabase} db
 * @param {string} id
 * @returns {Promise<import('../core/contracts.js').Entry | undefined>}
 */
export function getEntry(db, id) {
  return db.get('entries', id);
}

/**
 * @param {import('idb').IDBPDatabase} db
 * @param {import('../core/contracts.js').Entry} entry
 * @returns {Promise<string>}
 */
export function putEntry(db, entry) {
  return db.put('entries', entry);
}

/**
 * @param {import('idb').IDBPDatabase} db
 * @param {string} id
 * @returns {Promise<void>}
 */
export function deleteEntry(db, id) {
  return db.delete('entries', id);
}

/**
 * @param {import('idb').IDBPDatabase} db
 * @returns {Promise<import('../core/contracts.js').Entry[]>}
 */
export function getAllEntries(db) {
  return db.getAll('entries');
}

/**
 * @param {import('idb').IDBPDatabase} db
 * @param {string} dateKey
 * @returns {Promise<import('../core/contracts.js').Entry[]>}
 */
export function getEntriesByDate(db, dateKey) {
  return db.getAllFromIndex('entries', 'dateKey', dateKey);
}

/**
 * @param {import('idb').IDBPDatabase} db
 * @param {string} key
 * @returns {Promise<any>}
 */
export async function getMeta(db, key) {
  const row = await db.get('meta', key);
  return row ? row.value : null;
}

/**
 * @param {import('idb').IDBPDatabase} db
 * @param {string} key
 * @param {any} value
 * @returns {Promise<string>}
 */
export function setMeta(db, key, value) {
  return db.put('meta', { key, value });
}

/**
 * Clear all entries and metadata inside a single transaction.
 * @param {import('idb').IDBPDatabase} db
 * @returns {Promise<void>}
 */
export async function clearAll(db) {
  const tx = db.transaction(['entries', 'meta'], 'readwrite');
  await Promise.all([
    tx.objectStore('entries').clear(),
    tx.objectStore('meta').clear(),
  ]);
  await tx.done;
}
