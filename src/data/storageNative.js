import { buildBackupZip } from './backup.js';
import {
  WINDOW_THEME_KEY,
  LAMP_STYLE_KEY,
  PLANT_STYLE_KEY,
  getWindowPreset,
  getLampPreset,
  getPlantPreset,
} from '../core/roomPresets.js';

export const NATIVE_DB_NAME = 'memory-jar';
export const MUTED_STORAGE_KEY = 'memory-jar:muted';
export const QUALITY_STORAGE_KEY = 'memory-jar:quality';
export { WINDOW_THEME_KEY, LAMP_STYLE_KEY, PLANT_STYLE_KEY };

const MIME_TO_EXT = Object.freeze({
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
});

/** Numbered SQLite migrations (never mutate old migrations). */
const MIGRATIONS = [
  {
    version: 1,
    statements: [
      `CREATE TABLE IF NOT EXISTS entries (
        id TEXT PRIMARY KEY,
        date_key TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        sealed_at INTEGER,
        updated_at INTEGER NOT NULL,
        text TEXT NOT NULL,
        style TEXT,
        rest_json TEXT
      );`,
      `CREATE INDEX IF NOT EXISTS idx_entries_date_key ON entries (date_key);`,
      `CREATE TABLE IF NOT EXISTS images (
        id TEXT PRIMARY KEY,
        entry_id TEXT NOT NULL,
        path TEXT NOT NULL,
        mime TEXT,
        width INTEGER,
        height INTEGER,
        x REAL,
        y REAL,
        scale REAL,
        rot REAL,
        z INTEGER,
        raw_layout_json TEXT,
        FOREIGN KEY (entry_id) REFERENCES entries (id) ON DELETE CASCADE
      );`,
      `CREATE INDEX IF NOT EXISTS idx_images_entry_id ON images (entry_id);`,
      `CREATE TABLE IF NOT EXISTS meta (
        key TEXT PRIMARY KEY,
        value TEXT
      );`,
    ],
  },
];

function safeSegment(value) {
  return String(value || 'item')
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || 'item';
}

function extFromMime(mime) {
  const norm = String(mime || 'image/jpeg').toLowerCase().split(';')[0].trim();
  return MIME_TO_EXT[norm] ?? 'jpg';
}

/**
 * Enforce that only relative paths are ever stored in SQLite.
 * @param {string} relPath
 */
function assertRelativePath(relPath) {
  if (typeof relPath !== 'string' || !relPath) {
    throw new Error('Image path must be a non-empty relative path');
  }
  if (
    relPath.startsWith('/') ||
    relPath.startsWith('\\') ||
    /^[a-zA-Z]+:\/\//.test(relPath) ||
    /^[a-zA-Z]:/.test(relPath) ||
    relPath.split(/[/\\]+/).includes('..')
  ) {
    throw new Error(`Refusing to store non-relative image path: ${relPath}`);
  }
}

function bytesToBase64(bytes) {
  if (typeof Buffer !== 'undefined') {
    return Buffer.from(bytes).toString('base64');
  }
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(base64) {
  if (typeof Buffer !== 'undefined') {
    return new Uint8Array(Buffer.from(base64, 'base64'));
  }
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function blobToBase64(blob) {
  const buf = await blob.arrayBuffer();
  return bytesToBase64(new Uint8Array(buf));
}

function parseJsonOrNull(str) {
  if (!str || typeof str !== 'string') return null;
  try {
    return JSON.parse(str);
  } catch {
    return null;
  }
}

/**
 * Create the native storage implementation backed by:
 * - `@capacitor-community/sqlite` (v9)
 * - `@capacitor/filesystem` (v9, `Directory.Data`, relative paths only)
 * - `@capacitor/preferences` (v9)
 *
 * Accepts optional injected `{ sqlite, filesystem, preferences, directory }` for Node tests.
 *
 * @param {{
 *   dbName?: string,
 *   sqlite?: any,
 *   filesystem?: any,
 *   preferences?: any,
 *   directory?: string,
 * }} [opts]
 */
export function createNativeStorage(opts = {}) {
  const dbName = opts.dbName ?? NATIVE_DB_NAME;

  let sqliteConn = null;
  let fsPlugin = opts.filesystem ?? null;
  let prefsPlugin = opts.preferences ?? null;
  let dataDir = opts.directory ?? 'DATA';
  /** @type {Promise<void> | null} */
  let initPromise = null;

  async function ensurePlugins() {
    if (!fsPlugin) {
      const mod = await import('@capacitor/filesystem');
      fsPlugin = mod.Filesystem;
      dataDir = mod.Directory?.Data ?? 'DATA';
    }
    if (!prefsPlugin) {
      const mod = await import('@capacitor/preferences');
      prefsPlugin = mod.Preferences;
    }
  }

  async function ensureDb() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      await ensurePlugins();

      if (opts.sqlite) {
        sqliteConn = opts.sqlite;
      } else {
        const { CapacitorSQLite, SQLiteConnection } = await import('@capacitor-community/sqlite');
        const manager = new SQLiteConnection(CapacitorSQLite);
        const isConn = await manager.isConnection(dbName, false);
        sqliteConn = isConn?.result
          ? await manager.retrieveConnection(dbName, false)
          : await manager.createConnection(dbName, false, 'no-encryption', 1, false);
        await sqliteConn.open();
      }

      await sqliteConn.execute(`PRAGMA foreign_keys = ON;`);
      await sqliteConn.execute(
        `CREATE TABLE IF NOT EXISTS schema_migrations (
          version INTEGER PRIMARY KEY,
          applied_at INTEGER NOT NULL
        );`,
      );

      const appliedRes = await sqliteConn.query(`SELECT version FROM schema_migrations;`);
      const applied = new Set((appliedRes?.values ?? []).map((r) => Number(r.version)));

      for (const migration of MIGRATIONS) {
        if (applied.has(migration.version)) continue;
        for (const stmt of migration.statements) {
          await sqliteConn.execute(stmt);
        }
        await sqliteConn.run(
          `INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?);`,
          [migration.version, Date.now()],
        );
      }
    })();
    return initPromise;
  }

  async function init() {
    await ensureDb();
  }

  async function deleteFileSafe(relPath) {
    if (!relPath) return;
    try {
      assertRelativePath(relPath);
      await fsPlugin.deleteFile({ path: relPath, directory: dataDir });
    } catch {
      // ignore missing file during cleanup
    }
  }

  async function readPhotoBlob(relPath, mime) {
    assertRelativePath(relPath);
    const res = await fsPlugin.readFile({ path: relPath, directory: dataDir });
    const bytes = base64ToBytes(res.data);
    return new Blob([bytes], { type: mime || 'image/jpeg' });
  }

  async function rowToEntry(row) {
    const imgRes = await sqliteConn.query(
      `SELECT id, path, mime, width, height, x, y, scale, rot, z, raw_layout_json
       FROM images WHERE entry_id = ? ORDER BY z ASC, rowid ASC;`,
      [row.id],
    );
    const photos = [];
    for (const img of imgRes?.values ?? []) {
      const mime = img.mime || 'image/jpeg';
      const blob = await readPhotoBlob(img.path, mime);
      /** @type {any} */
      const p = {
        id: img.id,
        blob,
        mime,
        width: Number(img.width) || 0,
        height: Number(img.height) || 0,
      };
      if (typeof img.x === 'number') p.x = img.x;
      if (typeof img.y === 'number') p.y = img.y;
      if (typeof img.scale === 'number') p.scale = img.scale;
      if (typeof img.rot === 'number') p.rot = img.rot;
      if (typeof img.z === 'number') p.z = img.z;
      const rawLayout = parseJsonOrNull(img.raw_layout_json);
      if (rawLayout) p.rawLayout = rawLayout;
      photos.push(p);
    }

    return {
      id: row.id,
      dateKey: row.date_key,
      createdAt: Number(row.created_at) || 0,
      sealedAt: row.sealed_at === null || row.sealed_at === undefined ? null : Number(row.sealed_at),
      text: row.text ?? '',
      style: parseJsonOrNull(row.style),
      photos,
      rest: parseJsonOrNull(row.rest_json),
    };
  }

  const settings = {
    async get(key) {
      await ensurePlugins();
      const res = await prefsPlugin.get({ key });
      return res?.value ?? null;
    },
    async set(key, value) {
      await ensurePlugins();
      await prefsPlugin.set({ key, value: String(value) });
    },
    async remove(key) {
      await ensurePlugins();
      await prefsPlugin.remove({ key });
    },
    async getAll() {
      /** @type {Record<string, any>} */
      const out = {};
      const mutedRaw = await settings.get(MUTED_STORAGE_KEY);
      if (mutedRaw === '1' || mutedRaw === '0') {
        out.muted = mutedRaw === '1';
      }
      const qualityRaw = await settings.get(QUALITY_STORAGE_KEY);
      if (qualityRaw === 'auto' || qualityRaw === 'high' || qualityRaw === 'low') {
        out.quality = qualityRaw;
      }
      const windowRaw = await settings.get(WINDOW_THEME_KEY);
      if (windowRaw !== null) {
        out.windowTheme = getWindowPreset(windowRaw).id;
      }
      const lampRaw = await settings.get(LAMP_STYLE_KEY);
      if (lampRaw !== null) {
        out.lampStyle = getLampPreset(lampRaw).id;
      }
      const plantRaw = await settings.get(PLANT_STYLE_KEY);
      if (plantRaw !== null) {
        out.plantStyle = getPlantPreset(plantRaw).id;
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
    await ensureDb();
    const res = await sqliteConn.query(`SELECT * FROM entries ORDER BY created_at ASC;`);
    const rows = res?.values ?? [];
    const entries = [];
    for (const row of rows) {
      entries.push(await rowToEntry(row));
    }
    return entries;
  }

  async function get(id) {
    if (!id) return null;
    await ensureDb();
    const res = await sqliteConn.query(`SELECT * FROM entries WHERE id = ?;`, [id]);
    const row = res?.values?.[0];
    return row ? rowToEntry(row) : null;
  }

  async function getByDate(dateKey) {
    await ensureDb();
    const res = await sqliteConn.query(`SELECT * FROM entries WHERE date_key = ?;`, [dateKey]);
    const rows = res?.values ?? [];
    const entries = [];
    for (const row of rows) {
      entries.push(await rowToEntry(row));
    }
    return entries;
  }

  async function save(entry) {
    if (!entry || !entry.id) throw new Error('Invalid entry');
    await ensureDb();

    const prevImgsRes = await sqliteConn.query(
      `SELECT id, path FROM images WHERE entry_id = ?;`,
      [entry.id],
    );
    const prevPaths = new Set((prevImgsRes?.values ?? []).map((r) => r.path));
    const keptPaths = new Set();
    const writtenNewPaths = [];

    const photos = Array.isArray(entry.photos) ? entry.photos : [];
    const preparedImages = [];

    try {
      for (let i = 0; i < photos.length; i++) {
        const p = photos[i];
        if (!p?.blob) continue;
        const photoId = (typeof p.id === 'string' && p.id) ? p.id : `${entry.id}-photo-${i}`;
        const mime = (typeof p.mime === 'string' && p.mime.startsWith('image/'))
          ? p.mime
          : (p.blob.type && p.blob.type.startsWith('image/') ? p.blob.type : 'image/jpeg');
        const ext = extFromMime(mime);
        const relPath = `images/${safeSegment(entry.id)}-${safeSegment(photoId)}.${ext}`;
        assertRelativePath(relPath);

        const data = await blobToBase64(p.blob);
        await fsPlugin.writeFile({
          path: relPath,
          data,
          directory: dataDir,
          recursive: true,
        });
        keptPaths.add(relPath);
        if (!prevPaths.has(relPath)) {
          writtenNewPaths.push(relPath);
        }

        preparedImages.push({
          id: photoId,
          entry_id: entry.id,
          path: relPath,
          mime,
          width: Number(p.width) || 0,
          height: Number(p.height) || 0,
          x: typeof p.x === 'number' ? p.x : null,
          y: typeof p.y === 'number' ? p.y : null,
          scale: typeof p.scale === 'number' ? p.scale : null,
          rot: typeof p.rot === 'number' ? p.rot : null,
          z: typeof p.z === 'number' ? Math.round(p.z) : i,
          raw_layout_json: p.rawLayout ? JSON.stringify(p.rawLayout) : null,
        });
      }

      const now = Date.now();
      await sqliteConn.run(
        `INSERT OR REPLACE INTO entries
          (id, date_key, created_at, sealed_at, updated_at, text, style, rest_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          entry.id,
          entry.dateKey,
          typeof entry.createdAt === 'number' ? entry.createdAt : now,
          entry.sealedAt ?? null,
          now,
          entry.text ?? '',
          entry.style !== undefined && entry.style !== null ? JSON.stringify(entry.style) : null,
          entry.rest ? JSON.stringify(entry.rest) : null,
        ],
      );

      await sqliteConn.run(`DELETE FROM images WHERE entry_id = ?;`, [entry.id]);
      for (const img of preparedImages) {
        await sqliteConn.run(
          `INSERT INTO images
            (id, entry_id, path, mime, width, height, x, y, scale, rot, z, raw_layout_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            img.id,
            img.entry_id,
            img.path,
            img.mime,
            img.width,
            img.height,
            img.x,
            img.y,
            img.scale,
            img.rot,
            img.z,
            img.raw_layout_json,
          ],
        );
      }
    } catch (err) {
      for (const p of writtenNewPaths) {
        await deleteFileSafe(p);
      }
      throw err;
    }

    // Delete any previously stored image files that were removed from this entry.
    for (const oldPath of prevPaths) {
      if (!keptPaths.has(oldPath)) {
        await deleteFileSafe(oldPath);
      }
    }

    return get(entry.id);
  }

  async function remove(id) {
    if (!id) return false;
    await ensureDb();
    const existing = await sqliteConn.query(`SELECT id FROM entries WHERE id = ?;`, [id]);
    if (!existing?.values?.length) return false;

    const imgRes = await sqliteConn.query(`SELECT path FROM images WHERE entry_id = ?;`, [id]);
    const paths = (imgRes?.values ?? []).map((r) => r.path);

    await sqliteConn.run(`DELETE FROM images WHERE entry_id = ?;`, [id]);
    await sqliteConn.run(`DELETE FROM entries WHERE id = ?;`, [id]);

    for (const p of paths) {
      await deleteFileSafe(p);
    }
    return true;
  }

  async function getMeta(key) {
    await ensureDb();
    const res = await sqliteConn.query(`SELECT value FROM meta WHERE key = ?;`, [key]);
    const val = res?.values?.[0]?.value;
    if (val === undefined || val === null) return null;
    try {
      return JSON.parse(val);
    } catch {
      return val;
    }
  }

  async function setMeta(key, value) {
    await ensureDb();
    await sqliteConn.run(
      `INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?);`,
      [key, JSON.stringify(value)],
    );
  }

  async function clear() {
    await ensureDb();
    const imgRes = await sqliteConn.query(`SELECT path FROM images;`);
    const paths = (imgRes?.values ?? []).map((r) => r.path);

    await sqliteConn.run(`DELETE FROM images;`);
    await sqliteConn.run(`DELETE FROM entries;`);
    await sqliteConn.run(`DELETE FROM meta;`);

    for (const p of paths) {
      await deleteFileSafe(p);
    }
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
    await ensureDb();

    let added = 0;
    let replaced = 0;
    let skipped = 0;

    for (const entry of parsed.entries) {
      const existing = await sqliteConn.query(`SELECT id FROM entries WHERE id = ?;`, [entry.id]);
      if (existing?.values?.length) {
        if (duplicateStrategy === 'skip') {
          skipped += 1;
          continue;
        }
        await save(entry);
        replaced += 1;
      } else {
        await save(entry);
        added += 1;
      }
    }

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
    if (sqliteConn && !opts.sqlite) {
      sqliteConn.close?.().catch?.(() => {});
    }
    sqliteConn = null;
    initPromise = null;
  }

  return {
    driver: 'native',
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
