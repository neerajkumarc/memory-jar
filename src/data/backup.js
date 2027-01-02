import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate';
import {
  WINDOW_THEME_KEY,
  LAMP_STYLE_KEY,
  PLANT_STYLE_KEY,
  getWindowPreset,
  getLampPreset,
  getPlantPreset,
} from '../core/roomPresets.js';
import { normalizeStats, normalizeUnlockProgress } from '../core/unlocks.js';

export const SCHEMA_VERSION = 2;
export const ANCHOR = 'center';
export const COORDINATE_SPACE = 'relative-0-1';
export const PAGE_ASPECT = 1480 / 2100;
export const MUTED_STORAGE_KEY = 'memory-jar:muted';
export const QUALITY_STORAGE_KEY = 'memory-jar:quality';

const DATE_KEY_RE = /^\d{4}-\d{2}-\d{2}$/;
const MIME_TO_EXT = Object.freeze({
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'image/heic': 'heic',
  'image/heif': 'heif',
});
const EXT_TO_MIME = Object.freeze({
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  heic: 'image/heic',
  heif: 'image/heif',
});

/**
 * Deterministic fallback placement when coordinates are missing.
 * Coordinates are relative (0..1) to the A5 page sheet with center anchor.
 * @param {number} idx
 * @param {number} total
 * @returns {{ x: number, y: number, scale: number, rot: number, z: number }}
 */
export function defaultPhotoPlacement(idx, total) {
  const safeTotal = Math.max(1, Math.floor(Number(total) || 1));
  const safeIdx = Math.max(0, Math.floor(Number(idx) || 0));

  if (safeTotal === 1) {
    return { x: 0.5, y: 0.77, scale: 0.42, rot: -2.2, z: safeIdx };
  }
  if (safeTotal === 2) {
    return safeIdx === 0
      ? { x: 0.30, y: 0.78, scale: 0.34, rot: -3.0, z: safeIdx }
      : { x: 0.70, y: 0.76, scale: 0.34, rot: 2.4, z: safeIdx };
  }
  if (safeTotal === 3) {
    const slots = [
      { x: 0.22, y: 0.79, scale: 0.28, rot: -3.4 },
      { x: 0.50, y: 0.76, scale: 0.28, rot: 1.2 },
      { x: 0.78, y: 0.80, scale: 0.28, rot: 2.8 },
    ];
    return { ...(slots[safeIdx] ?? slots[0]), z: safeIdx };
  }
  const cols = 4;
  const row = Math.floor(safeIdx / cols);
  const col = safeIdx % cols;
  const inRow = row === 0 ? Math.min(cols, safeTotal) : Math.max(1, safeTotal - cols);
  const xs = inRow === 1 ? [0.5] : Array.from({ length: inRow }, (_, i) => 0.2 + (0.6 * i) / (inRow - 1));
  const y = row === 0 ? 0.69 : 0.84;
  const rot = (safeIdx % 2 === 0 ? -1 : 1) * (1.2 + (safeIdx % 3) * 0.9);
  return { x: xs[col] ?? 0.5, y, scale: 0.19, rot, z: safeIdx };
}

/**
 * Sanitize an identifier for safe use inside a zip or filesystem path segment.
 * @param {string} id
 * @param {string} [fallback]
 */
export function safePathSegment(id, fallback = 'entry') {
  return String(id || fallback)
    .replace(/[^a-zA-Z0-9_-]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || fallback;
}

/**
 * Validate a relative path inside the backup zip to block traversal.
 * @param {string} path
 */
function assertSafeZipPath(path) {
  if (typeof path !== 'string' || !path) {
    throw new Error('Backup contains an empty file path');
  }
  if (path.startsWith('/') || path.startsWith('\\') || /^[a-zA-Z]:/.test(path)) {
    throw new Error(`Backup contains an absolute path: ${path}`);
  }
  const parts = path.split(/[/\\]+/);
  if (parts.some((p) => p === '..' || p === '')) {
    throw new Error(`Backup contains an unsafe path: ${path}`);
  }
}

/**
 * Assert a numeric field is finite when present.
 * @param {any} value
 * @param {string} label
 */
function assertFiniteIfPresent(value, label) {
  if (value === undefined || value === null) return;
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new Error(`Invalid numeric value for ${label}: ${String(value)}`);
  }
}

/**
 * Infer a file extension from a MIME type.
 * @param {string} mime
 */
export function extFromMime(mime) {
  const normalized = String(mime || 'image/jpeg').toLowerCase().split(';')[0].trim();
  return MIME_TO_EXT[normalized] ?? 'jpg';
}

/**
 * Infer a MIME type from a file path extension.
 * @param {string} path
 */
function mimeFromPath(path) {
  const ext = String(path || '').split('.').pop()?.toLowerCase() ?? '';
  return EXT_TO_MIME[ext] ?? 'image/jpeg';
}

/**
 * Convert a base64 data URL into bytes and MIME type.
 * @param {string} dataUrl
 * @returns {{ bytes: Uint8Array, mime: string }}
 */
export function dataUrlToBytes(dataUrl) {
  const match = /^data:([^;,]+)?(;base64)?,(.*)$/.exec(dataUrl);
  if (!match) throw new Error('Invalid image data URL in backup');
  const mime = (match[1] || 'image/jpeg').toLowerCase();
  if (!mime.startsWith('image/')) {
    throw new Error(`Unsupported backup attachment type: ${mime}`);
  }
  const isBase64 = Boolean(match[2]);
  const raw = isBase64 ? atob(match[3]) : decodeURIComponent(match[3]);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return { bytes, mime };
}

/**
 * Read a Blob/File into a Uint8Array.
 * @param {Blob} blob
 * @returns {Promise<Uint8Array>}
 */
async function blobToBytes(blob) {
  if (typeof blob.arrayBuffer === 'function') {
    return new Uint8Array(await blob.arrayBuffer());
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(new Uint8Array(/** @type {ArrayBuffer} */ (reader.result)));
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsArrayBuffer(blob);
  });
}

/**
 * Normalize and validate a photo's layout metadata.
 * Migrates legacy pixel coordinates (> 1.5) if `paperSize` is provided; otherwise
 * keeps the original coordinates and records a warning so display can clamp safely.
 *
 * @param {any} photo
 * @param {number} index
 * @param {number} total
 * @param {{ width: number, height: number } | null} [paperSize]
 * @param {string} [entryId]
 * @returns {{
 *   id: string | null,
 *   mime: string,
 *   width: number,
 *   height: number,
 *   x: number,
 *   y: number,
 *   scale: number,
 *   rot: number,
 *   z: number,
 *   rawLayout?: { x?: number, y?: number, scale?: number, rot?: number, z?: number },
 *   warnings: string[],
 * }}
 */
export function normalizePhotoLayout(photo, index, total, paperSize = null, entryId = '') {
  const warnings = [];
  const label = entryId ? `entry ${entryId} photo ${index + 1}` : `photo ${index + 1}`;
  const def = defaultPhotoPlacement(index, total);

  assertFiniteIfPresent(photo?.width, `${label}.width`);
  assertFiniteIfPresent(photo?.height, `${label}.height`);
  assertFiniteIfPresent(photo?.x, `${label}.x`);
  assertFiniteIfPresent(photo?.y, `${label}.y`);
  assertFiniteIfPresent(photo?.scale, `${label}.scale`);
  assertFiniteIfPresent(photo?.rot, `${label}.rot`);
  assertFiniteIfPresent(photo?.rotation, `${label}.rotation`);
  assertFiniteIfPresent(photo?.z, `${label}.z`);

  let x = typeof photo?.x === 'number' ? photo.x : def.x;
  let y = typeof photo?.y === 'number' ? photo.y : def.y;
  let scale = typeof photo?.scale === 'number' ? photo.scale : def.scale;
  const rot = typeof photo?.rot === 'number'
    ? photo.rot
    : (typeof photo?.rotation === 'number' ? photo.rotation : def.rot);
  const z = typeof photo?.z === 'number' ? Math.round(photo.z) : index;
  const width = typeof photo?.width === 'number' && photo.width >= 0 ? photo.width : 0;
  const height = typeof photo?.height === 'number' && photo.height >= 0 ? photo.height : 0;
  const id = typeof photo?.id === 'string' && photo.id ? photo.id : null;
  const mime = typeof photo?.mime === 'string' && photo.mime.startsWith('image/')
    ? photo.mime
    : (photo?.blob?.type && photo.blob.type.startsWith('image/') ? photo.blob.type : 'image/jpeg');

  /** @type {{ x?: number, y?: number, scale?: number, rot?: number, z?: number } | undefined} */
  let rawLayout;

  const isLegacyPixel = Math.abs(x) > 1.5 || Math.abs(y) > 1.5;
  if (isLegacyPixel) {
    rawLayout = { x, y, scale, rot, z };
    const pw = paperSize && Number.isFinite(paperSize.width) && paperSize.width > 0 ? paperSize.width : 0;
    const ph = paperSize && Number.isFinite(paperSize.height) && paperSize.height > 0 ? paperSize.height : 0;
    if (pw > 0 && ph > 0) {
      x = x / pw;
      y = y / ph;
      if (scale > 1.5) scale = scale / pw;
    } else {
      warnings.push(
        `Legacy pixel coordinates preserved for ${label} (x=${x}, y=${y}); paper size unknown, display will clamp safely.`,
      );
    }
  }

  const out = { id, mime, width, height, x, y, scale, rot, z, warnings };
  if (rawLayout) out.rawLayout = rawLayout;
  return out;
}

/**
 * Validate a physics rest pose `{ p: [x,y,z], q: [x,y,z,w] }`.
 * @param {any} rest
 * @param {string} entryId
 */
function normalizeRest(rest, entryId) {
  if (rest === null || rest === undefined) return null;
  if (
    !rest ||
    typeof rest !== 'object' ||
    !Array.isArray(rest.p) ||
    rest.p.length !== 3 ||
    !Array.isArray(rest.q) ||
    rest.q.length !== 4
  ) {
    throw new Error(`Entry ${entryId} has an invalid rest pose`);
  }
  const p = rest.p.map((n, i) => {
    if (typeof n !== 'number' || !Number.isFinite(n)) {
      throw new Error(`Entry ${entryId} rest.p[${i}] is not a finite number`);
    }
    return n;
  });
  const q = rest.q.map((n, i) => {
    if (typeof n !== 'number' || !Number.isFinite(n)) {
      throw new Error(`Entry ${entryId} rest.q[${i}] is not a finite number`);
    }
    return n;
  });
  return { p, q };
}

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

/**
 * Clone an entry safely so callers cannot mutate cached objects unexpectedly.
 * @param {import('../core/contracts.js').Entry} entry
 * @returns {import('../core/contracts.js').Entry}
 */
export function cloneEntry(entry) {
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
 * Persist validated backup settings through a storage settings adapter.
 * @param {{ set: (key: string, value: string) => Promise<void> }} settings
 * @param {any} imported
 */
export async function applyImportedSettings(settings, imported) {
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

/**
 * Normalize room customization keys in a backup settings map without dropping other keys.
 * @param {any} raw
 */
function sanitizeSettings(raw) {
  /** @type {Record<string, any>} */
  const out = raw && typeof raw === 'object' ? { ...raw } : {};
  if (Object.prototype.hasOwnProperty.call(out, 'windowTheme')) {
    out.windowTheme = getWindowPreset(out.windowTheme).id;
  }
  if (Object.prototype.hasOwnProperty.call(out, 'lampStyle')) {
    out.lampStyle = getLampPreset(out.lampStyle).id;
  }
  if (Object.prototype.hasOwnProperty.call(out, 'plantStyle')) {
    out.plantStyle = getPlantPreset(out.plantStyle).id;
  }
  return out;
}

/**
 * Build a versioned v2 `.zip` backup containing `data.json` and `images/*`.
 * @param {import('../core/contracts.js').Entry[]} entries
 * @param {Record<string, any>} [settings]
 * @param {{ stats?: any, unlockedIds?: string[] } | null} [progress]
 * @returns {Promise<Uint8Array>}
 */
export async function buildBackupZip(entries, settings = {}, progress = null) {
  if (!Array.isArray(entries)) {
    throw new Error('Entries must be an array');
  }

  /** @type {Record<string, Uint8Array>} */
  const files = {};
  const serializedEntries = [];

  for (const entry of entries) {
    const safeId = safePathSegment(entry.id);
    const photos = Array.isArray(entry.photos) ? entry.photos : [];
    const serializedPhotos = [];

    for (let i = 0; i < photos.length; i++) {
      const photo = photos[i];
      if (!photo?.blob) continue;

      const bytes = await blobToBytes(photo.blob);
      const mime = (photo.mime && photo.mime.startsWith('image/'))
        ? photo.mime
        : (photo.blob.type && photo.blob.type.startsWith('image/') ? photo.blob.type : 'image/jpeg');
      const ext = extFromMime(mime);
      const imagePath = `images/${safeId}-${i}.${ext}`;
      files[imagePath] = bytes;

      const normalized = normalizePhotoLayout(photo, i, photos.length, null, entry.id);
      const meta = {
        id: normalized.id ?? `${entry.id}-photo-${i}`,
        path: imagePath,
        mime: normalized.mime,
        width: normalized.width,
        height: normalized.height,
        x: normalized.x,
        y: normalized.y,
        scale: normalized.scale,
        rot: normalized.rot,
        z: normalized.z,
      };
      if (photo.rawLayout) meta.rawLayout = photo.rawLayout;
      serializedPhotos.push(meta);
    }

    serializedEntries.push({
      id: entry.id,
      dateKey: entry.dateKey,
      createdAt: entry.createdAt,
      sealedAt: entry.sealedAt ?? null,
      text: entry.text ?? '',
      style: entry.style ?? null,
      photos: serializedPhotos,
      rest: entry.rest ? { p: [...entry.rest.p], q: [...entry.rest.q] } : null,
    });
  }

  /** @type {Record<string, any>} */
  const manifest = {
    schemaVersion: SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    anchor: ANCHOR,
    coordinateSpace: COORDINATE_SPACE,
    pageAspect: PAGE_ASPECT,
    settings: sanitizeSettings(settings),
    entries: serializedEntries,
  };
  if (progress && typeof progress === 'object' && !Array.isArray(progress)) {
    const normalizedProgress = normalizeUnlockProgress(progress);
    manifest.stats = normalizedProgress.stats;
    manifest.unlockedIds = normalizedProgress.unlockedIds;
  }

  files['data.json'] = strToU8(JSON.stringify(manifest, null, 2));
  return zipSync(files, { level: 6 });
}

/**
 * Check whether a byte buffer starts with the ZIP magic header `PK\x03\x04`.
 * @param {Uint8Array} bytes
 */
function hasZipMagic(bytes) {
  return bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
}

/**
 * Validate a parsed v1 or v2 manifest and materialize Entry objects with Blobs.
 * @param {any} manifest
 * @param {Record<string, Uint8Array> | null} zipFiles
 */
function validateManifest(manifest, zipFiles) {
  if (!manifest || typeof manifest !== 'object') {
    throw new Error('Backup file is empty or unreadable');
  }

  const version = typeof manifest.schemaVersion === 'number'
    ? manifest.schemaVersion
    : manifest.version;
  if (version !== 1 && version !== SCHEMA_VERSION) {
    throw new Error(`Unsupported backup version: ${String(version)}`);
  }
  if (!Array.isArray(manifest.entries)) {
    throw new Error('Backup file is missing entries');
  }

  const paperSize = manifest.paperSize && typeof manifest.paperSize === 'object'
    ? { width: Number(manifest.paperSize.width), height: Number(manifest.paperSize.height) }
    : null;

  /** @type {string[]} */
  const warnings = [];
  /** @type {import('../core/contracts.js').Entry[]} */
  const entries = [];

  for (let idx = 0; idx < manifest.entries.length; idx++) {
    const raw = manifest.entries[idx];
    if (!raw || typeof raw !== 'object') {
      throw new Error(`Invalid entry at index ${idx}`);
    }
    if (typeof raw.id !== 'string' || !raw.id) {
      throw new Error(`Entry at index ${idx} is missing an id`);
    }
    if (typeof raw.dateKey !== 'string' || !DATE_KEY_RE.test(raw.dateKey)) {
      throw new Error(`Entry ${raw.id} has an invalid date`);
    }
    assertFiniteIfPresent(raw.createdAt, `entry ${raw.id}.createdAt`);
    assertFiniteIfPresent(raw.sealedAt, `entry ${raw.id}.sealedAt`);

    const rawPhotos = Array.isArray(raw.photos) ? raw.photos : [];
    const photos = rawPhotos.map((p, pIdx) => {
      if (!p || typeof p !== 'object') {
        throw new Error(`Entry ${raw.id} has an invalid photo at index ${pIdx}`);
      }

      /** @type {Blob} */
      let blob;
      let mime = typeof p.mime === 'string' && p.mime.startsWith('image/') ? p.mime : '';

      if (version === 2) {
        if (typeof p.path !== 'string' || !p.path) {
          throw new Error(`Entry ${raw.id} photo ${pIdx + 1} is missing a path`);
        }
        assertSafeZipPath(p.path);
        const fileBytes = zipFiles?.[p.path];
        if (!fileBytes || !(fileBytes instanceof Uint8Array)) {
          throw new Error(`Entry ${raw.id} is missing image file: ${p.path}`);
        }
        if (!mime) mime = mimeFromPath(p.path);
        if (!mime.startsWith('image/')) {
          throw new Error(`Unsupported backup attachment type: ${mime}`);
        }
        blob = new Blob([fileBytes], { type: mime });
      } else {
        if (typeof p.dataUrl !== 'string') {
          throw new Error(`Entry ${raw.id} has an invalid photo`);
        }
        const decoded = dataUrlToBytes(p.dataUrl);
        mime = decoded.mime;
        blob = new Blob([decoded.bytes], { type: mime });
      }

      const norm = normalizePhotoLayout({ ...p, mime }, pIdx, rawPhotos.length, paperSize, raw.id);
      warnings.push(...norm.warnings);

      const photoObj = {
        blob,
        mime: norm.mime,
        width: norm.width,
        height: norm.height,
        x: norm.x,
        y: norm.y,
        scale: norm.scale,
        rot: norm.rot,
        z: norm.z,
      };
      if (norm.id) photoObj.id = norm.id;
      if (norm.rawLayout || p.rawLayout) photoObj.rawLayout = norm.rawLayout ?? p.rawLayout;
      return photoObj;
    });

    entries.push({
      id: raw.id,
      dateKey: raw.dateKey,
      createdAt: typeof raw.createdAt === 'number' ? raw.createdAt : Date.now(),
      sealedAt: typeof raw.sealedAt === 'number' ? raw.sealedAt : null,
      text: typeof raw.text === 'string' ? raw.text : '',
      style: raw.style ?? null,
      photos,
      rest: normalizeRest(raw.rest, raw.id),
    });
  }

  const stats = manifest.stats && typeof manifest.stats === 'object' && !Array.isArray(manifest.stats)
    ? normalizeStats(manifest.stats)
    : null;
  const unlockedIds = Array.isArray(manifest.unlockedIds)
    ? [...new Set(manifest.unlockedIds.filter((id) => typeof id === 'string' && id.trim()).map((id) => id.trim()))]
    : null;

  return {
    schemaVersion: version,
    exportedAt: typeof manifest.exportedAt === 'string' ? manifest.exportedAt : null,
    anchor: typeof manifest.anchor === 'string' ? manifest.anchor : ANCHOR,
    coordinateSpace: typeof manifest.coordinateSpace === 'string' ? manifest.coordinateSpace : COORDINATE_SPACE,
    pageAspect: typeof manifest.pageAspect === 'number' ? manifest.pageAspect : PAGE_ASPECT,
    settings: sanitizeSettings(manifest.settings),
    stats,
    unlockedIds,
    entries,
    warnings,
  };
}

/**
 * Parse and validate a backup from a `.zip` (v2) or `.json` (legacy v1) source.
 * Accepts `File`, `Blob`, `ArrayBuffer`, `Uint8Array`, or JSON string.
 * Validates the entire archive before returning.
 *
 * @param {File | Blob | ArrayBuffer | Uint8Array | string} input
 */
export async function parseAndValidateBackup(input) {
  if (!input) throw new Error('No backup data provided');

  if (typeof input === 'string') {
    let parsed;
    try {
      parsed = JSON.parse(input);
    } catch {
      throw new Error('Selected file is not valid JSON');
    }
    return validateManifest(parsed, null);
  }

  let bytes;
  let filename = '';
  if (input instanceof Uint8Array) {
    bytes = input;
  } else if (input instanceof ArrayBuffer) {
    bytes = new Uint8Array(input);
  } else if (typeof Blob !== 'undefined' && input instanceof Blob) {
    bytes = await blobToBytes(input);
    if (typeof File !== 'undefined' && input instanceof File) {
      filename = input.name.toLowerCase();
    }
  } else {
    throw new Error('Unsupported backup input type');
  }

  if (bytes.length === 0) {
    throw new Error('Backup file is empty');
  }

  const isZip = hasZipMagic(bytes) || filename.endsWith('.zip');
  if (isZip) {
    let zipFiles;
    try {
      zipFiles = unzipSync(bytes);
    } catch {
      throw new Error('Backup zip archive is corrupted or unreadable');
    }
    for (const path of Object.keys(zipFiles)) {
      assertSafeZipPath(path);
    }
    const dataBytes = zipFiles['data.json'];
    if (!dataBytes) {
      throw new Error('Backup zip is missing data.json');
    }
    let manifest;
    try {
      manifest = JSON.parse(strFromU8(dataBytes));
    } catch {
      throw new Error('data.json inside backup zip is not valid JSON');
    }
    return validateManifest(manifest, zipFiles);
  }

  let manifest;
  try {
    manifest = JSON.parse(strFromU8(bytes));
  } catch {
    throw new Error('Selected file is not valid JSON or ZIP');
  }
  return validateManifest(manifest, null);
}
