import { EVENTS } from '../core/contracts.js';
import { todayKey as resolveTodayKey } from '../core/debug.js';
import { DB_NAME, SEED_DB_NAME } from './db.js';
import { getStorage } from './storage.js';
import { parseAndValidateBackup } from './backup.js';

/** @typedef {import('../core/contracts.js').Entry} Entry */
/** @typedef {import('../core/contracts.js').Rest} Rest */

const SEED_SNIPPETS = [
  'Made toast a little too dark and sat by the window while the kettle cooled. The street stayed quiet until nine.',
  'Walked the long way back through the park. Three crows argued over a dry leaf on the bench.',
  'Found an old tram ticket tucked inside the coat pocket from last winter. Kept it right where it was.',
  'Rain tapped steadily against the kitchen glass all afternoon. Soup turned out better without checking the recipe.',
  'Finished the last ten pages of the book on the porch. Did not feel like starting another one right away.',
  'Helped carry a heavy potted fig up two flights of stairs. Smelled like damp earth all evening.',
  'Tried drawing the shadows of the chairs across the floor. They moved faster than I expected.',
  'The bakery still had one cardamom bun left at four. Split it in half and saved the rest for later.',
  'Left the phone in the hallway drawer for two hours. The apartment sounded much bigger without it.',
  'Fresh sheets and the window cracked an inch. Cool air drifted straight across the foot of the bed.',
  'Spilled coffee on the tablecloth, rinsed it twice, and left the faint map-shaped mark alone.',
  'Someone down the block practiced the same three piano chords for twenty minutes and finally got the fourth.',
  'Watered the ferns and noticed a tiny curled frond tucked behind the ceramic mug.',
  'Watched the light turn amber on the opposite brick wall before fading to blue.',
  'Cooked rice with a bit of ginger and scallions. Nothing fancy, just warm and steady.',
  'Stopped at the crosswalk just to watch a dog carry a stick twice its own length.',
  'Pulled the winter blanket down from the top shelf. It smelled faintly of cedar.',
  'Replied to a letter I had been meaning to answer since October. Felt lighter as soon as I sealed the envelope.',
  'The fog hung low over the river bridge so only the top cables showed through.',
  'Mended the loose button on the grey sweater using slightly lighter thread. Good enough to wear tomorrow.',
];

/** Deterministic PRNG (mulberry32) for reproducible seeded entries. */
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generate a short random identifier. */
function shortId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID().slice(0, 8);
  }
  return Math.random().toString(36).slice(2, 10);
}

/**
 * Format a local Date object as YYYY-MM-DD.
 * @param {Date} d
 */
function formatLocalDateKey(d) {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

/**
 * Parse YYYY-MM-DD into a local Date at noon (avoids DST edges).
 * @param {string} dk
 */
function parseLocalDateKey(dk) {
  const [y, m, d] = dk.split('-').map(Number);
  return new Date(y, m - 1, d, 12, 0, 0, 0);
}

/**
 * Compute a random unit quaternion representing yaw/tilt for resting folded notes.
 * @param {() => number} rand
 * @returns {number[]}
 */
function randomTiltQuaternion(rand) {
  const yaw = rand() * Math.PI * 2;
  const pitch = (rand() - 0.5) * 0.65;
  const roll = (rand() - 0.5) * 0.65;

  const cy = Math.cos(yaw * 0.5);
  const sy = Math.sin(yaw * 0.5);
  const cp = Math.cos(pitch * 0.5);
  const sp = Math.sin(pitch * 0.5);
  const cr = Math.cos(roll * 0.5);
  const sr = Math.sin(roll * 0.5);

  const w = cr * cp * cy + sr * sp * sy;
  const x = sr * cp * cy - cr * sp * sy;
  const y = cr * sp * cy + sr * cp * sy;
  const z = cr * cp * sy - sr * sp * cy;
  const len = Math.hypot(x, y, z, w) || 1;
  return [x / len, y / len, z / len, w / len];
}

/**
 * Build realistic seeded sealed entries spanning past days.
 * @param {number} count
 * @param {string} today
 * @returns {Entry[]}
 */
function buildSeedEntries(count, today) {
  const rand = mulberry32(count * 2654435761 + 17);
  const baseDate = parseLocalDateKey(today);
  /** @type {Entry[]} */
  const entries = [];

  for (let i = 0; i < count; i++) {
    const daysAgo = count - i; // oldest first, none on today
    const d = new Date(baseDate);
    d.setDate(d.getDate() - daysAgo);
    const dk = formatLocalDateKey(d);
    const hour = 8 + Math.floor(rand() * 13);
    const minute = Math.floor(rand() * 60);
    d.setHours(hour, minute, 0, 0);
    const createdAt = d.getTime();
    const sealedAt = createdAt + Math.floor((4 + rand() * 18) * 60 * 1000);

    // Clustered inside jar floor radius < 0.42, y in 0.22..1.05
    const angle = rand() * Math.PI * 2;
    const radius = Math.sqrt(rand()) * 0.41;
    const layer = i / Math.max(1, count - 1);
    const y = 0.22 + layer * 0.78 + (rand() - 0.5) * 0.05;
    const clampedY = Math.max(0.22, Math.min(1.05, y));

    entries.push({
      id: `seed-${String(i + 1).padStart(3, '0')}`,
      dateKey: dk,
      createdAt,
      sealedAt,
      text: SEED_SNIPPETS[i % SEED_SNIPPETS.length],
      photos: [],
      rest: {
        p: [Math.cos(angle) * radius, clampedY, Math.sin(angle) * radius],
        q: randomTiltQuaternion(rand),
      },
    });
  }

  return entries;
}

/**
 * Convert a Blob to a base64 data URL.
 * @param {Blob} blob
 * @returns {Promise<string>}
 */
function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Convert a base64 data URL back into a Blob.
 * @param {string} dataUrl
 * @returns {Blob}
 */
function dataUrlToBlob(dataUrl) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/.exec(dataUrl);
  if (!match) throw new Error('Invalid image data URL in backup');
  const mime = match[1] || 'image/jpeg';
  if (!mime.startsWith('image/')) throw new Error(`Unsupported backup attachment type: ${mime}`);
  const isBase64 = Boolean(match[2]);
  const raw = isBase64 ? atob(match[3]) : decodeURIComponent(match[3]);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/**
 * Pick a uniformly random integer in [0, max).
 * @param {number} max
 */
function randomIndex(max) {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] % max;
  }
  return Math.floor(Math.random() * max);
}

/**
 * Clone an entry safely so callers cannot mutate cached objects unexpectedly.
 * @param {Entry} entry
 * @returns {Entry}
 */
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
    rest: entry.rest
      ? { p: [...entry.rest.p], q: [...entry.rest.q] }
      : null,
  };
}

/**
 * Create the local-only journal store.
 * @param {{ dateKey?: string|null, seed?: number|null, bus?: any }} [opts]
 */
export function createJournal({ dateKey = null, seed = null, bus = null } = {}) {
  const isSeeded = Number.isFinite(seed) && Number(seed) > 0;
  const seedCount = isSeeded ? Math.floor(Number(seed)) : 0;
  const dbName = isSeeded ? SEED_DB_NAME : DB_NAME;

  const storage = getStorage({ dbName });
  /** @type {Promise<any> | null} */
  let initPromise = null;

  function currentTodayKey() {
    return resolveTodayKey(dateKey);
  }

  /** @returns {Promise<any>} */
  async function init() {
    if (initPromise) return initPromise;
    initPromise = (async () => {
      await storage.init();

      if (isSeeded) {
        const existingEntries = await storage.list();
        const storedSeed = await storage.getMeta('seedCount');
        if (existingEntries.length === 0 || storedSeed !== seedCount) {
          await storage.clear();
          const fakeEntries = buildSeedEntries(seedCount, currentTodayKey());
          for (const entry of fakeEntries) {
            await storage.save(entry);
          }
          await storage.setMeta('seedCount', seedCount);
        }
      }

      return storage;
    })();
    return initPromise;
  }

  /** @param {string} dk @returns {Entry} */
  function createBlankDraft(dk) {
    return {
      id: `draft-${dk}-${shortId()}`,
      dateKey: dk,
      createdAt: Date.now(),
      sealedAt: null,
      text: '',
      photos: [],
      rest: null,
    };
  }

  /**
   * Return an existing unsealed draft for dateKey, or a fresh blank Entry (unsaved).
   * @param {string} dk
   * @returns {Promise<Entry>}
   */
  async function getDraft(dk) {
    await init();
    const matches = await storage.getByDate(dk);
    const draft = matches.find((e) => e.sealedAt === null);
    return draft ? cloneEntry(draft) : createBlankDraft(dk);
  }

  /**
   * Return the oldest unsealed draft if one exists, otherwise getDraft(todayKey).
   * @returns {Promise<Entry>}
   */
  async function getActiveDraft() {
    await init();
    const all = await storage.list();
    const unsealed = all
      .filter((e) => e.sealedAt === null)
      .sort((a, b) => {
        if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
        return (a.createdAt ?? 0) - (b.createdAt ?? 0);
      });
    if (unsealed.length > 0) return cloneEntry(unsealed[0]);
    return getDraft(currentTodayKey());
  }

  /**
   * Whether an unsealed draft currently exists in the DB (e.g. from today or an earlier day).
   * @returns {Promise<Entry | null>}
   */
  async function getStoredDraft() {
    await init();
    const all = await storage.list();
    const unsealed = all
      .filter((e) => e.sealedAt === null)
      .sort((a, b) => {
        if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
        return (a.createdAt ?? 0) - (b.createdAt ?? 0);
      });
    return unsealed.length > 0 ? cloneEntry(unsealed[0]) : null;
  }

  /**
   * Whether today already has a sealed note.
   * @returns {Promise<boolean>}
   */
  async function hasSealedToday() {
    await init();
    const matches = await storage.getByDate(currentTodayKey());
    return matches.some((e) => e.sealedAt !== null);
  }

  /**
   * Return today's sealed note if one exists (editable until the day is over).
   * @returns {Promise<Entry | null>}
   */
  async function getTodaySealed() {
    await init();
    const matches = await storage.getByDate(currentTodayKey());
    const sealed = matches
      .filter((e) => e.sealedAt !== null)
      .sort((a, b) => (b.sealedAt ?? 0) - (a.sealedAt ?? 0));
    return sealed.length > 0 ? cloneEntry(sealed[0]) : null;
  }

  /**
   * Update today's already-sealed note. Refuses to edit notes from past days.
   * @param {Entry} entry
   * @returns {Promise<Entry>}
   */
  async function updateSealedToday(entry) {
    if (!entry || !entry.id) throw new Error('Invalid entry');
    const today = currentTodayKey();
    if (entry.dateKey !== today) {
      throw new Error('Only today\'s note can be edited');
    }
    await init();
    const existing = await storage.get(entry.id);
    if (!existing) {
      throw new Error(`Entry not found: ${entry.id}`);
    }
    if (existing.dateKey !== today) {
      throw new Error('Only today\'s note can be edited');
    }
    const updated = cloneEntry({
      ...existing,
      text: entry.text ?? '',
      photos: Array.isArray(entry.photos) ? entry.photos : [],
      sealedAt: existing.sealedAt ?? Date.now(),
    });
    await storage.save(updated);
    bus?.emit?.(EVENTS.DRAFT_SAVED, updated);
    return updated;
  }

  /**
   * Save an unsealed draft. Throws if the entry is already sealed.
   * @param {Entry} entry
   * @returns {Promise<Entry>}
   */
  async function saveDraft(entry) {
    if (!entry || !entry.id) throw new Error('Invalid draft entry');
    if (entry.sealedAt !== null && entry.sealedAt !== undefined) {
      throw new Error('Cannot edit a sealed note');
    }
    await init();
    const existing = await storage.get(entry.id);
    if (existing && existing.sealedAt !== null) {
      throw new Error('Cannot edit a sealed note');
    }
    const clean = cloneEntry({ ...entry, sealedAt: null });
    await storage.save(clean);
    bus?.emit?.(EVENTS.DRAFT_SAVED, clean);
    return clean;
  }

  /**
   * Seal a note via the active storage backend.
   * Silently requests persistent storage after the first seal on web.
   * @param {string} id
   * @returns {Promise<Entry>}
   */
  async function seal(id) {
    await init();
    const existing = await storage.get(id);
    if (!existing) {
      throw new Error(`Entry not found: ${id}`);
    }
    if (existing.sealedAt !== null) {
      throw new Error('Note is already sealed');
    }

    const sealed = cloneEntry({ ...existing, sealedAt: Date.now() });
    await storage.save(sealed);

    const persistMeta = await storage.getMeta('storagePersistRequested');
    if (!persistMeta) {
      await storage.setMeta('storagePersistRequested', true);
      navigator.storage?.persist?.().catch(() => {});
    }

    bus?.emit?.(EVENTS.NOTE_SEALED, sealed);
    return sealed;
  }

  /**
   * Persist physics resting position & rotation for a sealed entry.
   * @param {string} id
   * @param {Rest} rest
   * @returns {Promise<Entry | null>}
   */
  async function saveRest(id, rest) {
    if (!id || !rest) return null;
    await init();
    const existing = await storage.get(id);
    if (!existing) return null;
    const updated = cloneEntry({
      ...existing,
      rest: { p: [...rest.p], q: [...rest.q] },
    });
    await storage.save(updated);
    return updated;
  }

  /**
   * Pick uniformly at random from ALL sealed entries.
   * Never picks the same note twice in a row when 2 or more exist.
   * @returns {Promise<Entry | null>}
   */
  async function pickRandom() {
    await init();
    const all = await storage.list();
    const sealed = all.filter((e) => e.sealedAt !== null);
    if (sealed.length === 0) return null;

    const lastPickedId = await storage.getMeta('lastPickedId');
    let pool = sealed;
    if (sealed.length >= 2 && lastPickedId) {
      const filtered = sealed.filter((e) => e.id !== lastPickedId);
      if (filtered.length > 0) pool = filtered;
    }

    const chosen = pool[randomIndex(pool.length)];
    await storage.setMeta('lastPickedId', chosen.id);
    const result = cloneEntry(chosen);
    bus?.emit?.(EVENTS.NOTE_PICKED, result);
    return result;
  }

  /**
   * Delete an unsealed draft only. Refuses to delete sealed notes.
   * @param {string} id
   * @returns {Promise<boolean>}
   */
  async function discard(id) {
    if (!id) return false;
    await init();
    const existing = await storage.get(id);
    if (!existing) return false;
    if (existing.sealedAt !== null) {
      throw new Error('Cannot discard a sealed note');
    }
    return storage.delete(id);
  }

  /**
   * Permanently delete (forget) a memory by id, including its attached photos.
   * Cannot be undone.
   * @param {string} id
   * @returns {Promise<boolean>}
   */
  async function forget(id) {
    if (!id) return false;
    await init();
    const existing = await storage.get(id);
    if (!existing) return false;
    const deleted = await storage.delete(id);
    if (deleted) {
      const lastPickedId = await storage.getMeta('lastPickedId');
      if (lastPickedId === id) {
        await storage.setMeta('lastPickedId', null);
      }
      bus?.emit?.(EVENTS.NOTE_FORGOTTEN, existing);
    }
    return deleted;
  }

  /**
   * Return all sealed entries (for physics restore at boot — never rendered as a UI list).
   * @returns {Promise<Entry[]>}
   */
  async function getSealedEntries() {
    await init();
    const all = await storage.list();
    return all
      .filter((e) => e.sealedAt !== null)
      .sort((a, b) => (a.sealedAt ?? 0) - (b.sealedAt ?? 0))
      .map(cloneEntry);
  }

  /**
   * Count of sealed notes currently in the jar.
   * @returns {Promise<number>}
   */
  async function countSealed() {
    await init();
    const all = await storage.list();
    let count = 0;
    for (const e of all) {
      if (e.sealedAt !== null) count += 1;
    }
    return count;
  }

  /**
   * Serialize all entries into a JSON-safe backup object.
   * Photo blobs are encoded as base64 data URLs.
   */
  async function exportBackup() {
    await init();
    const all = await storage.list();
    const entries = await Promise.all(
      all.map(async (entry) => {
        const photos = await Promise.all(
          (entry.photos ?? []).map(async (photo) => {
            const p = {
              dataUrl: await blobToDataUrl(photo.blob),
              width: photo.width,
              height: photo.height,
            };
            if (typeof photo.x === 'number') p.x = photo.x;
            if (typeof photo.y === 'number') p.y = photo.y;
            if (typeof photo.scale === 'number') p.scale = photo.scale;
            if (typeof photo.rot === 'number') p.rot = photo.rot;
            return p;
          }),
        );
        return {
          id: entry.id,
          dateKey: entry.dateKey,
          createdAt: entry.createdAt,
          sealedAt: entry.sealedAt ?? null,
          text: entry.text ?? '',
          photos,
          rest: entry.rest ? { p: [...entry.rest.p], q: [...entry.rest.q] } : null,
        };
      }),
    );

    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      entries,
    };
  }

  /**
   * Build a versioned v2 `.zip` backup Blob containing `data.json` and `images/*`.
   * @returns {Promise<Blob>}
   */
  async function exportBackupZip() {
    await init();
    const zipBytes = await storage.export();
    return new Blob([zipBytes], { type: 'application/zip' });
  }

  /**
   * Trigger a download (web) or native share sheet (iOS/Android) of the v2 `.zip` backup archive.
   */
  async function downloadBackup() {
    const blob = await exportBackupZip();
    const filename = `memory-jar-backup-${currentTodayKey()}.zip`;
    try {
      const { shareBackupZip } = await import('../native/features.js');
      const shared = await shareBackupZip(blob, filename);
      if (shared) return;
    } catch {
      // fall through to browser download
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /**
   * Parse and validate a backup file (`.zip` v2 or legacy `.json` v1) without writing.
   * Checks which entry IDs already exist in storage.
   * @param {File | Blob | ArrayBuffer | Uint8Array | string} file
   */
  async function inspectBackupFile(file) {
    if (!file) throw new Error('No file selected');
    const parsed = await parseAndValidateBackup(file);
    await init();
    const existing = await storage.list();
    const existingIds = new Set(existing.map((e) => e.id));
    const duplicateIds = parsed.entries
      .filter((e) => existingIds.has(e.id))
      .map((e) => e.id);
    const photoCount = parsed.entries.reduce(
      (sum, e) => sum + (Array.isArray(e.photos) ? e.photos.length : 0),
      0,
    );
    return {
      parsed,
      duplicateIds,
      warnings: parsed.warnings,
      entryCount: parsed.entries.length,
      photoCount,
    };
  }

  /**
   * Write a validated backup via the active storage backend.
   * @param {any} parsed
   * @param {{ duplicateStrategy?: 'skip' | 'replace', applySettings?: boolean }} [options]
   */
  async function commitImportedBackup(parsed, { duplicateStrategy = 'replace', applySettings = true } = {}) {
    await init();
    return storage.import(parsed, { duplicateStrategy, applySettings });
  }

  /**
   * Validate and restore entries from a backup object in one transaction.
   * Supports both v1 JSON and v2 manifest objects.
   * @param {any} data
   * @param {{ duplicateStrategy?: 'skip' | 'replace', applySettings?: boolean }} [options]
   */
  async function importBackup(data, options = {}) {
    const parsed = await parseAndValidateBackup(JSON.stringify(data));
    return commitImportedBackup(parsed, options);
  }

  /**
   * Read a `.zip` or `.json` backup File, validate it, and import its entries.
   * @param {File} file
   * @param {{ duplicateStrategy?: 'skip' | 'replace', applySettings?: boolean }} [options]
   */
  async function importBackupFile(file, options = {}) {
    const { parsed } = await inspectBackupFile(file);
    return commitImportedBackup(parsed, options);
  }

  function seedInfo() {
    return isSeeded ? { seed: seedCount, dbName } : null;
  }

  function dispose() {
    storage.dispose();
    initPromise = null;
  }

  return {
    init,
    todayKey: currentTodayKey,
    getDraft,
    getActiveDraft,
    getStoredDraft,
    hasSealedToday,
    getTodaySealed,
    updateSealedToday,
    saveDraft,
    seal,
    saveRest,
    pickRandom,
    discard,
    forget,
    getSealedEntries,
    countSealed,
    exportBackup,
    exportBackupZip,
    downloadBackup,
    inspectBackupFile,
    commitImportedBackup,
    importBackup,
    importBackupFile,
    seedInfo,
    dispose,
  };
}
