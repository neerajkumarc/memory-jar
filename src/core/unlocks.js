/**
 * Single source of truth for calm, monotonic room customization unlock rules.
 *
 * Pure JS only (no DOM, no storage imports) so Node unit tests import it directly.
 * To add, tweak, or reorder unlock milestones, edit UNLOCK_RULES below —
 * no UI, storage, or 3D scene edits required.
 *
 * Rule fields:
 * - category: 'window' | 'lamp' | 'plant'
 * - id: preset id from src/core/roomPresets.js
 * - default?: true (starter item unlocked on day 1)
 * - writtenNotes?: number (lifetime sealed notes required; never decreases)
 * - returnedNotes?: number (lifetime sealed-note returns required; never decreases)
 * - hint?: string (optional custom calm unlock hint)
 *
 * Any preset without an explicit rule in UNLOCK_RULES defaults to unlocked.
 */

import {
  LAMP_PRESETS,
  PLANT_PRESETS,
  ROOM_DEFAULTS,
  WINDOW_PRESETS,
  normalizeRoomSettings,
} from './roomPresets.js';

export const UNLOCK_PROGRESS_META_KEY = 'unlockProgress';

/**
 * Build canonical cross-category unlock key.
 * @param {'window' | 'lamp' | 'plant' | string} category
 * @param {string} id
 * @returns {string}
 */
export function unlockKey(category, id) {
  return `${category}:${id}`;
}

/**
 * Editable unlock milestones for all active room presets.
 * Progress never goes backwards: once earned, unlocked keys are persisted monotonically.
 */
export const UNLOCK_RULES = Object.freeze([
  // Starter items (unlocked from day 1)
  Object.freeze({ category: 'window', id: 'golden_hour', default: true }),
  Object.freeze({ category: 'lamp', id: 'lattice', default: true }),
  Object.freeze({ category: 'plant', id: 'pothos', default: true }),

  // Windows (all 6 have thumbnails in public/assets/env/thumbs/)
  Object.freeze({ category: 'window', id: 'rainy_twilight', writtenNotes: 1 }),
  Object.freeze({ category: 'window', id: 'cherry_blossom', writtenNotes: 3 }),
  Object.freeze({ category: 'window', id: 'autumn_maple', returnedNotes: 2 }),
  Object.freeze({ category: 'window', id: 'snowy_dusk', writtenNotes: 5, returnedNotes: 2 }),
  Object.freeze({ category: 'window', id: 'starry_night', writtenNotes: 8, returnedNotes: 4 }),

  // Lamps (all 4 have thumbnails in public/assets/env/thumbs/)
  Object.freeze({ category: 'lamp', id: 'mushroom', writtenNotes: 2 }),
  Object.freeze({ category: 'lamp', id: 'cloche', returnedNotes: 1 }),
  Object.freeze({ category: 'lamp', id: 'flower', writtenNotes: 6, returnedNotes: 3 }),

  // Plants (all 3 have thumbnails in public/assets/env/thumbs/)
  Object.freeze({ category: 'plant', id: 'sakura', writtenNotes: 4 }),
  Object.freeze({ category: 'plant', id: 'lavender', returnedNotes: 3 }),

  // Unexposed built 3D variants — add thumbnails under public/assets/env/thumbs/
  // and register in roomPresets.js before uncommenting:
  // Object.freeze({ category: 'lamp', id: 'akari', writtenNotes: 10 }),       // src/env/lamps.js
  // Object.freeze({ category: 'plant', id: 'bonsai', writtenNotes: 7 }),      // src/env/plants.js
  // Object.freeze({ category: 'plant', id: 'succulents', returnedNotes: 5 }), // src/env/plants.js
]);

const PRESETS_BY_CATEGORY = Object.freeze({
  window: WINDOW_PRESETS,
  lamp: LAMP_PRESETS,
  plant: PLANT_PRESETS,
});

const LABEL_BY_KEY = new Map();
for (const [category, list] of Object.entries(PRESETS_BY_CATEGORY)) {
  for (const preset of list) {
    LABEL_BY_KEY.set(unlockKey(category, preset.id), preset.label);
  }
}

const RULE_BY_KEY = new Map(
  UNLOCK_RULES.map((rule) => [unlockKey(rule.category, rule.id), rule]),
);

function toNonNegInt(value) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return 0;
  return Math.floor(n);
}

function dedupeStrings(values) {
  if (!values) return [];
  /** @type {string[]} */
  const out = [];
  const seen = new Set();
  for (const item of values) {
    if (typeof item !== 'string' || !item || seen.has(item)) continue;
    seen.add(item);
    out.push(item);
  }
  return out;
}

/**
 * Normalize lifetime journal stats.
 * @param {any} raw
 * @returns {{ writtenNotes: number, returnedNotes: number }}
 */
export function normalizeStats(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  return {
    writtenNotes: toNonNegInt(src.writtenNotes),
    returnedNotes: toNonNegInt(src.returnedNotes),
  };
}

/**
 * Normalize persisted unlock progress record from storage meta.
 * Note: `initialized` is true iff `raw.stats.writtenNotes` was already a finite number;
 * omit `initialized` when writing back to storage.
 * @param {any} raw
 * @returns {{ stats: { writtenNotes: number, returnedNotes: number }, unlockedIds: string[], initialized: boolean }}
 */
export function normalizeUnlockProgress(raw) {
  const src = raw && typeof raw === 'object' ? raw : {};
  const initialized = Number.isFinite(src.stats?.writtenNotes);
  return {
    stats: normalizeStats(src.stats),
    unlockedIds: dedupeStrings(Array.isArray(src.unlockedIds) ? src.unlockedIds : []),
    initialized,
  };
}

/**
 * Monotonically merge two unlock progress objects (max counters, union unlockedIds).
 * Safe when either side is null or comes from an older backup without stats.
 * @param {any} current
 * @param {any} incoming
 * @returns {{ stats: { writtenNotes: number, returnedNotes: number }, unlockedIds: string[] }}
 */
export function mergeUnlockProgress(current, incoming) {
  const cur = normalizeUnlockProgress(current);
  const inc = normalizeUnlockProgress(incoming);
  return {
    stats: {
      writtenNotes: Math.max(cur.stats.writtenNotes, inc.stats.writtenNotes),
      returnedNotes: Math.max(cur.stats.returnedNotes, inc.stats.returnedNotes),
    },
    unlockedIds: dedupeStrings([...cur.unlockedIds, ...inc.unlockedIds]),
  };
}

function extractProgress(progressOrStats) {
  if (!progressOrStats || typeof progressOrStats !== 'object') {
    return { stats: { writtenNotes: 0, returnedNotes: 0 }, unlockedSet: new Set() };
  }
  const hasNestedStats = progressOrStats.stats && typeof progressOrStats.stats === 'object';
  const stats = normalizeStats(hasNestedStats ? progressOrStats.stats : progressOrStats);
  const unlockedSet = new Set(
    Array.isArray(progressOrStats.unlockedIds)
      ? dedupeStrings(progressOrStats.unlockedIds)
      : [],
  );
  return { stats, unlockedSet };
}

/**
 * Look up the unlock rule for a category/id pair, or null if none is defined.
 * @param {string} category
 * @param {string} id
 */
export function getRule(category, id) {
  return RULE_BY_KEY.get(unlockKey(category, id)) ?? null;
}

/**
 * Whether a preset is unlocked given current stats and/or persisted unlockedIds.
 * Missing rules safely default to unlocked; persisted unlockedIds never re-lock.
 * @param {string} category
 * @param {string} id
 * @param {any} progressOrStats
 * @returns {boolean}
 */
export function isUnlocked(category, id, progressOrStats) {
  const key = unlockKey(category, id);
  const rule = RULE_BY_KEY.get(key);
  if (!rule || rule.default === true) return true;

  const { stats, unlockedSet } = extractProgress(progressOrStats);
  if (unlockedSet.has(key)) return true;

  const reqWritten = toNonNegInt(rule.writtenNotes);
  const reqReturned = toNonNegInt(rule.returnedNotes);
  return stats.writtenNotes >= reqWritten && stats.returnedNotes >= reqReturned;
}

/**
 * Compute monotonic union of persisted unlockedIds and all currently eligible active presets.
 * @param {any} progressOrStats
 * @returns {string[]}
 */
export function computeUnlockedIds(progressOrStats) {
  const { unlockedSet } = extractProgress(progressOrStats);
  const result = new Set(unlockedSet);

  for (const [category, list] of Object.entries(PRESETS_BY_CATEGORY)) {
    for (const preset of list) {
      if (isUnlocked(category, preset.id, progressOrStats)) {
        result.add(unlockKey(category, preset.id));
      }
    }
  }
  return Array.from(result);
}

/**
 * Return canonical keys newly present in nextUnlockedIds vs prevUnlockedIds.
 * @param {Iterable<string>} prevUnlockedIds
 * @param {Iterable<string>} nextUnlockedIds
 * @returns {string[]}
 */
export function diffNewlyUnlocked(prevUnlockedIds, nextUnlockedIds) {
  const prev = new Set(prevUnlockedIds ?? []);
  const out = [];
  const seen = new Set();
  for (const key of nextUnlockedIds ?? []) {
    if (typeof key !== 'string' || !key || prev.has(key) || seen.has(key)) continue;
    seen.add(key);
    out.push(key);
  }
  return out;
}

/**
 * Short requirement pill text for a locked preset (empty string for default/unlocked-by-default).
 * @param {string} category
 * @param {string} id
 * @returns {string}
 */
export function getRequirementLabel(category, id) {
  const rule = getRule(category, id);
  if (!rule || rule.default === true) return '';
  const reqWritten = toNonNegInt(rule.writtenNotes);
  const reqReturned = toNonNegInt(rule.returnedNotes);
  const parts = [];
  if (reqWritten > 0) parts.push(`${reqWritten} ${reqWritten === 1 ? 'note' : 'notes'}`);
  if (reqReturned > 0) parts.push(`${reqReturned} ${reqReturned === 1 ? 'return' : 'returns'}`);
  return parts.join(' · ');
}

/**
 * Calm remaining-progress hint for a locked preset (empty string once unlocked).
 * @param {string} category
 * @param {string} id
 * @param {any} progressOrStats
 * @returns {string}
 */
export function getUnlockHint(category, id, progressOrStats) {
  if (isUnlocked(category, id, progressOrStats)) return '';
  const rule = getRule(category, id);
  if (!rule) return '';
  if (typeof rule.hint === 'string' && rule.hint.trim()) {
    return rule.hint.trim();
  }

  const { stats } = extractProgress(progressOrStats);
  const remWritten = Math.max(0, toNonNegInt(rule.writtenNotes) - stats.writtenNotes);
  const remReturned = Math.max(0, toNonNegInt(rule.returnedNotes) - stats.returnedNotes);
  const label = LABEL_BY_KEY.get(unlockKey(category, id)) ?? id;

  if (remWritten > 0 && remReturned > 0) {
    return `Write ${remWritten} more ${remWritten === 1 ? 'note' : 'notes'} & revisit ${remReturned} more to unlock ${label}`;
  }
  if (remWritten > 0) {
    return `Write ${remWritten} more ${remWritten === 1 ? 'note' : 'notes'} to unlock ${label}`;
  }
  if (remReturned > 0) {
    return `Revisit ${remReturned} more ${remReturned === 1 ? 'note' : 'notes'} to unlock ${label}`;
  }
  return '';
}

/**
 * Build per-category Sets of unlocked preset IDs (ready for environment.prewarmVariants).
 * @param {any} progressOrStats
 * @returns {{ window: Set<string>, lamp: Set<string>, plant: Set<string> }}
 */
export function getUnlockedIdSets(progressOrStats) {
  const windowSet = new Set();
  const lampSet = new Set();
  const plantSet = new Set();
  for (const preset of WINDOW_PRESETS) {
    if (isUnlocked('window', preset.id, progressOrStats)) windowSet.add(preset.id);
  }
  for (const preset of LAMP_PRESETS) {
    if (isUnlocked('lamp', preset.id, progressOrStats)) lampSet.add(preset.id);
  }
  for (const preset of PLANT_PRESETS) {
    if (isUnlocked('plant', preset.id, progressOrStats)) plantSet.add(preset.id);
  }
  return { window: windowSet, lamp: lampSet, plant: plantSet };
}

/**
 * Normalize saved room preferences and fall back any locked item to ROOM_DEFAULTS.
 * @param {any} selection
 * @param {any} progressOrStats
 * @returns {{ windowTheme: string, lampStyle: string, plantStyle: string, changed: boolean }}
 */
export function validateRoomSelection(selection, progressOrStats) {
  const norm = normalizeRoomSettings(selection);
  const windowTheme = isUnlocked('window', norm.windowTheme, progressOrStats)
    ? norm.windowTheme
    : ROOM_DEFAULTS.windowTheme;
  const lampStyle = isUnlocked('lamp', norm.lampStyle, progressOrStats)
    ? norm.lampStyle
    : ROOM_DEFAULTS.lampStyle;
  const plantStyle = isUnlocked('plant', norm.plantStyle, progressOrStats)
    ? norm.plantStyle
    : ROOM_DEFAULTS.plantStyle;

  return {
    windowTheme,
    lampStyle,
    plantStyle,
    changed:
      windowTheme !== norm.windowTheme ||
      lampStyle !== norm.lampStyle ||
      plantStyle !== norm.plantStyle,
  };
}

/**
 * Format a quiet single-line unlock toast message for newly unlocked canonical keys.
 * @param {string[]} newlyUnlockedIds
 * @returns {string}
 */
export function formatUnlockToast(newlyUnlockedIds) {
  const list = dedupeStrings(Array.isArray(newlyUnlockedIds) ? newlyUnlockedIds : []);
  if (list.length === 0) return '';
  if (list.length === 1) {
    const key = list[0];
    const label = LABEL_BY_KEY.get(key) ?? key.split(':').slice(1).join(':') ?? key;
    return `New room item unlocked: ${label}`;
  }
  return `${list.length} new room items unlocked`;
}
