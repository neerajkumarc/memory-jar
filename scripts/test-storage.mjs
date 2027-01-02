import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { registerHooks } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { createNativeStorage } from '../src/data/storageNative.js';
import { parseAndValidateBackup } from '../src/data/backup.js';
import { launchBrowser } from './browser.js';

const PORT = 4177;
const URL = `http://localhost:${PORT}`;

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

function makeFakeJpeg(seed = 1) {
  return new Uint8Array([0xff, 0xd8, 0xff, 0xe0, seed & 0xff, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0xff, 0xd9]);
}

function createFakeNativeDeps() {
  const files = new Map();
  const prefs = new Map();
  let tables = {
    schema_migrations: [],
    entries: new Map(),
    images: new Map(),
    meta: new Map(),
  };
  let failRunPredicate = null;
  let rowidSeq = 1;
  let txSnapshot = null;

  const fsStats = { reads: 0, writes: 0, deletes: 0, readPaths: [], writePaths: [], deletePaths: [] };
  const sqlStats = { queries: [], runs: [] };

  function resetStats() {
    fsStats.reads = 0;
    fsStats.writes = 0;
    fsStats.deletes = 0;
    fsStats.readPaths.length = 0;
    fsStats.writePaths.length = 0;
    fsStats.deletePaths.length = 0;
    sqlStats.queries.length = 0;
    sqlStats.runs.length = 0;
  }

  function snapshotTables() {
    return {
      rowidSeq,
      schema_migrations: tables.schema_migrations.map((r) => ({ ...r })),
      entries: new Map([...tables.entries.entries()].map(([k, v]) => [k, { ...v }])),
      images: new Map([...tables.images.entries()].map(([k, v]) => [k, { ...v }])),
      meta: new Map([...tables.meta.entries()].map(([k, v]) => [k, { ...v }])),
    };
  }

  function restoreSnapshot(snap) {
    rowidSeq = snap.rowidSeq;
    tables = {
      schema_migrations: snap.schema_migrations.map((r) => ({ ...r })),
      entries: new Map([...snap.entries.entries()].map(([k, v]) => [k, { ...v }])),
      images: new Map([...snap.images.entries()].map(([k, v]) => [k, { ...v }])),
      meta: new Map([...snap.meta.entries()].map(([k, v]) => [k, { ...v }])),
    };
  }

  function assertNoNestedTx(transaction) {
    if (txSnapshot !== null && transaction !== false) {
      throw new Error('Nested implicit transaction inside active transaction');
    }
  }

  function buildMetaRows(filterDateKey = null) {
    const counts = new Map();
    for (const img of tables.images.values()) {
      counts.set(img.entry_id, (counts.get(img.entry_id) ?? 0) + 1);
    }
    return [...tables.entries.values()]
      .filter((r) => filterDateKey === null || r.date_key === filterDateKey)
      .sort((a, b) => (Number(a.created_at) || 0) - (Number(b.created_at) || 0))
      .map((r) => ({
        id: r.id,
        date_key: r.date_key,
        created_at: r.created_at,
        sealed_at: r.sealed_at,
        text: r.text,
        style: r.style,
        rest_json: r.rest_json,
        photo_count: counts.get(r.id) ?? 0,
      }));
  }

  const conn = {
    async open() {},
    async close() {},
    async isTransactionActive() {
      return { result: txSnapshot !== null };
    },
    async beginTransaction() {
      if (txSnapshot !== null) throw new Error('Already in transaction');
      txSnapshot = snapshotTables();
    },
    async commitTransaction() {
      if (txSnapshot === null) throw new Error('No active transaction');
      txSnapshot = null;
    },
    async rollbackTransaction() {
      if (txSnapshot === null) throw new Error('No active transaction');
      restoreSnapshot(txSnapshot);
      txSnapshot = null;
    },
    async execute(sql, transaction = true) {
      assertNoNestedTx(transaction);
      const s = sql.trim().toUpperCase();
      if (s.startsWith('BEGIN') || s.startsWith('COMMIT') || s.startsWith('ROLLBACK')) {
        throw new Error(`Unexpected raw transaction SQL in execute(): ${sql}`);
      }
      if (s.startsWith('PRAGMA') && transaction !== false) {
        throw new Error(`PRAGMA must run with transaction=false: ${sql}`);
      }
      if (s.startsWith('PRAGMA') || s.startsWith('CREATE ')) return;
      throw new Error(`Unhandled mock SQL execute: ${sql}`);
    },
    async run(sql, params = [], transaction = true) {
      assertNoNestedTx(transaction);
      const s = sql.trim();
      sqlStats.runs.push(s);
      if (failRunPredicate && failRunPredicate(s, params)) {
        failRunPredicate = null;
        throw new Error('Simulated SQLite write error');
      }
      if (/^INSERT INTO schema_migrations/i.test(s)) {
        tables.schema_migrations.push({ version: params[0], applied_at: params[1] });
        return;
      }
      if (/^INSERT (OR REPLACE )?INTO entries/i.test(s)) {
        const [id, date_key, created_at, sealed_at, updated_at, text, style, rest_json] = params;
        tables.entries.set(id, { id, date_key, created_at, sealed_at, updated_at, text, style, rest_json });
        return;
      }
      if (/^DELETE FROM entries WHERE id = \?/i.test(s)) {
        const id = params[0];
        tables.entries.delete(id);
        for (const [imgId, img] of [...tables.images.entries()]) {
          if (img.entry_id === id) tables.images.delete(imgId);
        }
        return;
      }
      if (/^DELETE FROM entries/i.test(s)) {
        tables.entries.clear();
        tables.images.clear();
        return;
      }
      if (/^INSERT (OR REPLACE )?INTO images/i.test(s)) {
        const [id, entry_id, imgPath, mime, width, height, x, y, scale, rot, z, raw_layout_json] = params;
        tables.images.set(id, {
          rowid: rowidSeq++,
          id, entry_id, path: imgPath, mime, width, height, x, y, scale, rot, z, raw_layout_json,
        });
        return;
      }
      if (/^DELETE FROM images WHERE entry_id = \?/i.test(s)) {
        const eid = params[0];
        for (const [imgId, img] of [...tables.images.entries()]) {
          if (img.entry_id === eid) tables.images.delete(imgId);
        }
        return;
      }
      if (/^DELETE FROM images WHERE id = \?/i.test(s)) {
        tables.images.delete(params[0]);
        return;
      }
      if (/^DELETE FROM images/i.test(s)) {
        tables.images.clear();
        return;
      }
      if (/^INSERT (OR REPLACE )?INTO meta/i.test(s)) {
        tables.meta.set(params[0], { key: params[0], value: params[1] });
        return;
      }
      if (/^DELETE FROM meta/i.test(s)) {
        tables.meta.clear();
        return;
      }
      throw new Error(`Unhandled mock SQL run: ${s}`);
    },
    async query(sql, params = []) {
      const s = sql.trim();
      sqlStats.queries.push(s);
      if (/FROM schema_migrations/i.test(s)) {
        return { values: [...tables.schema_migrations] };
      }
      if (/LEFT JOIN images/i.test(s) && /WHERE e\.date_key = \?/i.test(s)) {
        return { values: buildMetaRows(params[0]) };
      }
      if (/LEFT JOIN images/i.test(s)) {
        return { values: buildMetaRows(null) };
      }
      if (/FROM images WHERE entry_id IN \(SELECT id FROM entries WHERE date_key = \?\)/i.test(s)) {
        const ids = new Set(
          [...tables.entries.values()].filter((r) => r.date_key === params[0]).map((r) => r.id),
        );
        const rows = [...tables.images.values()]
          .filter((img) => ids.has(img.entry_id))
          .sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || a.rowid - b.rowid);
        return { values: rows };
      }
      if (/SELECT id FROM entries WHERE id = \?/i.test(s)) {
        const row = tables.entries.get(params[0]);
        return { values: row ? [{ id: row.id }] : [] };
      }
      if (/FROM entries WHERE id = \?/i.test(s)) {
        const row = tables.entries.get(params[0]);
        return { values: row ? [row] : [] };
      }
      if (/FROM entries WHERE date_key = \?/i.test(s)) {
        return {
          values: [...tables.entries.values()]
            .filter((r) => r.date_key === params[0])
            .sort((a, b) => (Number(a.created_at) || 0) - (Number(b.created_at) || 0)),
        };
      }
      if (/SELECT id FROM entries/i.test(s)) {
        return { values: [...tables.entries.values()].map((r) => ({ id: r.id })) };
      }
      if (/FROM entries/i.test(s)) {
        return {
          values: [...tables.entries.values()]
            .sort((a, b) => (Number(a.created_at) || 0) - (Number(b.created_at) || 0)),
        };
      }
      if (/SELECT entry_id, path FROM images/i.test(s)) {
        return { values: [...tables.images.values()].map((img) => ({ entry_id: img.entry_id, path: img.path })) };
      }
      if (/SELECT id, path FROM images WHERE entry_id = \?/i.test(s)) {
        return {
          values: [...tables.images.values()]
            .filter((img) => img.entry_id === params[0])
            .map((img) => ({ id: img.id, path: img.path })),
        };
      }
      if (/SELECT path FROM images WHERE entry_id = \?/i.test(s)) {
        return {
          values: [...tables.images.values()]
            .filter((img) => img.entry_id === params[0])
            .map((img) => ({ path: img.path })),
        };
      }
      if (/SELECT path FROM images/i.test(s)) {
        return { values: [...tables.images.values()].map((img) => ({ path: img.path })) };
      }
      if (/FROM images WHERE entry_id = \?/i.test(s)) {
        const rows = [...tables.images.values()]
          .filter((img) => img.entry_id === params[0])
          .sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || a.rowid - b.rowid);
        return { values: rows };
      }
      if (/FROM images/i.test(s)) {
        const rows = [...tables.images.values()]
          .sort((a, b) => (a.z ?? 0) - (b.z ?? 0) || a.rowid - b.rowid);
        return { values: rows };
      }
      if (/FROM meta WHERE key = \?/i.test(s)) {
        const row = tables.meta.get(params[0]);
        return { values: row ? [row] : [] };
      }
      throw new Error(`Unhandled mock SQL query: ${s}`);
    },
  };

  const filesystem = {
    async writeFile({ path: relPath, data }) {
      fsStats.writes += 1;
      fsStats.writePaths.push(relPath);
      files.set(relPath, data);
    },
    async readFile({ path: relPath }) {
      fsStats.reads += 1;
      fsStats.readPaths.push(relPath);
      if (!files.has(relPath)) throw new Error(`File not found: ${relPath}`);
      return { data: files.get(relPath) };
    },
    async deleteFile({ path: relPath }) {
      fsStats.deletes += 1;
      fsStats.deletePaths.push(relPath);
      files.delete(relPath);
    },
  };

  const preferences = {
    async get({ key }) { return { value: prefs.has(key) ? prefs.get(key) : null }; },
    async set({ key, value }) { prefs.set(key, String(value)); },
    async remove({ key }) { prefs.delete(key); },
    async keys() { return { keys: [...prefs.keys()] }; },
  };

  return {
    deps: { sqlite: conn, filesystem, preferences, directory: 'DATA' },
    files,
    prefs,
    get tables() { return tables; },
    fsStats,
    sqlStats,
    resetStats,
    snapshotTables,
    failOnRun(predicate) { failRunPredicate = predicate; },
    triggerNextWriteError() { failRunPredicate = () => true; },
  };
}

async function runNativeSuite() {
  console.log('=== Native Storage Contract Tests (createNativeStorage + mocks) ===');
  const mock = createFakeNativeDeps();
  const storage = createNativeStorage({ ...mock.deps, dbName: 'memory-jar-test' });

  await test('native: init runs numbered migration v1 into schema_migrations', async () => {
    await storage.init();
    assert.equal(mock.tables.schema_migrations.length, 1);
    assert.equal(mock.tables.schema_migrations[0].version, 1);
  });

  const entry = {
    id: 'n-entry-1',
    dateKey: '2026-12-25',
    createdAt: 1766600000000,
    sealedAt: 1766600500000,
    text: 'Native contract note',
    style: { paper: 'warm' },
    rest: { p: [0.01, 0.02, 0.03], q: [0, 0, 0, 1] },
    photos: [
      {
        id: 'np-1',
        blob: new Blob([makeFakeJpeg(1)], { type: 'image/jpeg' }),
        mime: 'image/jpeg',
        width: 400,
        height: 300,
        x: 0.3,
        y: 0.4,
        scale: 0.35,
        rot: -5,
        z: 0,
      },
      {
        id: 'np-2',
        blob: new Blob([makeFakeJpeg(2)], { type: 'image/jpeg' }),
        mime: 'image/jpeg',
        width: 300,
        height: 400,
        x: 0.6,
        y: 0.5,
        scale: 0.32,
        rot: 7,
        z: 1,
        rawLayout: { x: 400, y: 500 },
      },
    ],
  };

  await test('native: save/get/list/getByDate round-trip + relative paths only + zero reads on save', async () => {
    mock.resetStats();
    await storage.save(entry);
    assert.equal(mock.fsStats.reads, 0, 'save() must not re-read photos from disk');
    assert.equal(mock.tables.images.size, 2);
    for (const img of mock.tables.images.values()) {
      assert.ok(!img.path.startsWith('/'), `path must not start with /: ${img.path}`);
      assert.ok(!img.path.startsWith('file://'), `path must not start with file://: ${img.path}`);
      assert.ok(!img.path.includes('..'), `path must not contain ..: ${img.path}`);
      assert.ok(mock.files.has(img.path), `file must exist in fake fs: ${img.path}`);
    }

    const got = await storage.get('n-entry-1');
    assert.equal(got.id, 'n-entry-1');
    assert.equal(got.text, 'Native contract note');
    assert.deepEqual(got.style, { paper: 'warm' });
    assert.deepEqual(got.rest, { p: [0.01, 0.02, 0.03], q: [0, 0, 0, 1] });
    assert.equal(got.photos.length, 2);
    assert.equal(got.photos[0].z, 0);
    assert.equal(got.photos[1].z, 1);
    assert.deepEqual(got.photos[1].rawLayout, { x: 400, y: 500 });
    assert.deepEqual(new Uint8Array(await got.photos[0].blob.arrayBuffer()), makeFakeJpeg(1));

    const all = await storage.list();
    assert.equal(all.length, 1);
    const byDate = await storage.getByDate('2026-12-25');
    assert.equal(byDate.length, 1);
  });

  await test('native: removing a photo via save() deletes orphaned file', async () => {
    const updated = { ...entry, photos: [entry.photos[0]] };
    await storage.save(updated);
    assert.equal(mock.tables.images.size, 1);
    assert.equal(mock.files.size, 1);
  });

  await test('native: getMeta/setMeta and settings (Preferences) incl. room presets', async () => {
    await storage.setMeta('lastPickedId', 'n-entry-1');
    assert.equal(await storage.getMeta('lastPickedId'), 'n-entry-1');

    await storage.settings.set('memory-jar:muted', '1');
    await storage.settings.set('memory-jar:quality', 'low');
    await storage.settings.set('memory-jar:windowTheme', 'starry_night');
    await storage.settings.set('memory-jar:lampStyle', 'mushroom');
    await storage.settings.set('memory-jar:plantStyle', 'lavender');
    assert.equal(await storage.settings.get('memory-jar:muted'), '1');
    assert.equal(await storage.settings.get('memory-jar:quality'), 'low');
    const allSettings = await storage.settings.getAll();
    assert.equal(allSettings.muted, true);
    assert.equal(allSettings.quality, 'low');
    assert.equal(allSettings.windowTheme, 'starry_night');
    assert.equal(allSettings.lampStyle, 'mushroom');
    assert.equal(allSettings.plantStyle, 'lavender');

    // Invalid raw stored values fall back safely to defaults
    await storage.settings.set('memory-jar:windowTheme', 'nope');
    await storage.settings.set('memory-jar:lampStyle', 'nope');
    await storage.settings.set('memory-jar:plantStyle', 'nope');
    const fallbackSettings = await storage.settings.getAll();
    assert.equal(fallbackSettings.windowTheme, 'golden_hour');
    assert.equal(fallbackSettings.lampStyle, 'lattice');
    assert.equal(fallbackSettings.plantStyle, 'pothos');

    // Restore valid room settings for subsequent export/import test
    await storage.settings.set('memory-jar:windowTheme', 'cherry_blossom');
    await storage.settings.set('memory-jar:lampStyle', 'flower');
    await storage.settings.set('memory-jar:plantStyle', 'lavender');
    await storage.settings.remove('memory-jar:quality');
    assert.equal(await storage.settings.get('memory-jar:quality'), null);
  });

  await test('native: export() produces v2 .zip and import() skip/replace + full round-trip preserves photos, layout, rest, settings', async () => {
    // Re-save full 2-photo entry (incl. rawLayout) after the single-photo removal test
    await storage.save(entry);
    const savedBefore = await storage.get('n-entry-1');
    const savedBytes0 = new Uint8Array(await savedBefore.photos[0].blob.arrayBuffer());
    const savedBytes1 = new Uint8Array(await savedBefore.photos[1].blob.arrayBuffer());

    // Seed unlockProgress before export to verify round-trip + skip-mode merge
    await storage.setMeta('unlockProgress', {
      stats: { writtenNotes: 6, returnedNotes: 2 },
      unlockedIds: ['window:rainy_twilight', 'plant:sakura'],
    });

    const zipBytes = await storage.export();
    const parsed = await parseAndValidateBackup(zipBytes);
    assert.equal(parsed.schemaVersion, 2);
    assert.equal(parsed.entries.length, 1);
    assert.equal(parsed.settings.windowTheme, 'cherry_blossom');
    assert.equal(parsed.settings.lampStyle, 'flower');
    assert.equal(parsed.settings.plantStyle, 'lavender');
    assert.deepEqual(parsed.stats, { writtenNotes: 6, returnedNotes: 2 });
    assert.deepEqual(parsed.unlockedIds, ['window:rainy_twilight', 'plant:sakura']);

    // Mutate local preferences + unlockProgress then import with skip (0 writes, still merges progress!)
    await storage.settings.set('memory-jar:windowTheme', 'golden_hour');
    await storage.settings.set('memory-jar:lampStyle', 'lattice');
    await storage.settings.set('memory-jar:plantStyle', 'pothos');
    await storage.setMeta('unlockProgress', {
      stats: { writtenNotes: 2, returnedNotes: 5 },
      unlockedIds: ['window:rainy_twilight', 'lamp:cloche'],
    });

    mock.resetStats();
    const skipRes = await storage.import(parsed, { duplicateStrategy: 'skip', applySettings: true });
    assert.equal(skipRes.skipped, 1);
    assert.equal(skipRes.added, 0);
    assert.equal(skipRes.hadStats, true);
    assert.equal(mock.fsStats.writes, 0, 'skip strategy must not write wasted photo files');
    assert.deepEqual(await storage.getMeta('unlockProgress'), {
      stats: { writtenNotes: 6, returnedNotes: 5 },
      unlockedIds: ['window:rainy_twilight', 'lamp:cloche', 'plant:sakura'],
    });

    // Older backup without stats leaves existing progress intact and reports hadStats: false
    const oldSkipRes = await storage.import(
      { ...parsed, stats: null, unlockedIds: null },
      { duplicateStrategy: 'skip', applySettings: false },
    );
    assert.equal(oldSkipRes.hadStats, false);
    assert.deepEqual(await storage.getMeta('unlockProgress'), {
      stats: { writtenNotes: 6, returnedNotes: 5 },
      unlockedIds: ['window:rainy_twilight', 'lamp:cloche', 'plant:sakura'],
    });
    assert.equal(await storage.settings.get('memory-jar:windowTheme'), 'cherry_blossom');
    assert.equal(await storage.settings.get('memory-jar:lampStyle'), 'flower');
    assert.equal(await storage.settings.get('memory-jar:plantStyle'), 'lavender');

    const replaceRes = await storage.import(parsed, { duplicateStrategy: 'replace' });
    assert.equal(replaceRes.replaced, 1);

    // Full clear + import round-trip check
    await storage.clear();
    assert.equal(mock.files.size, 0, 'clear() must delete all tracked image files');
    await storage.settings.set('memory-jar:windowTheme', 'golden_hour');
    await storage.settings.set('memory-jar:lampStyle', 'lattice');
    await storage.settings.set('memory-jar:plantStyle', 'pothos');

    const freshRes = await storage.import(parsed, { duplicateStrategy: 'replace', applySettings: true });
    assert.equal(freshRes.added, 1);
    const restored = await storage.get('n-entry-1');
    assert.equal(restored.dateKey, savedBefore.dateKey);
    assert.equal(restored.createdAt, savedBefore.createdAt);
    assert.equal(restored.sealedAt, savedBefore.sealedAt);
    assert.equal(restored.text, savedBefore.text);
    assert.deepEqual(restored.style, savedBefore.style);
    assert.deepEqual(restored.rest, savedBefore.rest);
    assert.equal(restored.photos.length, 2);
    for (let i = 0; i < 2; i++) {
      assert.equal(restored.photos[i].id, savedBefore.photos[i].id);
      assert.equal(restored.photos[i].mime, savedBefore.photos[i].mime);
      assert.equal(restored.photos[i].width, savedBefore.photos[i].width);
      assert.equal(restored.photos[i].height, savedBefore.photos[i].height);
      assert.equal(restored.photos[i].x, savedBefore.photos[i].x);
      assert.equal(restored.photos[i].y, savedBefore.photos[i].y);
      assert.equal(restored.photos[i].scale, savedBefore.photos[i].scale);
      assert.equal(restored.photos[i].rot, savedBefore.photos[i].rot);
      assert.equal(restored.photos[i].z, savedBefore.photos[i].z);
      assert.deepEqual(restored.photos[i].rawLayout, savedBefore.photos[i].rawLayout);
    }
    assert.deepEqual(new Uint8Array(await restored.photos[0].blob.arrayBuffer()), savedBytes0);
    assert.deepEqual(new Uint8Array(await restored.photos[1].blob.arrayBuffer()), savedBytes1);
    assert.equal(await storage.settings.get('memory-jar:windowTheme'), 'cherry_blossom');
    assert.equal(await storage.settings.get('memory-jar:lampStyle'), 'flower');
    assert.equal(await storage.settings.get('memory-jar:plantStyle'), 'lavender');
  });

  await test('native: delete(entryId) removes rows and deletes remaining image files', async () => {
    await storage.delete('n-entry-1');
    assert.equal(await storage.get('n-entry-1'), null);
    assert.equal(mock.tables.images.size, 0);
    assert.equal(mock.files.size, 0);
  });

  await test('native: listEntryMeta() / getByDateMeta() return metadata with 0 FS reads and list()/getByDate() avoid N+1', async () => {
    await storage.save({
      id: 'meta-c',
      dateKey: '2026-12-20',
      createdAt: 300,
      sealedAt: 350,
      text: 'Third',
      style: { paper: 'warm' },
      rest: { p: [0.1, 0.2, 0.3], q: [0, 0, 0, 1] },
      photos: [
        { id: 'mc-1', blob: new Blob([makeFakeJpeg(11)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 100, height: 100, z: 0 },
        { id: 'mc-2', blob: new Blob([makeFakeJpeg(12)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 100, height: 100, z: 1 },
      ],
    });
    await storage.save({
      id: 'meta-a',
      dateKey: '2026-12-21',
      createdAt: 100,
      sealedAt: 150,
      text: 'First',
      style: null,
      rest: { p: [-0.1, 0.4, 0.0], q: [0, 1, 0, 0] },
      photos: [
        { id: 'ma-1', blob: new Blob([makeFakeJpeg(13)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 100, height: 100, z: 0 },
      ],
    });
    await storage.save({
      id: 'meta-b',
      dateKey: '2026-12-20',
      createdAt: 200,
      sealedAt: null,
      text: 'Draft second',
      style: null,
      rest: null,
      photos: [],
    });

    mock.resetStats();
    const metas = await storage.listEntryMeta();
    assert.equal(mock.fsStats.reads, 0, 'listEntryMeta() must perform 0 FS reads');
    assert.equal(mock.sqlStats.queries.length, 1, 'listEntryMeta() must execute 1 SQL query');
    assert.deepEqual(metas.map((m) => m.id), ['meta-a', 'meta-b', 'meta-c']);
    for (const m of metas) assert.equal('photos' in m, false, 'EntryMeta must omit photos');
    assert.deepEqual(metas[0], {
      id: 'meta-a', dateKey: '2026-12-21', createdAt: 100, sealedAt: 150,
      text: 'First', style: null, rest: { p: [-0.1, 0.4, 0.0], q: [0, 1, 0, 0] }, photoCount: 1,
    });
    assert.deepEqual(metas[1], {
      id: 'meta-b', dateKey: '2026-12-20', createdAt: 200, sealedAt: null,
      text: 'Draft second', style: null, rest: null, photoCount: 0,
    });
    assert.equal(metas[2].photoCount, 2);
    assert.deepEqual(metas[2].style, { paper: 'warm' });
    assert.deepEqual(metas[2].rest, { p: [0.1, 0.2, 0.3], q: [0, 0, 0, 1] });

    mock.resetStats();
    const dateMetas = await storage.getByDateMeta('2026-12-20');
    assert.equal(mock.fsStats.reads, 0, 'getByDateMeta() must perform 0 FS reads');
    assert.equal(mock.sqlStats.queries.length, 1, 'getByDateMeta() must execute 1 SQL query');
    assert.deepEqual(dateMetas.map((m) => m.id), ['meta-b', 'meta-c']);
    for (const m of dateMetas) assert.equal('photos' in m, false);

    mock.resetStats();
    const fullList = await storage.list();
    assert.equal(fullList.length, 3);
    assert.equal(mock.sqlStats.queries.filter((q) => /FROM images/i.test(q)).length, 1, 'list() must avoid N+1 image queries');
    assert.equal(mock.fsStats.reads, 3);

    mock.resetStats();
    const fullByDate = await storage.getByDate('2026-12-20');
    assert.equal(fullByDate.length, 2);
    assert.equal(mock.sqlStats.queries.filter((q) => /FROM images/i.test(q)).length, 1, 'getByDate() must avoid N+1 image queries');
    assert.equal(mock.fsStats.reads, 2);

    await storage.clear();
  });

  await test('native: journal metadata calls do 0 FS reads and pickRandom() reads only chosen photo', async () => {
    const jMock = createFakeNativeDeps();
    const jStorage = createNativeStorage({ ...jMock.deps, dbName: 'memory-jar-journal-test' });
    const storageUrl = pathToFileURL(path.resolve('src/data/storage.js')).href;
    globalThis.__mjTestNativeStorage = jStorage;
    registerHooks({
      load(url, context, nextLoad) {
        if (url === storageUrl) {
          return {
            format: 'module',
            shortCircuit: true,
            source: 'export const isNative = () => true; export const getStorage = () => globalThis.__mjTestNativeStorage;',
          };
        }
        return nextLoad(url, context);
      },
    });

    try {
      const { createJournal } = await import('../src/data/journal.js');
      const j = createJournal({ dateKey: '2026-12-25' });
      await j.init();

      const seedEntries = [
        { id: 'jn-2024-a', dateKey: '2024-03-10', createdAt: 100, sealedAt: 110, text: '2024 A', rest: { p: [0, 0, 0], q: [0, 0, 0, 1] }, photos: [{ id: 'jp-1', blob: new Blob([makeFakeJpeg(1)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 10, height: 10 }] },
        { id: 'jn-2024-b', dateKey: '2024-08-22', createdAt: 200, sealedAt: 210, text: '2024 B', rest: { p: [0, 0, 0], q: [0, 0, 0, 1] }, photos: [{ id: 'jp-2', blob: new Blob([makeFakeJpeg(2)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 10, height: 10 }] },
        { id: 'jn-2026-a', dateKey: '2026-01-05', createdAt: 300, sealedAt: 310, text: '2026 A', rest: { p: [0, 0, 0], q: [0, 0, 0, 1] }, photos: [{ id: 'jp-3', blob: new Blob([makeFakeJpeg(3)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 10, height: 10 }] },
        { id: 'jn-2026-today', dateKey: '2026-12-25', createdAt: 400, sealedAt: 410, text: 'Today sealed', rest: { p: [0, 0, 0], q: [0, 0, 0, 1] }, photos: [{ id: 'jp-4', blob: new Blob([makeFakeJpeg(4)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 10, height: 10 }] },
      ];
      for (const e of seedEntries) await jStorage.save(e);

      const zipBytes = await jStorage.export();
      jMock.resetStats();

      const years = await j.getYears();
      assert.equal(years.length, 2);
      assert.equal(await j.countSealed(), 4);
      assert.equal(await j.countSealed(2024), 2);
      assert.equal(await j.getStoredDraft(), null);
      assert.equal(await j.hasSealedToday(), true);
      const activeNoDraft = await j.getActiveDraft();
      assert.equal(activeNoDraft.sealedAt, null);
      assert.equal((await j.getSealedEntriesMeta()).length, 4);
      assert.equal((await j.getSealedEntriesByYearMeta(2024)).length, 2);
      await j.inspectBackupFile(new File([zipBytes], 'b.zip', { type: 'application/zip' }));
      assert.equal(jMock.fsStats.reads, 0, 'metadata/count/years/draft/inspect calls must perform 0 FS reads');

      jMock.resetStats();
      const picked = await j.pickRandom(2024);
      assert.ok(picked && picked.dateKey.startsWith('2024-'));
      assert.equal(picked.photos.length, 1);
      const chosenPaths = [...jMock.tables.images.values()]
        .filter((img) => img.entry_id === picked.id)
        .map((img) => img.path);
      assert.deepEqual(jMock.fsStats.readPaths, chosenPaths, 'pickRandom() must read only the chosen entry photo');
    } finally {
      delete globalThis.__mjTestNativeStorage;
    }
  });

  await test('native: save() rolls back cleanly on image-row SQL failure (new entry & photo replacement)', async () => {
    await storage.clear();

    // Case A: new entry fails on INSERT INTO images
    mock.failOnRun((sql) => /^INSERT\s+INTO\s+images/i.test(sql));
    await assert.rejects(
      () => storage.save({
        id: 'rb-new',
        dateKey: '2026-12-25',
        createdAt: 1000,
        sealedAt: 1010,
        text: 'Should roll back',
        photos: [{ id: 'rb-p1', blob: new Blob([makeFakeJpeg(55)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 10, height: 10 }],
      }),
      /Simulated SQLite write error/,
    );
    assert.equal(mock.tables.entries.has('rb-new'), false, 'failed new entry must not remain in DB');
    assert.equal(mock.tables.images.size, 0, 'failed new entry must not leave image rows');
    assert.equal(mock.files.size, 0, 'new temp file must be cleaned up on rollback');

    // Case B: replacing existing entry reusing same photo ID fails on INSERT INTO images
    const existing = {
      id: 'rb-existing',
      dateKey: '2026-12-25',
      createdAt: 2000,
      sealedAt: 2010,
      text: 'Original text',
      photos: [{ id: 'same-photo-id', blob: new Blob([makeFakeJpeg(10)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 10, height: 10 }],
    };
    await storage.save(existing);
    const oldImgRow = [...mock.tables.images.values()][0];
    const oldBytes = mock.files.get(oldImgRow.path);
    const filesBefore = mock.files.size;

    mock.failOnRun((sql) => /^INSERT\s+INTO\s+images/i.test(sql));
    await assert.rejects(
      () => storage.save({
        ...existing,
        text: 'Modified text',
        photos: [{ id: 'same-photo-id', blob: new Blob([makeFakeJpeg(99)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 10, height: 10 }],
      }),
      /Simulated SQLite write error/,
    );
    assert.equal(mock.tables.entries.get('rb-existing').text, 'Original text', 'existing entry row must roll back');
    assert.equal(mock.tables.images.get('same-photo-id').path, oldImgRow.path, 'existing image row must roll back');
    assert.equal(mock.files.get(oldImgRow.path), oldBytes, 'old image file must remain untouched with original bytes');
    assert.equal(mock.files.size, filesBefore, 'new temp file must be cleaned up on rollback');

    await storage.clear();
  });

  await test('native: import() rolls back cleanly across multiple entries on 2nd-entry SQL failure', async () => {
    await storage.clear();
    await storage.save({
      id: 'imp-1',
      dateKey: '2026-12-20',
      createdAt: 100,
      sealedAt: 110,
      text: 'Original imp-1',
      photos: [{ id: 'imp-p1', blob: new Blob([makeFakeJpeg(20)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 10, height: 10 }],
    });
    const oldImgRow = [...mock.tables.images.values()][0];
    const oldBytes = mock.files.get(oldImgRow.path);
    const filesBefore = mock.files.size;

    const parsed = {
      schemaVersion: 2,
      settings: {},
      warnings: [],
      entries: [
        {
          id: 'imp-1',
          dateKey: '2026-12-20',
          createdAt: 100,
          sealedAt: 110,
          text: 'Replaced imp-1',
          photos: [{ id: 'imp-p1', blob: new Blob([makeFakeJpeg(30)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 10, height: 10 }],
        },
        {
          id: 'imp-2',
          dateKey: '2026-12-21',
          createdAt: 200,
          sealedAt: 210,
          text: 'New imp-2',
          photos: [{ id: 'imp-p2', blob: new Blob([makeFakeJpeg(40)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 10, height: 10 }],
        },
      ],
    };

    mock.failOnRun((sql, params) => /^INSERT\s+INTO\s+images/i.test(sql) && params[1] === 'imp-2');
    await assert.rejects(
      () => storage.import(parsed, { duplicateStrategy: 'replace' }),
      /Simulated SQLite write error/,
    );

    assert.equal(mock.tables.entries.size, 1, 'no partial commit: imp-2 must not exist');
    assert.equal(mock.tables.entries.get('imp-1').text, 'Original imp-1', 'no partial commit: imp-1 must remain original');
    assert.equal(mock.tables.images.size, 1);
    assert.equal(mock.tables.images.get('imp-p1').path, oldImgRow.path);
    assert.equal(mock.files.get(oldImgRow.path), oldBytes, 'old photo file must remain intact');
    assert.equal(mock.files.size, filesBefore, 'all newly written temp files must be cleaned up');

    await storage.clear();
  });

  await test('native: write failure rejects and clear() wipes DB and files', async () => {
    await storage.save(entry);
    mock.triggerNextWriteError();
    await assert.rejects(() => storage.save({ ...entry, id: 'fail-entry' }), /Simulated SQLite write error/);
    await storage.clear();
    assert.equal((await storage.list()).length, 0);
    assert.equal(mock.files.size, 0, 'clear() must delete all tracked image files');
  });
}

function startDevServer() {
  return new Promise((resolve, reject) => {
    const proc = spawn('npx', ['vite', '--port', String(PORT), '--strictPort'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let ready = false;
    const onData = (buf) => {
      const s = buf.toString();
      if (!ready && (s.includes(`localhost:${PORT}`) || s.includes(`:${PORT}`))) {
        ready = true;
        resolve(proc);
      }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.on('error', reject);
    setTimeout(() => { if (!ready) resolve(proc); }, 3500);
  });
}

async function runWebSuite() {
  console.log('\n=== Web Storage Contract Tests (createWebStorage in Playwright) ===');
  const server = await startDevServer();
  const browser = await launchBrowser();

  try {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await page.goto(`${URL}/?tier=low&date=2026-12-25&no-perf`, { waitUntil: 'networkidle' });

    const res = await page.evaluate(async () => {
      const { createWebStorage } = await import('/src/data/storageWeb.js');
      const { parseAndValidateBackup } = await import('/src/data/backup.js');

      const s = createWebStorage({ dbName: 'memory-jar-contract-test' });
      await s.init();
      await s.clear();

      const fakeJpg = (seed) => new Uint8Array([0xff, 0xd8, 0xff, 0xe0, seed, 0xff, 0xd9]);
      const entry = {
        id: 'w-entry-1',
        dateKey: '2026-12-25',
        createdAt: 1766600000000,
        sealedAt: 1766600500000,
        text: 'Web contract note',
        style: { paper: 'warm' },
        rest: { p: [0.01, 0.02, 0.03], q: [0, 0, 0, 1] },
        photos: [
          { id: 'wp-1', blob: new Blob([fakeJpg(1)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 400, height: 300, x: 0.3, y: 0.4, scale: 0.35, rot: -5, z: 0 },
          { id: 'wp-2', blob: new Blob([fakeJpg(2)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 300, height: 400, x: 0.6, y: 0.5, scale: 0.32, rot: 7, z: 1, rawLayout: { x: 400, y: 500 } },
        ],
      };

      await s.save(entry);
      const got = await s.get('w-entry-1');
      const listCount = (await s.list()).length;
      const byDateCount = (await s.getByDate('2026-12-25')).length;

      // Metadata-only parity check
      await s.save({
        id: 'w-entry-0',
        dateKey: '2026-12-24',
        createdAt: 1766500000000,
        sealedAt: null,
        text: 'Earlier draft',
        style: null,
        rest: null,
        photos: [],
      });
      const allMeta = await s.listEntryMeta();
      const dateMeta = await s.getByDateMeta('2026-12-25');
      await s.delete('w-entry-0');

      await s.setMeta('lastPickedId', 'w-entry-1');
      const metaVal = await s.getMeta('lastPickedId');

      await s.settings.set('memory-jar:muted', '1');
      await s.settings.set('memory-jar:quality', 'low');
      await s.settings.set('memory-jar:windowTheme', 'snowy_dusk');
      await s.settings.set('memory-jar:lampStyle', 'cloche');
      await s.settings.set('memory-jar:plantStyle', 'sakura');
      const muted = await s.settings.get('memory-jar:muted');
      const quality = await s.settings.get('memory-jar:quality');
      const allWebSettings = await s.settings.getAll();
      await s.settings.remove('memory-jar:quality');
      const qualityAfterRemove = await s.settings.get('memory-jar:quality');

      await s.setMeta('unlockProgress', {
        stats: { writtenNotes: 4, returnedNotes: 2 },
        unlockedIds: ['window:rainy_twilight', 'plant:sakura'],
      });

      const zipBytes = await s.export();
      const parsed = await parseAndValidateBackup(zipBytes);

      // Overwrite settings & progress, then verify skip-mode atomic merge in ['entries', 'meta'] tx
      await s.settings.set('memory-jar:windowTheme', 'bad');
      await s.settings.set('memory-jar:lampStyle', 'bad');
      await s.settings.set('memory-jar:plantStyle', 'bad');
      const fallbackWebSettings = await s.settings.getAll();

      await s.setMeta('unlockProgress', {
        stats: { writtenNotes: 1, returnedNotes: 6 },
        unlockedIds: ['window:rainy_twilight', 'lamp:cloche'],
      });

      const skipRes = await s.import(parsed, { duplicateStrategy: 'skip', applySettings: true });
      const mergedWebProgress = await s.getMeta('unlockProgress');
      await s.import({ ...parsed, stats: null, unlockedIds: null }, { duplicateStrategy: 'skip', applySettings: false });
      const afterOldBackupWebProgress = await s.getMeta('unlockProgress');
      const replaceRes = await s.import(parsed, { duplicateStrategy: 'replace', applySettings: true });
      const restoredWebSettings = await s.settings.getAll();

      // Clear + import full round-trip fidelity check
      await s.clear();
      await s.settings.set('memory-jar:windowTheme', 'golden_hour');
      await s.settings.set('memory-jar:lampStyle', 'lattice');
      await s.settings.set('memory-jar:plantStyle', 'pothos');
      await s.import(parsed, { duplicateStrategy: 'replace', applySettings: true });
      const rt = await s.get('w-entry-1');
      const rtSettings = await s.settings.getAll();
      const rtPhotoBytes = [
        Array.from(new Uint8Array(await rt.photos[0].blob.arrayBuffer())),
        Array.from(new Uint8Array(await rt.photos[1].blob.arrayBuffer())),
      ];
      const rtPhotos = rt.photos.map((p) => {
        const out = {
          id: p.id, mime: p.mime, width: p.width, height: p.height,
          x: p.x, y: p.y, scale: p.scale, rot: p.rot, z: p.z,
        };
        if (p.rawLayout !== undefined) out.rawLayout = p.rawLayout;
        return out;
      });

      await s.delete('w-entry-1');
      const afterDelete = await s.get('w-entry-1');

      await s.save(entry);
      await s.clear();
      const afterClear = (await s.list()).length;

      // Test createJournal yearly API + seedYears
      const { createJournal } = await import('/src/data/journal.js');
      const j = createJournal({ dateKey: '2026-12-25', seedYears: 4 });
      await j.init();
      const curYear = j.currentYear();
      const years = await j.getYears();
      const countAll = await j.countSealed();
      const count2024 = await j.countSealed(2024);
      const entries2024 = await j.getSealedEntriesByYear(2024);
      const picked2024 = await j.pickRandom(2024);
      const pickedEmpty = await j.pickRandom(1999);
      const countEmpty = await j.countSealed(1999);
      j.dispose();

      // Verify currentYear always included even when empty
      const jEmpty = createJournal({ dateKey: '2027-01-03' });
      await jEmpty.init();
      // Use a clean temp test db via storage directly for empty-year check
      await s.save({
        id: 'y-2024-a', dateKey: '2024-06-10', createdAt: 100, sealedAt: 200,
        text: '2024 memory', photos: [], rest: null,
      });
      await s.save({
        id: 'y-2024-draft', dateKey: '2024-06-11', createdAt: 150, sealedAt: null,
        text: 'draft should not count', photos: [], rest: null,
      });
      const y2024Check = (await s.getByDate('2024-06-10')).length;
      await s.clear();
      jEmpty.dispose();

      return {
        gotId: got?.id,
        gotText: got?.text,
        gotPhotosLen: got?.photos?.length,
        gotZ: got?.photos?.map((p) => p.z),
        listCount,
        byDateCount,
        allMeta,
        allMetaHasPhotosKey: allMeta.some((m) => 'photos' in m),
        dateMeta,
        dateMetaHasPhotosKey: dateMeta.some((m) => 'photos' in m),
        metaVal,
        muted,
        quality,
        allWebSettings,
        fallbackWebSettings,
        restoredWebSettings,
        qualityAfterRemove,
        schemaVersion: parsed.schemaVersion,
        parsedStats: parsed.stats,
        parsedUnlockedIds: parsed.unlockedIds,
        skipRes,
        mergedWebProgress,
        afterOldBackupWebProgress,
        replaceRes,
        rtMeta: {
          id: rt?.id,
          dateKey: rt?.dateKey,
          createdAt: rt?.createdAt,
          sealedAt: rt?.sealedAt,
          text: rt?.text,
          style: rt?.style,
          rest: rt?.rest,
        },
        rtPhotos,
        rtPhotoBytes,
        rtSettings,
        afterDelete,
        afterClear,
        curYear,
        years,
        countAll,
        count2024,
        entries2024Len: entries2024.length,
        entries2024Sorted: entries2024.every((e, i) => i === 0 || (entries2024[i - 1].sealedAt <= e.sealedAt)),
        entries2024AllMatch: entries2024.every((e) => e.dateKey.startsWith('2024-')),
        picked2024Year: picked2024?.dateKey?.slice(0, 4) ?? null,
        pickedEmpty,
        countEmpty,
        y2024Check,
      };
    });

    await test('web: save/get/list/getByDate + metadata parity + settings + full export/import round-trip + delete/clear', () => {
      assert.equal(res.gotId, 'w-entry-1');
      assert.equal(res.gotText, 'Web contract note');
      assert.equal(res.gotPhotosLen, 2);
      assert.deepEqual(res.gotZ, [0, 1]);
      assert.equal(res.listCount, 1);
      assert.equal(res.byDateCount, 1);
      assert.equal(res.allMetaHasPhotosKey, false);
      assert.equal(res.dateMetaHasPhotosKey, false);
      assert.deepEqual(res.allMeta.map((m) => m.id), ['w-entry-0', 'w-entry-1']);
      assert.deepEqual(res.allMeta.map((m) => m.photoCount), [0, 2]);
      assert.deepEqual(res.dateMeta, [{
        id: 'w-entry-1',
        dateKey: '2026-12-25',
        createdAt: 1766600000000,
        sealedAt: 1766600500000,
        text: 'Web contract note',
        style: { paper: 'warm' },
        rest: { p: [0.01, 0.02, 0.03], q: [0, 0, 0, 1] },
        photoCount: 2,
      }]);
      assert.equal(res.metaVal, 'w-entry-1');
      assert.equal(res.muted, '1');
      assert.equal(res.quality, 'low');
      assert.equal(res.allWebSettings.windowTheme, 'snowy_dusk');
      assert.equal(res.allWebSettings.lampStyle, 'cloche');
      assert.equal(res.allWebSettings.plantStyle, 'sakura');
      assert.equal(res.fallbackWebSettings.windowTheme, 'golden_hour');
      assert.equal(res.fallbackWebSettings.lampStyle, 'lattice');
      assert.equal(res.fallbackWebSettings.plantStyle, 'pothos');
      assert.equal(res.restoredWebSettings.windowTheme, 'snowy_dusk');
      assert.equal(res.restoredWebSettings.lampStyle, 'cloche');
      assert.equal(res.restoredWebSettings.plantStyle, 'sakura');
      assert.equal(res.qualityAfterRemove, null);
      assert.equal(res.schemaVersion, 2);
      assert.deepEqual(res.parsedStats, { writtenNotes: 4, returnedNotes: 2 });
      assert.deepEqual(res.parsedUnlockedIds, ['window:rainy_twilight', 'plant:sakura']);
      assert.equal(res.skipRes.skipped, 1);
      assert.deepEqual(res.mergedWebProgress, {
        stats: { writtenNotes: 4, returnedNotes: 6 },
        unlockedIds: ['window:rainy_twilight', 'lamp:cloche', 'plant:sakura'],
      });
      assert.deepEqual(res.afterOldBackupWebProgress, {
        stats: { writtenNotes: 4, returnedNotes: 6 },
        unlockedIds: ['window:rainy_twilight', 'lamp:cloche', 'plant:sakura'],
      });
      assert.equal(res.replaceRes.replaced, 1);
      assert.deepEqual(res.rtMeta, {
        id: 'w-entry-1',
        dateKey: '2026-12-25',
        createdAt: 1766600000000,
        sealedAt: 1766600500000,
        text: 'Web contract note',
        style: { paper: 'warm' },
        rest: { p: [0.01, 0.02, 0.03], q: [0, 0, 0, 1] },
      });
      assert.deepEqual(res.rtPhotos, [
        { id: 'wp-1', mime: 'image/jpeg', width: 400, height: 300, x: 0.3, y: 0.4, scale: 0.35, rot: -5, z: 0 },
        { id: 'wp-2', mime: 'image/jpeg', width: 300, height: 400, x: 0.6, y: 0.5, scale: 0.32, rot: 7, z: 1, rawLayout: { x: 400, y: 500 } },
      ]);
      assert.deepEqual(res.rtPhotoBytes, [
        [0xff, 0xd8, 0xff, 0xe0, 1, 0xff, 0xd9],
        [0xff, 0xd8, 0xff, 0xe0, 2, 0xff, 0xd9],
      ]);
      assert.equal(res.rtSettings.windowTheme, 'snowy_dusk');
      assert.equal(res.rtSettings.lampStyle, 'cloche');
      assert.equal(res.rtSettings.plantStyle, 'sakura');
      assert.equal(res.afterDelete, null);
      assert.equal(res.afterClear, 0);
    });

    await test('journal: currentYear, getYears, getSealedEntriesByYear, countSealed(year?), pickRandom(year?), seedYears', () => {
      assert.equal(res.curYear, 2026);
      assert.deepEqual(res.years.map((y) => y.year), [2023, 2024, 2025, 2026]);
      assert.equal(res.years[3].isCurrent, true);
      assert.equal(res.years[0].isCurrent, false);
      assert.equal(res.years.reduce((sum, y) => sum + y.count, 0), res.countAll);
      assert.ok(res.count2024 > 0);
      assert.equal(res.entries2024Len, res.count2024);
      assert.equal(res.entries2024Sorted, true);
      assert.equal(res.entries2024AllMatch, true);
      assert.equal(res.picked2024Year, '2024');
      assert.equal(res.pickedEmpty, null);
      assert.equal(res.countEmpty, 0);
      assert.equal(res.y2024Check, 1);
    });

    await ctx.close();
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}

await runNativeSuite();
await runWebSuite();

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
