import {
  MUTED_STORAGE_KEY,
  QUALITY_STORAGE_KEY,
  applyImportedSettings,
  buildBackupZip,
  extFromMime,
  safePathSegment,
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

export const NATIVE_DB_NAME = 'memory-jar';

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
  let fileSeq = 0;

  function makePhotoPath(entryId, photoId, ext) {
    fileSeq += 1;
    const rand = typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 8);
    const token = `${Date.now().toString(36)}${fileSeq.toString(36)}${rand}`;
    const relPath = `images/${safePathSegment(entryId, 'item')}-${safePathSegment(photoId, 'item')}-${token}.${ext}`;
    assertRelativePath(relPath);
    return relPath;
  }

  async function withTransaction(fn) {
    await sqliteConn.beginTransaction();
    let inTx = true;
    try {
      const result = await fn();
      await sqliteConn.commitTransaction();
      inTx = false;
      return result;
    } catch (err) {
      if (inTx) {
        try {
          await sqliteConn.rollbackTransaction();
        } catch {
          // Preserve the original error if rollback also fails.
        }
      }
      throw err;
    }
  }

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

      await sqliteConn.execute(`PRAGMA foreign_keys = ON;`, false);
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
        await withTransaction(async () => {
          for (const stmt of migration.statements) {
            await sqliteConn.execute(stmt, false);
          }
          await sqliteConn.run(
            `INSERT INTO schema_migrations (version, applied_at) VALUES (?, ?);`,
            [migration.version, Date.now()],
            false,
          );
        });
      }
    })().catch((err) => {
      initPromise = null;
      throw err;
    });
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

  function rowToEntryMeta(row) {
    return {
      id: row.id,
      dateKey: row.date_key,
      createdAt: Number(row.created_at) || 0,
      sealedAt: row.sealed_at === null || row.sealed_at === undefined ? null : Number(row.sealed_at),
      text: row.text ?? '',
      style: parseJsonOrNull(row.style),
      rest: parseJsonOrNull(row.rest_json),
      photoCount: Number(row.photo_count) || 0,
    };
  }

  function groupImagesByEntry(imgRows) {
    const byEntry = new Map();
    for (const img of imgRows ?? []) {
      let bucket = byEntry.get(img.entry_id);
      if (!bucket) {
        bucket = [];
        byEntry.set(img.entry_id, bucket);
      }
      bucket.push(img);
    }
    return byEntry;
  }

  async function hydrateEntry(row, imgRows) {
    const photos = [];
    for (const img of imgRows ?? []) {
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

  async function prepareEntryWrite(entry, writtenNewPaths) {
    if (!entry || !entry.id) throw new Error('Invalid entry');

    const photos = Array.isArray(entry.photos) ? entry.photos : [];
    const preparedImages = [];
    const returnedPhotos = [];

    for (let i = 0; i < photos.length; i++) {
      const p = photos[i];
      if (!p?.blob) continue;
      const photoId = (typeof p.id === 'string' && p.id) ? p.id : `${entry.id}-photo-${i}`;
      const mime = (typeof p.mime === 'string' && p.mime.startsWith('image/'))
        ? p.mime
        : (p.blob.type && p.blob.type.startsWith('image/') ? p.blob.type : 'image/jpeg');
      const ext = extFromMime(mime);
      const relPath = makePhotoPath(entry.id, photoId, ext);

      const data = await blobToBase64(p.blob);
      await fsPlugin.writeFile({
        path: relPath,
        data,
        directory: dataDir,
        recursive: true,
      });
      writtenNewPaths.push(relPath);

      const width = Number(p.width) || 0;
      const height = Number(p.height) || 0;
      const x = typeof p.x === 'number' ? p.x : null;
      const y = typeof p.y === 'number' ? p.y : null;
      const scale = typeof p.scale === 'number' ? p.scale : null;
      const rot = typeof p.rot === 'number' ? p.rot : null;
      const z = typeof p.z === 'number' ? Math.round(p.z) : i;
      const rawLayoutJson = p.rawLayout ? JSON.stringify(p.rawLayout) : null;

      preparedImages.push({
        id: photoId,
        entry_id: entry.id,
        path: relPath,
        mime,
        width,
        height,
        x,
        y,
        scale,
        rot,
        z,
        raw_layout_json: rawLayoutJson,
      });

      /** @type {any} */
      const outPhoto = { id: photoId, blob: p.blob, mime, width, height };
      if (x !== null) outPhoto.x = x;
      if (y !== null) outPhoto.y = y;
      if (scale !== null) outPhoto.scale = scale;
      if (rot !== null) outPhoto.rot = rot;
      outPhoto.z = z;
      const rawLayout = parseJsonOrNull(rawLayoutJson);
      if (rawLayout) outPhoto.rawLayout = rawLayout;
      returnedPhotos.push(outPhoto);
    }

    const now = Date.now();
    const createdAt = typeof entry.createdAt === 'number' ? entry.createdAt : now;
    const sealedAt = entry.sealedAt ?? null;
    const text = entry.text ?? '';
    const styleJson = entry.style !== undefined && entry.style !== null ? JSON.stringify(entry.style) : null;
    const restJson = entry.rest ? JSON.stringify(entry.rest) : null;

    return {
      entryParams: [
        entry.id,
        entry.dateKey,
        createdAt,
        sealedAt,
        now,
        text,
        styleJson,
        restJson,
      ],
      entryId: entry.id,
      images: preparedImages,
      normalized: {
        id: entry.id,
        dateKey: entry.dateKey,
        createdAt,
        sealedAt: sealedAt === null ? null : Number(sealedAt),
        text,
        style: parseJsonOrNull(styleJson),
        photos: returnedPhotos,
        rest: parseJsonOrNull(restJson),
      },
    };
  }

  async function writeEntryInTx(prepared) {
    await sqliteConn.run(
      `INSERT OR REPLACE INTO entries
        (id, date_key, created_at, sealed_at, updated_at, text, style, rest_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?);`,
      prepared.entryParams,
      false,
    );

    await sqliteConn.run(`DELETE FROM images WHERE entry_id = ?;`, [prepared.entryId], false);
    for (const img of prepared.images) {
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
        false,
      );
    }
  }

  async function findUnreferencedPathsInTx(candidatePaths) {
    const unique = [...new Set(candidatePaths.filter(Boolean))];
    if (unique.length === 0) return [];
    const refRes = await sqliteConn.query(`SELECT path FROM images;`);
    const stillReferenced = new Set((refRes?.values ?? []).map((r) => r.path));
    return unique.filter((p) => !stillReferenced.has(p));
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

  async function list() {
    await ensureDb();
    const res = await sqliteConn.query(`SELECT * FROM entries ORDER BY created_at ASC;`);
    const rows = res?.values ?? [];
    if (rows.length === 0) return [];
    const imgRes = await sqliteConn.query(
      `SELECT id, entry_id, path, mime, width, height, x, y, scale, rot, z, raw_layout_json
       FROM images ORDER BY z ASC, rowid ASC;`,
    );
    const byEntry = groupImagesByEntry(imgRes?.values);
    const entries = [];
    for (const row of rows) {
      entries.push(await hydrateEntry(row, byEntry.get(row.id)));
    }
    return entries;
  }

  async function listEntryMeta() {
    await ensureDb();
    const res = await sqliteConn.query(
      `SELECT e.id, e.date_key, e.created_at, e.sealed_at, e.text, e.style, e.rest_json, COUNT(i.id) AS photo_count
       FROM entries e
       LEFT JOIN images i ON i.entry_id = e.id
       GROUP BY e.id
       ORDER BY e.created_at ASC;`,
    );
    return (res?.values ?? []).map(rowToEntryMeta);
  }

  async function get(id) {
    if (!id) return null;
    await ensureDb();
    const res = await sqliteConn.query(`SELECT * FROM entries WHERE id = ?;`, [id]);
    const row = res?.values?.[0];
    if (!row) return null;
    const imgRes = await sqliteConn.query(
      `SELECT id, entry_id, path, mime, width, height, x, y, scale, rot, z, raw_layout_json
       FROM images WHERE entry_id = ? ORDER BY z ASC, rowid ASC;`,
      [row.id],
    );
    return hydrateEntry(row, imgRes?.values);
  }

  async function getByDate(dateKey) {
    await ensureDb();
    const res = await sqliteConn.query(
      `SELECT * FROM entries WHERE date_key = ? ORDER BY created_at ASC;`,
      [dateKey],
    );
    const rows = res?.values ?? [];
    if (rows.length === 0) return [];
    const imgRes = await sqliteConn.query(
      `SELECT id, entry_id, path, mime, width, height, x, y, scale, rot, z, raw_layout_json
       FROM images WHERE entry_id IN (SELECT id FROM entries WHERE date_key = ?)
       ORDER BY z ASC, rowid ASC;`,
      [dateKey],
    );
    const byEntry = groupImagesByEntry(imgRes?.values);
    const entries = [];
    for (const row of rows) {
      entries.push(await hydrateEntry(row, byEntry.get(row.id)));
    }
    return entries;
  }

  async function getByDateMeta(dateKey) {
    await ensureDb();
    const res = await sqliteConn.query(
      `SELECT e.id, e.date_key, e.created_at, e.sealed_at, e.text, e.style, e.rest_json, COUNT(i.id) AS photo_count
       FROM entries e
       LEFT JOIN images i ON i.entry_id = e.id
       WHERE e.date_key = ?
       GROUP BY e.id
       ORDER BY e.created_at ASC;`,
      [dateKey],
    );
    return (res?.values ?? []).map(rowToEntryMeta);
  }

  async function save(entry) {
    if (!entry || !entry.id) throw new Error('Invalid entry');
    await ensureDb();

    const writtenNewPaths = [];
    let prepared;
    let oldPathsToDelete = [];

    try {
      prepared = await prepareEntryWrite(entry, writtenNewPaths);
      oldPathsToDelete = await withTransaction(async () => {
        const prevImgsRes = await sqliteConn.query(
          `SELECT path FROM images WHERE entry_id = ?;`,
          [entry.id],
        );
        const prevPaths = (prevImgsRes?.values ?? []).map((r) => r.path);
        await writeEntryInTx(prepared);
        return findUnreferencedPathsInTx(prevPaths);
      });
    } catch (err) {
      for (const p of writtenNewPaths) {
        await deleteFileSafe(p);
      }
      throw err;
    }

    for (const oldPath of oldPathsToDelete) {
      await deleteFileSafe(oldPath);
    }

    return prepared.normalized;
  }

  async function remove(id) {
    if (!id) return false;
    await ensureDb();
    const oldPathsToDelete = await withTransaction(async () => {
      const existing = await sqliteConn.query(`SELECT id FROM entries WHERE id = ?;`, [id]);
      if (!existing?.values?.length) return null;

      const imgRes = await sqliteConn.query(`SELECT path FROM images WHERE entry_id = ?;`, [id]);
      const paths = (imgRes?.values ?? []).map((r) => r.path);

      await sqliteConn.run(`DELETE FROM images WHERE entry_id = ?;`, [id], false);
      await sqliteConn.run(`DELETE FROM entries WHERE id = ?;`, [id], false);
      return findUnreferencedPathsInTx(paths);
    });
    if (oldPathsToDelete === null) return false;

    for (const p of oldPathsToDelete) {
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
    const normalized = value === undefined ? null : value;
    await sqliteConn.run(
      `INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?);`,
      [key, JSON.stringify(normalized)],
    );
  }

  async function clear() {
    await ensureDb();
    const paths = await withTransaction(async () => {
      const imgRes = await sqliteConn.query(`SELECT path FROM images;`);
      const oldPaths = (imgRes?.values ?? []).map((r) => r.path);

      await sqliteConn.run(`DELETE FROM images;`, [], false);
      await sqliteConn.run(`DELETE FROM entries;`, [], false);
      await sqliteConn.run(`DELETE FROM meta;`, [], false);
      return oldPaths;
    });

    for (const p of paths) {
      await deleteFileSafe(p);
    }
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
    await ensureDb();

    const hasIncomingStats = Boolean(parsed.stats && typeof parsed.stats === 'object');
    const hasIncomingProgress = hasIncomingStats
      || (Array.isArray(parsed.unlockedIds) && parsed.unlockedIds.length > 0);
    const writtenNewPaths = [];
    const preparedWrites = [];
    let added = 0;
    let replaced = 0;
    let skipped = 0;
    let oldPathsToDelete = [];
    let unusedNewPaths = [];

    try {
      const existingRes = await sqliteConn.query(`SELECT id FROM entries;`);
      const seenIds = new Set((existingRes?.values ?? []).map((r) => r.id));

      for (const entry of parsed.entries) {
        if (!entry || !entry.id) throw new Error('Invalid entry');
        if (seenIds.has(entry.id)) {
          if (duplicateStrategy === 'skip') {
            skipped += 1;
            continue;
          }
          preparedWrites.push(await prepareEntryWrite(entry, writtenNewPaths));
          replaced += 1;
        } else {
          preparedWrites.push(await prepareEntryWrite(entry, writtenNewPaths));
          seenIds.add(entry.id);
          added += 1;
        }
      }

      if (preparedWrites.length > 0 || hasIncomingProgress) {
        const cleanup = await withTransaction(async () => {
          let txAdded = 0;
          let txReplaced = 0;
          let txSkipped = skipped;
          const replacedOldPaths = [];
          const skippedNewPaths = [];

          if (preparedWrites.length > 0) {
            const txExistingRes = await sqliteConn.query(`SELECT id FROM entries;`);
            const txSeenIds = new Set((txExistingRes?.values ?? []).map((r) => r.id));
            const allImgsRes = await sqliteConn.query(`SELECT entry_id, path FROM images;`);
            const oldPathsByEntry = new Map();
            for (const row of allImgsRes?.values ?? []) {
              let bucket = oldPathsByEntry.get(row.entry_id);
              if (!bucket) {
                bucket = [];
                oldPathsByEntry.set(row.entry_id, bucket);
              }
              bucket.push(row.path);
            }

            for (const prepared of preparedWrites) {
              if (txSeenIds.has(prepared.entryId)) {
                if (duplicateStrategy === 'skip') {
                  txSkipped += 1;
                  for (const img of prepared.images) skippedNewPaths.push(img.path);
                  continue;
                }
                replacedOldPaths.push(...(oldPathsByEntry.get(prepared.entryId) ?? []));
                await writeEntryInTx(prepared);
                oldPathsByEntry.set(prepared.entryId, prepared.images.map((i) => i.path));
                txReplaced += 1;
              } else {
                await writeEntryInTx(prepared);
                oldPathsByEntry.set(prepared.entryId, prepared.images.map((i) => i.path));
                txSeenIds.add(prepared.entryId);
                txAdded += 1;
              }
            }
          }

          if (hasIncomingProgress) {
            const metaRes = await sqliteConn.query(
              `SELECT value FROM meta WHERE key = ?;`,
              [UNLOCK_PROGRESS_META_KEY],
            );
            const rawVal = metaRes?.values?.[0]?.value;
            const currentProgress = rawVal !== undefined && rawVal !== null
              ? parseJsonOrNull(rawVal)
              : null;
            const merged = mergeUnlockProgress(currentProgress, {
              stats: hasIncomingStats ? parsed.stats : undefined,
              unlockedIds: Array.isArray(parsed.unlockedIds) ? parsed.unlockedIds : undefined,
            });
            await sqliteConn.run(
              `INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?);`,
              [UNLOCK_PROGRESS_META_KEY, JSON.stringify(merged)],
              false,
            );
          }

          return {
            added: txAdded,
            replaced: txReplaced,
            skipped: txSkipped,
            oldPathsToDelete: await findUnreferencedPathsInTx(replacedOldPaths),
            unusedNewPaths: skippedNewPaths,
          };
        });

        added = cleanup.added;
        replaced = cleanup.replaced;
        skipped = cleanup.skipped;
        oldPathsToDelete = cleanup.oldPathsToDelete;
        unusedNewPaths = cleanup.unusedNewPaths;
      }
    } catch (err) {
      for (const p of writtenNewPaths) {
        await deleteFileSafe(p);
      }
      throw err;
    }

    for (const p of unusedNewPaths) {
      await deleteFileSafe(p);
    }
    for (const p of oldPathsToDelete) {
      await deleteFileSafe(p);
    }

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
      hadStats: hasIncomingStats,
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
