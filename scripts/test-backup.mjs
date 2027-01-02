import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { unzipSync, zipSync, strToU8, strFromU8 } from 'fflate';
import {
  SCHEMA_VERSION,
  ANCHOR,
  COORDINATE_SPACE,
  PAGE_ASPECT,
  buildBackupZip,
  parseAndValidateBackup,
  normalizePhotoLayout,
  defaultPhotoPlacement,
} from '../src/data/backup.js';
import { launchBrowser } from './browser.js';

const PORT = 4176;
const URL = `http://localhost:${PORT}`;
const OUT = path.resolve('screenshots/qa');
fs.mkdirSync(OUT, { recursive: true });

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

async function runUnitTests() {
  console.log('=== Unit Tests (src/data/backup.js) ===');

  const sampleEntries = [
    {
      id: 'entry-1',
      dateKey: '2026-12-20',
      createdAt: 1766200000000,
      sealedAt: 1766201000000,
      text: 'Overlapping photos test',
      style: { paper: 'cream', ink: 'sepia' },
      rest: { p: [0.01, 0.05, -0.02], q: [0, 0.1, 0, 0.995] },
      photos: [
        {
          id: 'p-1',
          blob: new Blob([makeFakeJpeg(1)], { type: 'image/jpeg' }),
          mime: 'image/jpeg',
          width: 800,
          height: 600,
          x: 0.35,
          y: 0.42,
          scale: 0.38,
          rot: -7.5,
          z: 0,
        },
        {
          id: 'p-2',
          blob: new Blob([makeFakeJpeg(2)], { type: 'image/jpeg' }),
          mime: 'image/jpeg',
          width: 600,
          height: 800,
          x: 0.45,
          y: 0.46,
          scale: 0.34,
          rot: 9.25,
          z: 2,
        },
        {
          id: 'p-3',
          blob: new Blob([makeFakeJpeg(3)], { type: 'image/jpeg' }),
          mime: 'image/jpeg',
          width: 500,
          height: 500,
          x: 0.40,
          y: 0.44,
          scale: 0.30,
          rot: 0,
          z: 1,
        },
      ],
    },
  ];
  const sampleSettings = { 'memory-jar:muted': 'true', 'memory-jar:quality': 'low' };

  await test('v2 .zip round-trip preserves all fields, z order, style, rest, settings, and uses images/ folder', async () => {
    const sampleProgress = {
      stats: { writtenNotes: 5, returnedNotes: 3 },
      unlockedIds: ['window:rainy_twilight', 'window:cherry_blossom', 'lamp:cloche'],
    };
    const zipBytes = await buildBackupZip(sampleEntries, sampleSettings, sampleProgress);
    const files = unzipSync(zipBytes);
    assert.ok(files['data.json'], 'zip must contain data.json');
    const json = JSON.parse(strFromU8(files['data.json']));
    assert.equal(json.schemaVersion, SCHEMA_VERSION);
    assert.equal(json.anchor, ANCHOR);
    assert.equal(json.coordinateSpace, COORDINATE_SPACE);
    assert.ok(Math.abs(json.pageAspect - PAGE_ASPECT) < 1e-6);
    assert.deepEqual(json.stats, sampleProgress.stats);
    assert.deepEqual(json.unlockedIds, sampleProgress.unlockedIds);
    assert.ok(!strFromU8(files['data.json']).includes('data:image/'), 'v2 data.json must not inline base64 images');
    const imageKeys = Object.keys(files).filter((k) => k.startsWith('images/'));
    assert.equal(imageKeys.length, 3, 'zip must contain 3 image files in images/');

    const parsed = await parseAndValidateBackup(zipBytes);
    assert.equal(parsed.schemaVersion, 2);
    assert.deepEqual(parsed.settings, sampleSettings);
    assert.deepEqual(parsed.stats, sampleProgress.stats);
    assert.deepEqual(parsed.unlockedIds, sampleProgress.unlockedIds);
    assert.equal(parsed.entries.length, 1);
    const e = parsed.entries[0];
    assert.equal(e.id, 'entry-1');
    assert.equal(e.dateKey, '2026-12-20');
    assert.equal(e.createdAt, 1766200000000);
    assert.equal(e.sealedAt, 1766201000000);
    assert.equal(e.text, 'Overlapping photos test');
    assert.deepEqual(e.style, { paper: 'cream', ink: 'sepia' });
    assert.deepEqual(e.rest, { p: [0.01, 0.05, -0.02], q: [0, 0.1, 0, 0.995] });
    assert.equal(e.photos.length, 3);
    assert.deepEqual(e.photos.map((p) => p.z), [0, 2, 1]);
    assert.deepEqual(e.photos.map((p) => p.id), ['p-1', 'p-2', 'p-3']);
    assert.equal(e.photos[0].x, 0.35);
    assert.equal(e.photos[0].y, 0.42);
    assert.equal(e.photos[0].scale, 0.38);
    assert.equal(e.photos[0].rot, -7.5);
    assert.equal(e.photos[0].mime, 'image/jpeg');
    const b0 = new Uint8Array(await e.photos[0].blob.arrayBuffer());
    assert.deepEqual(b0, makeFakeJpeg(1));
  });

  await test('older v2 .zip without stats/unlockedIds parses cleanly as null', async () => {
    const zipOld = await buildBackupZip(sampleEntries, sampleSettings);
    const parsedOld = await parseAndValidateBackup(zipOld);
    assert.equal(parsedOld.schemaVersion, 2);
    assert.equal(parsedOld.stats, null);
    assert.equal(parsedOld.unlockedIds, null);
  });

  await test('room settings round-trip in v2 .zip and invalid IDs fall back to defaults', async () => {
    const validSettings = {
      windowTheme: 'rainy_twilight',
      lampStyle: 'cloche',
      plantStyle: 'sakura',
    };
    const zipValid = await buildBackupZip(sampleEntries, validSettings);
    const parsedValid = await parseAndValidateBackup(zipValid);
    assert.deepEqual(parsedValid.settings, validSettings);

    const zipInvalid = await buildBackupZip(sampleEntries, {
      windowTheme: 'nonexistent_theme',
      lampStyle: 'broken_lamp',
      plantStyle: 42,
    });
    const parsedInvalid = await parseAndValidateBackup(zipInvalid);
    assert.deepEqual(parsedInvalid.settings, {
      windowTheme: 'golden_hour',
      lampStyle: 'lattice',
      plantStyle: 'pothos',
    });

    const manifestWithBad = zipSync({
      'data.json': strToU8(JSON.stringify({
        schemaVersion: 2,
        settings: { windowTheme: 'bad', lampStyle: null, plantStyle: 'unknown' },
        entries: [],
      })),
    });
    const parsedBad = await parseAndValidateBackup(manifestWithBad);
    assert.deepEqual(parsedBad.settings, {
      windowTheme: 'golden_hour',
      lampStyle: 'lattice',
      plantStyle: 'pothos',
    });
  });

  await test('legacy v1 .json import applies default placements when coordinates missing', async () => {
    const fakeDataUrl = 'data:image/jpeg;base64,' + Buffer.from(makeFakeJpeg(9)).toString('base64');
    const legacy = JSON.stringify({
      version: 1,
      exportedAt: 1766200000000,
      entries: [
        {
          id: 'legacy-1',
          dateKey: '2026-12-01',
          createdAt: 1766200000000,
          sealedAt: 1766200500000,
          text: 'Old backup',
          photos: [
            { width: 400, height: 300, dataUrl: fakeDataUrl },
            { width: 400, height: 300, dataUrl: fakeDataUrl, x: 0.7, y: 0.6, scale: 0.25, rot: 4 },
          ],
        },
      ],
    });
    const parsed = await parseAndValidateBackup(legacy);
    assert.equal(parsed.schemaVersion, 1);
    assert.equal(parsed.entries.length, 1);
    const [p0, p1] = parsed.entries[0].photos;
    const def = defaultPhotoPlacement(0, 2);
    assert.equal(p0.x, def.x);
    assert.equal(p0.y, def.y);
    assert.equal(p0.z, 0);
    assert.equal(p1.x, 0.7);
    assert.equal(p1.y, 0.6);
    assert.equal(p1.scale, 0.25);
    assert.equal(p1.rot, 4);
    assert.equal(p1.z, 1);
  });

  await test('legacy pixel coords (>1.5): migrates with paperSize, warns and keeps rawLayout without paperSize', async () => {
    const migrated = normalizePhotoLayout(
      { width: 800, height: 600, x: 740, y: 1050, scale: 0.3, rot: 5 },
      0,
      1,
      { width: 1480, height: 2100 },
      'px-entry'
    );
    assert.equal(migrated.x, 0.5);
    assert.equal(migrated.y, 0.5);
    assert.equal(migrated.warnings.length, 0);

    const unmigrated = normalizePhotoLayout(
      { width: 800, height: 600, x: 420, y: 630, scale: 0.3, rot: 5 },
      0,
      1,
      null,
      'px-entry'
    );
    assert.equal(unmigrated.x, 420);
    assert.equal(unmigrated.y, 630);
    assert.ok(unmigrated.rawLayout, 'rawLayout should be preserved');
    assert.ok(unmigrated.warnings.length > 0, 'warning should be emitted');
  });

  await test('validation rejects corrupt zip', async () => {
    await assert.rejects(() => parseAndValidateBackup(new Uint8Array([0x50, 0x4b, 0x03, 0x04, 0xff, 0xff])));
  });

  await test('validation rejects zip missing data.json', async () => {
    const z = zipSync({ 'other.txt': strToU8('hi') });
    await assert.rejects(() => parseAndValidateBackup(z), /data\.json/i);
  });

  await test('validation rejects unsupported schemaVersion', async () => {
    const z = zipSync({ 'data.json': strToU8(JSON.stringify({ schemaVersion: 99, entries: [] })) });
    await assert.rejects(() => parseAndValidateBackup(z), /version/i);
  });

  await test('validation rejects bad dateKey', async () => {
    const z = zipSync({
      'data.json': strToU8(JSON.stringify({
        schemaVersion: 2,
        entries: [{ id: 'bad', dateKey: 'not-a-date', createdAt: 1, sealedAt: 1, text: '', photos: [] }],
      })),
    });
    await assert.rejects(() => parseAndValidateBackup(z), /date/i);
  });

  await test('validation rejects path traversal (../secret.jpg)', async () => {
    const z = zipSync({
      'data.json': strToU8(JSON.stringify({
        schemaVersion: 2,
        entries: [{
          id: 'trav',
          dateKey: '2026-12-20',
          createdAt: 1,
          sealedAt: 1,
          text: '',
          photos: [{ path: '../secret.jpg', mime: 'image/jpeg', width: 10, height: 10, x: 0.5, y: 0.5, scale: 0.3, rot: 0, z: 0 }],
        }],
      })),
    });
    await assert.rejects(() => parseAndValidateBackup(z));
  });

  await test('validation rejects missing image file referenced by path', async () => {
    const z = zipSync({
      'data.json': strToU8(JSON.stringify({
        schemaVersion: 2,
        entries: [{
          id: 'miss',
          dateKey: '2026-12-20',
          createdAt: 1,
          sealedAt: 1,
          text: '',
          photos: [{ path: 'images/missing.jpg', mime: 'image/jpeg', width: 10, height: 10, x: 0.5, y: 0.5, scale: 0.3, rot: 0, z: 0 }],
        }],
      })),
    });
    await assert.rejects(() => parseAndValidateBackup(z));
  });

  await test('validation rejects non-finite numeric fields & invalid rest', async () => {
    const z1 = zipSync({
      'data.json': strToU8(JSON.stringify({
        schemaVersion: 2,
        entries: [{
          id: 'badnum',
          dateKey: '2026-12-20',
          createdAt: 1,
          sealedAt: 1,
          text: '',
          photos: [{ path: 'images/a.jpg', mime: 'image/jpeg', width: 10, height: 10, x: 'abc', y: 0.5, scale: 0.3, rot: 0, z: 0 }],
        }],
      })),
      'images/a.jpg': makeFakeJpeg(1),
    });
    await assert.rejects(() => parseAndValidateBackup(z1));

    const z2 = zipSync({
      'data.json': strToU8(JSON.stringify({
        schemaVersion: 2,
        entries: [{
          id: 'badrest',
          dateKey: '2026-12-20',
          createdAt: 1,
          sealedAt: 1,
          text: '',
          rest: { p: [1, 2], q: [0, 0, 0, 1] },
          photos: [],
        }],
      })),
    });
    await assert.rejects(() => parseAndValidateBackup(z2));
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

async function waitFrames(page, n = 4) {
  await page.evaluate(async (count) => {
    for (let i = 0; i < count; i++) await new Promise((r) => requestAnimationFrame(r));
  }, n);
}

async function runE2ETests() {
  console.log('\n=== Playwright E2E Round-Trip & Visual Parity ===');
  const server = await startDevServer();
  const browser = await launchBrowser();

  try {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') console.error('[browser console.error]', m.text()); });
    page.on('pageerror', (e) => console.error('[browser pageerror]', e.message));

    await page.goto(`${URL}/?tier=low&date=2026-12-25&no-perf`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__memoryJar?.director?.state?.get?.() === 'IDLE', { timeout: 60000 });
    await waitFrames(page, 4);

    // Seed a note with 3 overlapping colored images + settings
    const beforeData = await page.evaluate(async () => {
      const mj = window.__memoryJar;
      localStorage.setItem('memory-jar:muted', '1');
      localStorage.setItem('memory-jar:quality', 'high');
      localStorage.setItem('memory-jar:windowTheme', 'autumn_maple');
      localStorage.setItem('memory-jar:lampStyle', 'cloche');
      localStorage.setItem('memory-jar:plantStyle', 'lavender');

      async function makeColorJpeg(hex, label) {
        const c = document.createElement('canvas');
        c.width = 240;
        c.height = 180;
        const g = c.getContext('2d');
        g.fillStyle = hex;
        g.fillRect(0, 0, c.width, c.height);
        g.fillStyle = '#ffffff';
        g.font = 'bold 28px sans-serif';
        g.fillText(label, 20, 100);
        const blob = await new Promise((r) => c.toBlob(r, 'image/jpeg', 0.9));
        return blob;
      }

      const b1 = await makeColorJpeg('#c0392b', 'ONE z0');
      const b2 = await makeColorJpeg('#27ae60', 'TWO z1');
      const b3 = await makeColorJpeg('#2980b9', 'THREE z2');

      const draft = await mj.journal.getDraft('2026-12-25');
      draft.text = 'Backup round-trip visual parity test';
      draft.photos = [
        { id: 'ph-1', blob: b1, mime: 'image/jpeg', width: 240, height: 180, x: 0.36, y: 0.44, scale: 0.34, rot: -10, z: 0 },
        { id: 'ph-2', blob: b2, mime: 'image/jpeg', width: 240, height: 180, x: 0.50, y: 0.48, scale: 0.34, rot: 8, z: 1 },
        { id: 'ph-3', blob: b3, mime: 'image/jpeg', width: 240, height: 180, x: 0.44, y: 0.54, scale: 0.34, rot: -3, z: 2 },
      ];
      await mj.journal.saveDraft(draft);
      const sealed = await mj.journal.seal(draft.id);
      return {
        id: sealed.id,
        dateKey: sealed.dateKey,
        text: sealed.text,
        photos: sealed.photos.map((p) => ({
          id: p.id, mime: p.mime, width: p.width, height: p.height,
          x: p.x, y: p.y, scale: p.scale, rot: p.rot, z: p.z, size: p.blob.size,
        })),
      };
    });

    // Reload so HUD picks up the sealed note, open reader & screenshot BEFORE export
    await page.goto(`${URL}/?tier=low&date=2026-12-25&no-perf`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__memoryJar?.director?.state?.get?.() === 'IDLE', { timeout: 60000 });
    await waitFrames(page, 4);
    await page.getByRole('button', { name: /Take one out/i }).click();
    await page.waitForFunction(() => window.__memoryJar.director.state.get() === 'READING', { timeout: 60000 });
    await waitFrames(page, 6);
    await page.screenshot({ path: path.join(OUT, 'phase1-before.png') });

    // Export zip, test duplicate skip/replace, invalid rejection, clear DB, import zip
    const roundTrip = await page.evaluate(async () => {
      const mj = window.__memoryJar;
      const zipBlob = await mj.journal.exportBackupZip();
      const zipFile = new File([zipBlob], 'backup.zip', { type: 'application/zip' });

      // 1. Inspect existing DB -> should detect 1 duplicate
      const inspectDup = await mj.journal.inspectBackupFile(zipFile);

      // 2. Skip duplicates
      const skipRes = await mj.journal.commitImportedBackup(inspectDup.parsed, { duplicateStrategy: 'skip' });

      // 3. Replace duplicates
      const replaceRes = await mj.journal.commitImportedBackup(inspectDup.parsed, { duplicateStrategy: 'replace' });

      // 4. Invalid file rejection should not throw away existing entries
      let invalidRejected = false;
      try {
        await mj.journal.inspectBackupFile(new File(['not a zip'], 'bad.zip', { type: 'application/zip' }));
      } catch {
        invalidRejected = true;
      }
      const countAfterInvalid = await mj.journal.countSealed();

      // 5. Clear DB completely
      const { openDB, clearAll } = await import('/src/data/db.js');
      const db = await openDB(mj.journal.dbName || 'memory-jar');
      await clearAll(db);
      db.close();
      const countAfterClear = await mj.journal.countSealed();

      // 6. Change settings before import to verify import restores them
      localStorage.setItem('memory-jar:muted', '0');
      localStorage.setItem('memory-jar:quality', 'low');
      localStorage.setItem('memory-jar:windowTheme', 'golden_hour');
      localStorage.setItem('memory-jar:lampStyle', 'lattice');
      localStorage.setItem('memory-jar:plantStyle', 'pothos');

      // 7. Import backup into empty DB
      const inspectClean = await mj.journal.inspectBackupFile(zipFile);
      const importRes = await mj.journal.commitImportedBackup(inspectClean.parsed, { duplicateStrategy: 'replace', applySettings: true });
      const entriesAfter = await mj.journal.getSealedEntries();
      const e = entriesAfter[0];

      return {
        dupCount: inspectDup.duplicateIds.length,
        skipRes: { added: skipRes.added, replaced: skipRes.replaced, skipped: skipRes.skipped },
        replaceRes: { added: replaceRes.added, replaced: replaceRes.replaced, skipped: replaceRes.skipped },
        invalidRejected,
        countAfterInvalid,
        countAfterClear,
        importRes: { added: importRes.added, replaced: importRes.replaced, skipped: importRes.skipped },
        mutedAfter: localStorage.getItem('memory-jar:muted'),
        qualityAfter: localStorage.getItem('memory-jar:quality'),
        windowThemeAfter: localStorage.getItem('memory-jar:windowTheme'),
        lampStyleAfter: localStorage.getItem('memory-jar:lampStyle'),
        plantStyleAfter: localStorage.getItem('memory-jar:plantStyle'),
        afterEntry: e ? {
          id: e.id,
          dateKey: e.dateKey,
          text: e.text,
          photos: e.photos.map((p) => ({
            id: p.id, mime: p.mime, width: p.width, height: p.height,
            x: p.x, y: p.y, scale: p.scale, rot: p.rot, z: p.z, size: p.blob.size,
          })),
        } : null,
      };
    });

    await test('E2E duplicate detection + skip/replace + invalid rejection + clear + full import round-trip', () => {
      assert.equal(roundTrip.dupCount, 1);
      assert.deepEqual(roundTrip.skipRes, { added: 0, replaced: 0, skipped: 1 });
      assert.deepEqual(roundTrip.replaceRes, { added: 0, replaced: 1, skipped: 0 });
      assert.equal(roundTrip.invalidRejected, true);
      assert.equal(roundTrip.countAfterInvalid, 1);
      assert.equal(roundTrip.countAfterClear, 0);
      assert.deepEqual(roundTrip.importRes, { added: 1, replaced: 0, skipped: 0 });
      assert.equal(roundTrip.mutedAfter, '1');
      assert.equal(roundTrip.qualityAfter, 'high');
      assert.equal(roundTrip.windowThemeAfter, 'autumn_maple');
      assert.equal(roundTrip.lampStyleAfter, 'cloche');
      assert.equal(roundTrip.plantStyleAfter, 'lavender');
      assert.deepEqual(roundTrip.afterEntry, beforeData);
    });

    // Reload and screenshot AFTER import to verify visual parity
    await page.goto(`${URL}/?tier=low&date=2026-12-25&no-perf`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__memoryJar?.director?.state?.get?.() === 'IDLE', { timeout: 60000 });
    await waitFrames(page, 4);
    await page.getByRole('button', { name: /Take one out/i }).click();
    await page.waitForFunction(() => window.__memoryJar.director.state.get() === 'READING', { timeout: 60000 });
    await waitFrames(page, 6);
    await page.screenshot({ path: path.join(OUT, 'phase1-after.png') });

    await ctx.close();
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}

await runUnitTests();
await runE2ETests();

console.log(`\nSummary: ${passed} passed, ${failed} failed`);
process.exit(failed > 0 ? 1 : 0);
