import {
  DB_NAME,
  openDB,
  getEntry,
  putEntry,
  deleteEntry,
  getAllEntries,
  getEntriesByDate,
  getMeta as idbGetMeta,
  setMeta as idbSetMeta,
  clearAll,
} from './db.js';
import {
  MUTED_STORAGE_KEY,
  QUALITY_STORAGE_KEY,
  applyImportedSettings,
  buildBackupZip,
  cloneEntry,
} from './backup.js';
import {
  WINDOW_THEME_KEY,
  LAMP_STYLE_KEY,
  PLANT_STYLE_KEY,
  getWindowPreset,
  getLampPreset,
  getPlantPreset,
} from '../core/roomPresets.js';
import {
  UNLOCK_PROGRESS_META_KEY,
  mergeUnlockProgress,
} from '../core/unlocks.js';

/**
 * Create the IndexedDB + localStorage storage implementation for web.
 * Preserves the exact DB name and existing records.
 * @param {{ dbName?: string }} [opts]
 */
export function createWebStorage({ dbName = DB_NAME } = {}) {
  /** @type {import('idb').IDBPDatabase | null} */
  let dbInstance = null;
  /** @type {Promise<import('idb').IDBPDatabase> | null} */
  let initPromise = null;

  async function ensureDb() {
    if (initPromise) return initPromise;
    initPromise = openDB(dbName).then((db) => {
      dbInstance = db;
      return db;
    });
    return initPromise;
  }

  async function init() {
    await ensureDb();
  }

  const settings = {
    async get(key) {
      if (typeof window === 'undefined' || !window.localStorage) return null;
      try {
        return window.localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    async set(key, value) {
      if (typeof window === 'undefined' || !window.localStorage) return;
      try {
        window.localStorage.setItem(key, String(value));
      } catch {
        // ignore storage errors
      }
    },
    async remove(key) {
      if (typeof window === 'undefined' || !window.localStorage) return;
      try {
        window.localStorage.removeItem(key);
      } catch {
        // ignore storage errors
      }
    },
    async getAll() {
      /** @type {Record<string, any>} */
      const out = {};
      if (typeof window === 'undefined' || !window.localStorage) return out;
      try {
        const mutedRaw = window.localStorage.getItem(MUTED_STORAGE_KEY);
        if (mutedRaw === '1' || mutedRaw === '0') {
          out.muted = mutedRaw === '1';
        }
        const qualityRaw = window.localStorage.getItem(QUALITY_STORAGE_KEY);
        if (qualityRaw === 'auto' || qualityRaw === 'high' || qualityRaw === 'low') {
          out.quality = qualityRaw;
        }
        const windowRaw = window.localStorage.getItem(WINDOW_THEME_KEY);
        if (windowRaw !== null) {
          out.windowTheme = getWindowPreset(windowRaw).id;
        }
        const lampRaw = window.localStorage.getItem(LAMP_STYLE_KEY);
        if (lampRaw !== null) {
          out.lampStyle = getLampPreset(lampRaw).id;
        }
        const plantRaw = window.localStorage.getItem(PLANT_STYLE_KEY);
        if (plantRaw !== null) {
          out.plantStyle = getPlantPreset(plantRaw).id;
        }
      } catch {
        // ignore storage errors
      }
      return out;
    },
  };

  function toEntryMeta(entry) {
    return {
      id: entry.id,
      dateKey: entry.dateKey,
      createdAt: Number(entry.createdAt) || 0,
      sealedAt: entry.sealedAt === null || entry.sealedAt === undefined ? null : Number(entry.sealedAt),
      text: entry.text ?? '',
      style: entry.style ?? null,
      rest: entry.rest ? { p: [...entry.rest.p], q: [...entry.rest.q] } : null,
      photoCount: Array.isArray(entry.photos) ? entry.photos.length : 0,
    };
  }

  async function list() {
    const db = await ensureDb();
    const all = await getAllEntries(db);
    return all.map(cloneEntry);
  }

  async function listEntryMeta() {
    const db = await ensureDb();
    const all = await getAllEntries(db);
    return all.map(toEntryMeta).sort((a, b) => a.createdAt - b.createdAt);
  }

  async function get(id) {
    if (!id) return null;
    const db = await ensureDb();
    const row = await getEntry(db, id);
    return row ? cloneEntry(row) : null;
  }

  async function getByDate(dateKey) {
    const db = await ensureDb();
    const rows = await getEntriesByDate(db, dateKey);
    return rows.map(cloneEntry);
  }

  async function getByDateMeta(dateKey) {
    const db = await ensureDb();
    const rows = await getEntriesByDate(db, dateKey);
    return rows.map(toEntryMeta).sort((a, b) => a.createdAt - b.createdAt);
  }

  async function save(entry) {
    if (!entry || !entry.id) throw new Error('Invalid entry');
    const db = await ensureDb();
    const clean = cloneEntry(entry);
    await putEntry(db, clean);
    return clean;
  }

  async function remove(id) {
    if (!id) return false;
    const db = await ensureDb();
    const existingKey = await db.getKey('entries', id);
    if (existingKey === undefined) return false;
    await deleteEntry(db, id);
    return true;
  }

  async function getMeta(key) {
    const db = await ensureDb();
    return idbGetMeta(db, key);
  }

  async function setMeta(key, value) {
    const db = await ensureDb();
    await idbSetMeta(db, key, value);
  }

  async function clear() {
    const db = await ensureDb();
    await clearAll(db);
  }

  async function exportZip() {
    const all = await list();
    const currentSettings = await settings.getAll();
    const progress = await getMeta(UNLOCK_PROGRESS_META_KEY);
    return buildBackupZip(all, currentSettings, progress);
  }

  async function importBackup(parsed, { duplicateStrategy = 'replace', applySettings = true } = {}) {
    if (!parsed || !Array.isArray(parsed.entries)) {
      throw new Error('Invalid parsed backup');
    }
    const db = await ensureDb();
    const tx = db.transaction(['entries', 'meta'], 'readwrite');
    const store = tx.objectStore('entries');

    let added = 0;
    let replaced = 0;
    let skipped = 0;

    for (const entry of parsed.entries) {
      const existingKey = await store.getKey(entry.id);
      if (existingKey !== undefined) {
        if (duplicateStrategy === 'skip') {
          skipped += 1;
          continue;
        }
        store.put(cloneEntry(entry));
        replaced += 1;
      } else {
        store.put(cloneEntry(entry));
        added += 1;
      }
    }

    const hasIncomingProgress = Boolean(
      (parsed.stats && typeof parsed.stats === 'object') ||
      (Array.isArray(parsed.unlockedIds) && parsed.unlockedIds.length > 0),
    );
    if (hasIncomingProgress) {
      const metaStore = tx.objectStore('meta');
      const existingRow = await metaStore.get(UNLOCK_PROGRESS_META_KEY);
      const merged = mergeUnlockProgress(existingRow?.value ?? null, {
        stats: parsed.stats ?? undefined,
        unlockedIds: parsed.unlockedIds ?? undefined,
      });
      metaStore.put({ key: UNLOCK_PROGRESS_META_KEY, value: merged });
    }
    await tx.done;

    if (applySettings && parsed.settings) {
      await applyImportedSettings(settings, parsed.settings);
    }

    return {
      added,
      replaced,
      skipped,
      importedCount: added + replaced,
      warnings: parsed.warnings ?? [],
      settings: parsed.settings ?? {},
    };
  }

  function dispose() {
    if (dbInstance) {
      dbInstance.close();
      dbInstance = null;
    }
    initPromise = null;
  }

  return {
    driver: 'web',
    init,
    list,
    listEntryMeta,
    get,
    getByDate,
    getByDateMeta,
    save,
    delete: remove,
    getMeta,
    setMeta,
    clear,
    settings,
    export: exportZip,
    import: importBackup,
    dispose,
  };
}
