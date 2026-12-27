import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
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
  const tables = {
    schema_migrations: [],
    entries: new Map(),
    images: new Map(),
    meta: new Map(),
  };
  let failNextWrite = false;
  let rowidSeq = 1;

  const conn = {
    async open() {},
    async close() {},
    async execute(sql) {
      const s = sql.trim().toUpperCase();
      if (s.startsWith('BEGIN') || s.startsWith('COMMIT') || s.startsWith('ROLLBACK')) return;
      if (s.startsWith('PRAGMA') || s.startsWith('CREATE ')) return;
    },
    async run(sql, params = []) {
      if (failNextWrite) {
        failNextWrite = false;
        throw new Error('Simulated SQLite write error');
      }
      const s = sql.trim();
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
        const [id, entry_id, path, mime, width, height, x, y, scale, rot, z, raw_layout_json] = params;
        tables.images.set(id, {
          rowid: rowidSeq++,
          id, entry_id, path, mime, width, height, x, y, scale, rot, z, raw_layout_json,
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
      if (/FROM schema_migrations/i.test(s)) {
        return { values: [...tables.schema_migrations] };
      }
      if (/FROM entries WHERE id = \?/i.test(s)) {
        const row = tables.entries.get(params[0]);
        return { values: row ? [row] : [] };
      }
      if (/FROM entries WHERE date_key = \?/i.test(s)) {
        return { values: [...tables.entries.values()].filter((r) => r.date_key === params[0]) };
      }
      if (/SELECT id FROM entries/i.test(s)) {
        return { values: [...tables.entries.values()].map((r) => ({ id: r.id })) };
      }
      if (/FROM entries/i.test(s)) {
        return { values: [...tables.entries.values()] };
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
      if (/FROM meta WHERE key = \?/i.test(s)) {
        const row = tables.meta.get(params[0]);
        return { values: row ? [row] : [] };
      }
      throw new Error(`Unhandled mock SQL query: ${s}`);
    },
  };

  const sqlite = {
    async createConnection() { return conn; },
    async retrieveConnection() { return conn; },
    async isConnection() { return { result: false }; },
    async checkConnectionsConsistency() { return { result: false }; },
  };

  const filesystem = {
    async writeFile({ path, data }) {
      files.set(path, data);
    },
    async readFile({ path }) {
      if (!files.has(path)) throw new Error(`File not found: ${path}`);
      return { data: files.get(path) };
    },
    async deleteFile({ path }) {
      files.delete(path);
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
    tables,
    triggerNextWriteError() { failNextWrite = true; },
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

  await test('native: save/get/list/getByDate round-trip + relative paths only', async () => {
    await storage.save(entry);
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

  await test('native: getMeta/setMeta and settings (Preferences)', async () => {
    await storage.setMeta('lastPickedId', 'n-entry-1');
    assert.equal(await storage.getMeta('lastPickedId'), 'n-entry-1');

    await storage.settings.set('memory-jar:muted', '1');
    await storage.settings.set('memory-jar:quality', 'low');
    assert.equal(await storage.settings.get('memory-jar:muted'), '1');
    assert.equal(await storage.settings.get('memory-jar:quality'), 'low');
    const allSettings = await storage.settings.getAll();
    assert.equal(allSettings.muted, true);
    assert.equal(allSettings.quality, 'low');
    await storage.settings.remove('memory-jar:quality');
    assert.equal(await storage.settings.get('memory-jar:quality'), null);
  });

  await test('native: export() produces v2 .zip and import() skip/replace works', async () => {
    const zipBytes = await storage.export();
    const parsed = await parseAndValidateBackup(zipBytes);
    assert.equal(parsed.schemaVersion, 2);
    assert.equal(parsed.entries.length, 1);

    const skipRes = await storage.import(parsed, { duplicateStrategy: 'skip' });
    assert.equal(skipRes.skipped, 1);
    assert.equal(skipRes.added, 0);

    const replaceRes = await storage.import(parsed, { duplicateStrategy: 'replace' });
    assert.equal(replaceRes.replaced, 1);
  });

  await test('native: delete(entryId) removes rows and deletes remaining image files', async () => {
    await storage.delete('n-entry-1');
    assert.equal(await storage.get('n-entry-1'), null);
    assert.equal(mock.tables.images.size, 0);
    assert.equal(mock.files.size, 0);
  });

  await test('native: write failure rejects and clear() wipes DB and files', async () => {
    await storage.save(entry);
    const filesBeforeFail = mock.files.size;
    mock.triggerNextWriteError();
    await assert.rejects(() => storage.save({ ...entry, id: 'fail-entry' }), /Simulated SQLite write error/);
    await storage.clear();
    assert.equal((await storage.list()).length, 0);
    assert.ok(mock.files.size <= filesBeforeFail, 'clear() must delete all tracked image files');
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
          { id: 'wp-2', blob: new Blob([fakeJpg(2)], { type: 'image/jpeg' }), mime: 'image/jpeg', width: 300, height: 400, x: 0.6, y: 0.5, scale: 0.32, rot: 7, z: 1 },
        ],
      };

      await s.save(entry);
      const got = await s.get('w-entry-1');
      const listCount = (await s.list()).length;
      const byDateCount = (await s.getByDate('2026-12-25')).length;

      await s.setMeta('lastPickedId', 'w-entry-1');
      const metaVal = await s.getMeta('lastPickedId');

      await s.settings.set('memory-jar:muted', '1');
      await s.settings.set('memory-jar:quality', 'low');
      const muted = await s.settings.get('memory-jar:muted');
      const quality = await s.settings.get('memory-jar:quality');
      await s.settings.remove('memory-jar:quality');
      const qualityAfterRemove = await s.settings.get('memory-jar:quality');

      const zipBytes = await s.export();
      const parsed = await parseAndValidateBackup(zipBytes);
      const skipRes = await s.import(parsed, { duplicateStrategy: 'skip' });
      const replaceRes = await s.import(parsed, { duplicateStrategy: 'replace' });

      await s.delete('w-entry-1');
      const afterDelete = await s.get('w-entry-1');

      await s.save(entry);
      await s.clear();
      const afterClear = (await s.list()).length;

      return {
        gotId: got?.id,
        gotText: got?.text,
        gotPhotosLen: got?.photos?.length,
        gotZ: got?.photos?.map((p) => p.z),
        listCount,
        byDateCount,
        metaVal,
        muted,
        quality,
        qualityAfterRemove,
        schemaVersion: parsed.schemaVersion,
        skipRes,
        replaceRes,
        afterDelete,
        afterClear,
      };
    });

    await test('web: save/get/list/getByDate round-trip + meta + settings + export/import + delete/clear', () => {
      assert.equal(res.gotId, 'w-entry-1');
      assert.equal(res.gotText, 'Web contract note');
      assert.equal(res.gotPhotosLen, 2);
      assert.deepEqual(res.gotZ, [0, 1]);
      assert.equal(res.listCount, 1);
      assert.equal(res.byDateCount, 1);
      assert.equal(res.metaVal, 'w-entry-1');
      assert.equal(res.muted, '1');
      assert.equal(res.quality, 'low');
      assert.equal(res.qualityAfterRemove, null);
      assert.equal(res.schemaVersion, 2);
      assert.equal(res.skipRes.skipped, 1);
      assert.equal(res.replaceRes.replaced, 1);
      assert.equal(res.afterDelete, null);
      assert.equal(res.afterClear, 0);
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
