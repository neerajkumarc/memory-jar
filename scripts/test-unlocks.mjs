import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import {
  UNLOCK_PROGRESS_META_KEY,
  UNLOCK_RULES,
  unlockKey,
  normalizeStats,
  normalizeUnlockProgress,
  mergeUnlockProgress,
  getRule,
  isUnlocked,
  computeUnlockedIds,
  diffNewlyUnlocked,
  getRequirementLabel,
  getUnlockHint,
  getUnlockedIdSets,
  validateRoomSelection,
  formatUnlockToast,
} from '../src/core/unlocks.js';

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}\n  -> ${err.message}`);
  }
}

function createMemoryStorage() {
  const entries = new Map();
  const meta = new Map();

  function clone(val) {
    if (val === undefined || val === null) return val;
    return JSON.parse(JSON.stringify(val));
  }

  function toMeta(e) {
    return {
      id: e.id,
      dateKey: e.dateKey,
      createdAt: Number(e.createdAt) || 0,
      sealedAt: e.sealedAt ?? null,
      text: e.text ?? '',
      style: e.style ?? null,
      rest: e.rest ? clone(e.rest) : null,
      photoCount: Array.isArray(e.photos) ? e.photos.length : 0,
    };
  }

  return {
    driver: 'memory',
    async init() {},
    async list() { return [...entries.values()].map(clone); },
    async listEntryMeta() {
      return [...entries.values()]
        .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0))
        .map(toMeta);
    },
    async get(id) { return entries.has(id) ? clone(entries.get(id)) : null; },
    async getByDate(dk) { return [...entries.values()].filter((e) => e.dateKey === dk).map(clone); },
    async getByDateMeta(dk) {
      return [...entries.values()]
        .filter((e) => e.dateKey === dk)
        .sort((a, b) => (Number(a.createdAt) || 0) - (Number(b.createdAt) || 0))
        .map(toMeta);
    },
    async save(entry) {
      const saved = clone(entry);
      entries.set(saved.id, saved);
      return saved;
    },
    async delete(id) { return entries.delete(id); },
    async getMeta(key) { return meta.has(key) ? clone(meta.get(key)) : null; },
    async setMeta(key, value) { meta.set(key, clone(value)); },
    async clear() { entries.clear(); meta.clear(); },
    settings: {
      async get() { return null; },
      async set() {},
      async remove() {},
      async getAll() { return {}; },
    },
    async export() { return new Uint8Array(); },
    async import() { return { added: 0, replaced: 0, skipped: 0, importedCount: 0, warnings: [], settings: {} }; },
    dispose() {},
    _entries: entries,
    _meta: meta,
  };
}

console.log('=== Unlock Rules Unit Tests (src/core/unlocks.js) ===');

await test('1. starter defaults unlocked at 0/0 while milestone items start locked', () => {
  const zero = { stats: { writtenNotes: 0, returnedNotes: 0 }, unlockedIds: [] };
  assert.equal(isUnlocked('window', 'golden_hour', zero), true);
  assert.equal(isUnlocked('lamp', 'lattice', zero), true);
  assert.equal(isUnlocked('plant', 'pothos', zero), true);
  assert.equal(getRequirementLabel('window', 'golden_hour'), '');
  assert.equal(getUnlockHint('window', 'golden_hour', zero), '');

  const defaults = new Set(['window:golden_hour', 'lamp:lattice', 'plant:pothos']);
  for (const rule of UNLOCK_RULES) {
    const key = unlockKey(rule.category, rule.id);
    if (defaults.has(key)) {
      assert.equal(isUnlocked(rule.category, rule.id, zero), true, `${key} should start unlocked`);
    } else {
      assert.equal(isUnlocked(rule.category, rule.id, zero), false, `${key} should start locked`);
    }
  }
  const sets = getUnlockedIdSets(zero);
  assert.deepEqual([...sets.window], ['golden_hour']);
  assert.deepEqual([...sets.lamp], ['lattice']);
  assert.deepEqual([...sets.plant], ['pothos']);
});

await test('2. writtenNotes boundary checks', () => {
  assert.equal(isUnlocked('window', 'rainy_twilight', { writtenNotes: 0, returnedNotes: 0 }), false);
  assert.equal(isUnlocked('window', 'rainy_twilight', { writtenNotes: 1, returnedNotes: 0 }), true);
  assert.equal(isUnlocked('lamp', 'mushroom', { writtenNotes: 1, returnedNotes: 0 }), false);
  assert.equal(isUnlocked('lamp', 'mushroom', { writtenNotes: 2, returnedNotes: 0 }), true);
  assert.equal(isUnlocked('window', 'cherry_blossom', { writtenNotes: 2, returnedNotes: 0 }), false);
  assert.equal(isUnlocked('window', 'cherry_blossom', { writtenNotes: 3, returnedNotes: 0 }), true);
  assert.equal(isUnlocked('plant', 'sakura', { writtenNotes: 3, returnedNotes: 0 }), false);
  assert.equal(isUnlocked('plant', 'sakura', { writtenNotes: 4, returnedNotes: 0 }), true);
  assert.equal(getRequirementLabel('window', 'rainy_twilight'), '1 note');
  assert.equal(getRequirementLabel('window', 'cherry_blossom'), '3 notes');
  assert.match(getUnlockHint('window', 'cherry_blossom', { writtenNotes: 1, returnedNotes: 0 }), /2 more notes/i);
});

await test('3. returnedNotes boundary checks', () => {
  assert.equal(isUnlocked('lamp', 'cloche', { writtenNotes: 0, returnedNotes: 0 }), false);
  assert.equal(isUnlocked('lamp', 'cloche', { writtenNotes: 0, returnedNotes: 1 }), true);
  assert.equal(isUnlocked('window', 'autumn_maple', { writtenNotes: 0, returnedNotes: 1 }), false);
  assert.equal(isUnlocked('window', 'autumn_maple', { writtenNotes: 0, returnedNotes: 2 }), true);
  assert.equal(isUnlocked('plant', 'lavender', { writtenNotes: 0, returnedNotes: 2 }), false);
  assert.equal(isUnlocked('plant', 'lavender', { writtenNotes: 0, returnedNotes: 3 }), true);
  assert.equal(getRequirementLabel('lamp', 'cloche'), '1 return');
  assert.equal(getRequirementLabel('window', 'autumn_maple'), '2 returns');
});

await test('4. combined writtenNotes + returnedNotes rules', () => {
  assert.equal(isUnlocked('window', 'snowy_dusk', { writtenNotes: 5, returnedNotes: 1 }), false);
  assert.equal(isUnlocked('window', 'snowy_dusk', { writtenNotes: 4, returnedNotes: 2 }), false);
  assert.equal(isUnlocked('window', 'snowy_dusk', { writtenNotes: 5, returnedNotes: 2 }), true);
  assert.equal(getRequirementLabel('window', 'snowy_dusk'), '5 notes · 2 returns');

  assert.equal(isUnlocked('lamp', 'flower', { writtenNotes: 6, returnedNotes: 2 }), false);
  assert.equal(isUnlocked('lamp', 'flower', { writtenNotes: 5, returnedNotes: 3 }), false);
  assert.equal(isUnlocked('lamp', 'flower', { writtenNotes: 6, returnedNotes: 3 }), true);

  assert.equal(isUnlocked('window', 'starry_night', { writtenNotes: 8, returnedNotes: 3 }), false);
  assert.equal(isUnlocked('window', 'starry_night', { writtenNotes: 7, returnedNotes: 4 }), false);
  assert.equal(isUnlocked('window', 'starry_night', { writtenNotes: 8, returnedNotes: 4 }), true);
});

await test('5. diffNewlyUnlocked and formatUnlockToast', () => {
  const prev = ['window:golden_hour', 'lamp:lattice', 'plant:pothos'];
  const next = [...prev, 'window:rainy_twilight', 'window:rainy_twilight', 'lamp:cloche'];
  assert.deepEqual(diffNewlyUnlocked(prev, next), ['window:rainy_twilight', 'lamp:cloche']);
  assert.deepEqual(diffNewlyUnlocked(next, prev), []);
  assert.equal(formatUnlockToast([]), '');
  assert.match(formatUnlockToast(['window:cherry_blossom']), /Cherry Blossom/i);
  assert.match(formatUnlockToast(['window:rainy_twilight', 'lamp:cloche']), /2 new room items unlocked/i);
});

await test('6. monotonicity: persisted unlockedIds never re-lock if stats are lower', () => {
  const state = {
    stats: { writtenNotes: 0, returnedNotes: 0 },
    unlockedIds: ['window:starry_night', 'lamp:flower'],
  };
  assert.equal(isUnlocked('window', 'starry_night', state), true);
  assert.equal(isUnlocked('lamp', 'flower', state), true);
  const computed = computeUnlockedIds(state);
  assert.ok(computed.includes('window:starry_night'));
  assert.ok(computed.includes('lamp:flower'));
  assert.equal(getUnlockHint('window', 'starry_night', state), '');
});

await test('10. mergeUnlockProgress uses Math.max + set union and handles older backup without stats', () => {
  const cur = {
    stats: { writtenNotes: 5, returnedNotes: 1 },
    unlockedIds: ['window:rainy_twilight', 'plant:sakura'],
  };
  const inc = {
    stats: { writtenNotes: 2, returnedNotes: 4 },
    unlockedIds: ['window:rainy_twilight', 'lamp:cloche'],
  };
  assert.deepEqual(mergeUnlockProgress(cur, inc), {
    stats: { writtenNotes: 5, returnedNotes: 4 },
    unlockedIds: ['window:rainy_twilight', 'plant:sakura', 'lamp:cloche'],
  });

  // Older backup missing stats/unlockedIds
  assert.deepEqual(mergeUnlockProgress(cur, null), {
    stats: { writtenNotes: 5, returnedNotes: 1 },
    unlockedIds: ['window:rainy_twilight', 'plant:sakura'],
  });

  // Normalization edge cases
  assert.deepEqual(normalizeStats({ writtenNotes: -3, returnedNotes: 2.9 }), { writtenNotes: 0, returnedNotes: 2 });
  assert.equal(normalizeUnlockProgress(null).initialized, false);
  assert.equal(normalizeUnlockProgress({ stats: { writtenNotes: 0, returnedNotes: 0 }, unlockedIds: [] }).initialized, true);
});

await test('11. unknown rule defaults to unlocked and locked/invalid saved selection falls back cleanly', () => {
  const zero = { stats: { writtenNotes: 0, returnedNotes: 0 }, unlockedIds: [] };
  assert.equal(getRule('window', 'future_unlisted_preset'), null);
  assert.equal(isUnlocked('window', 'future_unlisted_preset', zero), true);

  const lockedSel = validateRoomSelection(
    { windowTheme: 'starry_night', lampStyle: 'flower', plantStyle: 'lavender' },
    zero,
  );
  assert.deepEqual(lockedSel, {
    windowTheme: 'golden_hour',
    lampStyle: 'lattice',
    plantStyle: 'pothos',
    changed: true,
  });

  const invalidSel = validateRoomSelection(
    { windowTheme: 'nonexistent', lampStyle: 'bad', plantStyle: 42 },
    zero,
  );
  assert.deepEqual(invalidSel, {
    windowTheme: 'golden_hour',
    lampStyle: 'lattice',
    plantStyle: 'pothos',
    changed: false,
  });

  const unlockedSel = validateRoomSelection(
    { windowTheme: 'rainy_twilight', lampStyle: 'lattice', plantStyle: 'pothos' },
    { stats: { writtenNotes: 1, returnedNotes: 0 }, unlockedIds: [] },
  );
  assert.deepEqual(unlockedSel, {
    windowTheme: 'rainy_twilight',
    lampStyle: 'lattice',
    plantStyle: 'pothos',
    changed: false,
  });
});

// Wire createJournal to an in-memory mock storage to test cases 7, 8, and 9
const memStorage = createMemoryStorage();
const storageUrl = pathToFileURL(path.resolve('src/data/storage.js')).href;
globalThis.__mjUnlockTestStorage = memStorage;
registerHooks({
  load(url, context, nextLoad) {
    if (url === storageUrl) {
      return {
        format: 'module',
        shortCircuit: true,
        source: 'export const isNative = () => false; export const getStorage = () => globalThis.__mjUnlockTestStorage;',
      };
    }
    return nextLoad(url, context);
  },
});

const { createJournal } = await import('../src/data/journal.js');

await test('9. backfill initializes once from existing sealed count and floorWritten handles older backups', async () => {
  await memStorage.clear();
  for (let i = 1; i <= 3; i++) {
    await memStorage.save({
      id: `old-${i}`,
      dateKey: `2026-12-0${i}`,
      createdAt: i * 100,
      sealedAt: i * 100 + 10,
      text: `Existing ${i}`,
      photos: [],
      rest: null,
    });
  }
  const j = createJournal({ dateKey: '2026-12-25' });
  await j.init();
  const synced = await j.syncUnlocks();
  assert.deepEqual(synced.stats, { writtenNotes: 3, returnedNotes: 0 });
  assert.ok(synced.unlockedIds.includes('window:rainy_twilight'));
  assert.ok(synced.unlockedIds.includes('lamp:mushroom'));
  assert.ok(synced.unlockedIds.includes('window:cherry_blossom'));
  assert.equal(synced.newlyUnlocked.includes('window:golden_hour'), false, 'defaults must not toast as newly unlocked');

  // Re-initializing at explicit 0 should NOT auto-backfill on normal syncUnlocks()
  await memStorage.setMeta(UNLOCK_PROGRESS_META_KEY, {
    stats: { writtenNotes: 0, returnedNotes: 0 },
    unlockedIds: ['window:golden_hour', 'lamp:lattice', 'plant:pothos'],
  });
  const noFloor = await j.syncUnlocks(5);
  assert.equal(noFloor.stats.writtenNotes, 0);

  // Older backup import calls floorWritten: true -> raises floor to sealed count
  const floored = await j.syncUnlocks(5, { floorWritten: true });
  assert.equal(floored.stats.writtenNotes, 5);
  assert.ok(floored.unlockedIds.includes('plant:sakura'));
});

await test('7 & 8. seal increments once, updateSealedToday never double-counts, forget never decrements', async () => {
  await memStorage.clear();
  const j = createJournal({ dateKey: '2026-12-25' });
  await j.init();
  await j.syncUnlocks(0);

  const draft = await j.getDraft('2026-12-25');
  draft.text = 'First real note';
  await j.saveDraft(draft);
  const sealed = await j.seal(draft.id);
  const fromSeal = j.consumePendingUnlocks();
  assert.deepEqual(fromSeal, ['window:rainy_twilight']);
  assert.deepEqual(j.consumePendingUnlocks(), []);
  assert.deepEqual((await j.getUnlockState()).stats, { writtenNotes: 1, returnedNotes: 0 });

  // updateSealedToday must NOT increment writtenNotes
  await j.updateSealedToday({ ...sealed, text: 'Edited same note' });
  await j.updateSealedToday({ ...sealed, text: 'Edited again' });
  assert.deepEqual((await j.getUnlockState()).stats, { writtenNotes: 1, returnedNotes: 0 });
  assert.deepEqual(j.consumePendingUnlocks(), []);

  // recordReturn increments returnedNotes and unlocks cloche
  const ret = await j.recordReturn();
  assert.deepEqual(ret.stats, { writtenNotes: 1, returnedNotes: 1 });
  assert.deepEqual(ret.newlyUnlocked, ['lamp:cloche']);

  // forget must NOT decrement counters or remove unlockedIds
  await j.forget(sealed.id);
  const afterForget = await j.getUnlockState();
  assert.deepEqual(afterForget.stats, { writtenNotes: 1, returnedNotes: 1 });
  assert.ok(afterForget.unlockedIds.includes('window:rainy_twilight'));
  assert.ok(afterForget.unlockedIds.includes('lamp:cloche'));
});

delete globalThis.__mjUnlockTestStorage;
console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
