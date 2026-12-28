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
import { buildBackupZip } from './backup.js';
import {
  WINDOW_THEME_KEY,
  LAMP_STYLE_KEY,
  PLANT_STYLE_KEY,
  getWindowPreset,
  getLampPreset,
  getPlantPreset,
} from '../core/roomPresets.js';

export const MUTED_STORAGE_KEY = 'memory-jar:muted';
export const QUALITY_STORAGE_KEY = 'memory-jar:quality';
export { WINDOW_THEME_KEY, LAMP_STYLE_KEY, PLANT_STYLE_KEY };

function clonePhoto(p) {
  const out = { blob: p.blob, width: p.width, height: p.height };
  if (typeof p.id === 'string' && p.id) out.id = p.id;
  if (typeof p.mime === 'string' && p.mime) out.mime = p.mime;
  if (typeof p.x === 'number') out.x = p.x;
  if (typeof p.y === 'number') out.y = p.y;
  if (typeof p.scale === 'number') out.scale = p.scale;
  if (typeof p.rot === 'number') out.rot = p.rot;
  if (typeof p.z === 'number') out.z = p.z;
  if (p.rawLayout && typeof p.rawLayout === 'object') {
    out.rawLayout = { ...p.rawLayout };
  }
  return out;
}

function cloneEntry(entry) {
  return {
    id: entry.id,
    dateKey: entry.dateKey,
    createdAt: entry.createdAt,
    sealedAt: entry.sealedAt ?? null,
    text: entry.text ?? '',
    style: entry.style ?? null,
    photos: Array.isArray(entry.photos) ? entry.photos.map(clonePhoto) : [],
    rest: entry.rest ? { p: [...entry.rest.p], q: [...entry.rest.q] } : null,
  };
}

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

  async function applyImportedSettings(imported) {
    if (!imported || typeof imported !== 'object') return;
    if (typeof imported.muted === 'boolean') {
      await settings.set(MUTED_STORAGE_KEY, imported.muted ? '1' : '0');
    }
    if (imported.quality === 'auto' || imported.quality === 'high' || imported.quality === 'low') {
      await settings.set(QUALITY_STORAGE_KEY, imported.quality);
    }
    if (Object.prototype.hasOwnProperty.call(imported, 'windowTheme')) {
      await settings.set(WINDOW_THEME_KEY, getWindowPreset(imported.windowTheme).id);
    }
    if (Object.prototype.hasOwnProperty.call(imported, 'lampStyle')) {
      await settings.set(LAMP_STYLE_KEY, getLampPreset(imported.lampStyle).id);
    }
    if (Object.prototype.hasOwnProperty.call(imported, 'plantStyle')) {
      await settings.set(PLANT_STYLE_KEY, getPlantPreset(imported.plantStyle).id);
    }
  }

  async function list() {
    const db = await ensureDb();
    const all = await getAllEntries(db);
    return all.map(cloneEntry);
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
    const existing = await getEntry(db, id);
    if (!existing) return false;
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
    return buildBackupZip(all, currentSettings);
  }

  async function importBackup(parsed, { duplicateStrategy = 'replace', applySettings = true } = {}) {
    if (!parsed || !Array.isArray(parsed.entries)) {
      throw new Error('Invalid parsed backup');
    }
    const db = await ensureDb();
    const tx = db.transaction('entries', 'readwrite');
    const store = tx.objectStore('entries');

    let added = 0;
    let replaced = 0;
    let skipped = 0;

    for (const entry of parsed.entries) {
      const existing = await store.get(entry.id);
      if (existing) {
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
    await tx.done;

    if (applySettings && parsed.settings) {
      await applyImportedSettings(parsed.settings);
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
    get,
    getByDate,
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
