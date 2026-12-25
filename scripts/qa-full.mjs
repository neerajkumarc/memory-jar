import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { spawn } from 'node:child_process';
import { launchBrowser } from './browser.js';

const PORT = 4174;
const URL = `http://localhost:${PORT}`;
const OUT = path.resolve('screenshots/qa-final');
fs.mkdirSync(OUT, { recursive: true });

// Minimal 16x16 valid PNG generator (warm studio colors for test photo attachments)
function makePng(r, g, b) {
  const w = 16, h = 16;
  const crcTable = new Uint32Array(256).map((_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    return c >>> 0;
  });
  const crc32 = (buf) => {
    let c = 0xffffffff;
    for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  const chunk = (type, data) => {
    const t = Buffer.from(type);
    const len = Buffer.alloc(4); len.writeUInt32BE(data.length, 0);
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
    return Buffer.concat([len, t, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc(h * (1 + w * 3));
  for (let y = 0; y < h; y++) {
    const row = y * (1 + w * 3);
    raw[row] = 0;
    for (let x = 0; x < w; x++) {
      raw[row + 1 + x * 3] = Math.min(255, r + x * 3);
      raw[row + 1 + x * 3 + 1] = Math.min(255, g + y * 2);
      raw[row + 1 + x * 3 + 2] = b;
    }
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function startPreview() {
  return new Promise((resolve, reject) => {
    const proc = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let ready = false;
    const onData = (buf) => {
      const s = buf.toString();
      if (!ready && s.includes(`:${PORT}`)) {
        ready = true;
        resolve(proc);
      }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.on('error', reject);
    setTimeout(() => { if (!ready) resolve(proc); }, 2500);
  });
}

async function waitFrames(page, n = 5) {
  await page.evaluate(async (count) => {
    for (let i = 0; i < count; i++) await new Promise((r) => requestAnimationFrame(r));
  }, n);
}

async function run() {
  const server = await startPreview();
  const browser = await launchBrowser();
  const errors = [];
  const checks = [];
  const ok = (label, pass, detail = '') => {
    checks.push({ label, pass, detail });
    console.log(`${pass ? 'PASS' : 'FAIL'}: ${label}${detail ? ' — ' + detail : ''}`);
    if (!pass) errors.push(`${label}${detail ? ': ' + detail : ''}`);
  };

  try {
    // Prepare 3 temp test PNGs
    const photoPaths = [
      path.join(OUT, 'tmp-1.png'),
      path.join(OUT, 'tmp-2.png'),
      path.join(OUT, 'tmp-3.png'),
    ];
    fs.writeFileSync(photoPaths[0], makePng(180, 120, 90));
    fs.writeFileSync(photoPaths[1], makePng(100, 145, 115));
    fs.writeFileSync(photoPaths[2], makePng(130, 140, 175));

    // ---- 1. Clean profile: empty jar + draft with text & 3 photos survives reload + seal + tomorrow + export ----
    const ctxUser = await browser.newContext({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
      acceptDownloads: true,
    });
    const page = await ctxUser.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`[user console] ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`[user pageerror] ${e.message}`));

    let transferBytes = 0;
    page.on('response', async (res) => {
      try {
        const buf = await res.body();
        transferBytes += buf.length;
      } catch { /* ignore */ }
    });

    await page.goto(`${URL}/?date=2026-12-25`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__memoryJar?.director?.state?.get?.() === 'IDLE', { timeout: 25000 });
    await waitFrames(page, 6);

    const mbRaw = (transferBytes / (1024 * 1024)).toFixed(2);
    ok('First load captured (raw uncompressed)', transferBytes > 0, `${mbRaw} MB raw`);

    const pickDisabled = await page.getByRole('button', { name: /Take one out/i }).isDisabled();
    ok('Empty jar disables Take one out', pickDisabled);
    await page.screenshot({ path: path.join(OUT, 'idle-empty-desktop.png') });

    // Open editor, type text, upload 3 photos
    await page.getByRole('button', { name: /Write today's note/i }).click();
    await page.waitForFunction(() => {
      const el = document.querySelector('.mj-editor-overlay');
      return el && !el.hidden && parseFloat(el.style.opacity || '0') > 0.9;
    }, { timeout: 15000 });

    const noteText = 'Quiet afternoon light across the wooden desk. Tea went cold while watching the dust drift.';
    await page.locator('.mj-editor-textarea').fill(noteText);
    const fileInput = page.locator('.mj-editor-overlay input[type="file"]');
    for (let i = 0; i < 3; i++) {
      await fileInput.setInputFiles(photoPaths[i]);
      await page.waitForFunction((n) => document.querySelectorAll('.mj-editor-overlay .mj-polaroid').length === n, i + 1, { timeout: 15000 });
    }
    await page.waitForTimeout(800); // wait for 500ms autosave debounce
    await page.screenshot({ path: path.join(OUT, 'editor-with-photos-desktop.png') });

    // Reload and verify draft text + 3 photos survived!
    await page.reload({ waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__memoryJar?.director?.state?.get?.() === 'IDLE', { timeout: 25000 });
    const continueVisible = await page.getByRole('button', { name: /Continue draft/i }).isVisible();
    ok('Reload preserves active draft button', continueVisible);

    await page.getByRole('button', { name: /Continue draft/i }).click();
    await page.waitForFunction(() => {
      const el = document.querySelector('.mj-editor-overlay');
      return el && !el.hidden && parseFloat(el.style.opacity || '0') > 0.9;
    }, { timeout: 15000 });

    const reloadedText = await page.locator('.mj-editor-textarea').inputValue();
    const reloadedPhotos = await page.locator('.mj-editor-overlay .mj-polaroid').count();
    ok('Draft text survived reload', reloadedText === noteText, `"${reloadedText.slice(0, 32)}..."`);
    ok('Draft 3 photos survived reload', reloadedPhotos === 3, `count=${reloadedPhotos}`);

    // Seal the note (atomic DB commit before animation)
    await page.getByRole('button', { name: /Fold it away/i }).click();
    await page.getByRole('button', { name: /Yes, fold it/i }).click();
    await page.waitForFunction(() => window.__memoryJar.director.state.get() === 'IDLE', { timeout: 25000 });
    await waitFrames(page, 6);

    const sealedCount = await page.evaluate(() => window.__memoryJar.journal.countSealed());
    const doneTomorrowVisible = await page.locator('.mj-hud-done').isVisible();
    ok('Seal incremented sealed count to 1', sealedCount === 1, `count=${sealedCount}`);
    ok('Come back tomorrow shown after sealing', doneTomorrowVisible);
    await page.screenshot({ path: path.join(OUT, 'sealed-today-desktop.png') });

    // Verify no browse UI exists (no list/calendar/search/prev/next)
    const browseCount = await page.evaluate(() => {
      const text = document.body.innerText.toLowerCase();
      return ['search', 'calendar', 'previous', 'next note', 'archive', 'all notes'].filter((w) => text.includes(w)).length;
    });
    ok('No browse/search/calendar/prev/next UI', browseCount === 0);

    // Pick the sealed note and verify Reader shows selectable text + 3 photos
    await page.getByRole('button', { name: /Take one out/i }).click();
    await page.waitForFunction(() => window.__memoryJar.director.state.get() === 'READING', { timeout: 20000 });
    await waitFrames(page, 4);
    const readerText = await page.locator('.mj-reader-text').innerText();
    const readerPhotos = await page.locator('.mj-reader-overlay .mj-polaroid').count();
    ok('Reader displays sealed note text', readerText.includes('Quiet afternoon light'));
    ok('Reader displays all 3 taped photos', readerPhotos === 3, `count=${readerPhotos}`);
    await page.screenshot({ path: path.join(OUT, 'reader-desktop.png') });

    // Return note
    await page.getByRole('button', { name: /Put it back/i }).click();
    await page.waitForFunction(() => window.__memoryJar.director.state.get() === 'IDLE', { timeout: 20000 });

    // Export backup
    await page.getByRole('button', { name: /Settings/i }).click();
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('menuitem', { name: /Export backup/i }).click(),
    ]);
    const backupPath = path.join(OUT, 'backup.json');
    await download.saveAs(backupPath);
    const backupJson = JSON.parse(fs.readFileSync(backupPath, 'utf8'));
    ok('Export backup contains 1 entry & 3 photos', backupJson.entries?.length === 1 && backupJson.entries[0].photos?.length === 3);

    // ?date tomorrow gives a fresh page!
    await page.goto(`${URL}/?date=2026-12-26`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__memoryJar?.director?.state?.get?.() === 'IDLE', { timeout: 25000 });
    await waitFrames(page, 6);
    const tomorrowWriteVisible = await page.getByRole('button', { name: /Write today's note/i }).isVisible();
    ok('?date=tomorrow gives fresh blank page', tomorrowWriteVisible);
    await page.screenshot({ path: path.join(OUT, 'tomorrow-fresh-desktop.png') });

    await ctxUser.close();

    // ---- 2. Clean profile: Import backup restores every note & photo ----
    const ctxClean = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const pageC = await ctxClean.newPage();
    pageC.on('console', (m) => { if (m.type() === 'error') errors.push(`[import console] ${m.text()}`); });
    await pageC.goto(`${URL}/?date=2026-12-26`, { waitUntil: 'networkidle' });
    await pageC.waitForFunction(() => window.__memoryJar?.director?.state?.get?.() === 'IDLE', { timeout: 25000 });
    await pageC.getByRole('button', { name: /Settings/i }).click();
    await pageC.locator('.mj-popover input[type="file"]').setInputFiles(backupPath);
    await pageC.waitForFunction(async () => (await window.__memoryJar.journal.countSealed()) === 1, { timeout: 15000 });
    const restoredEntries = await pageC.evaluate(() => window.__memoryJar.journal.getSealedEntries());
    ok('Import restores note & 3 photos into clean profile',
      restoredEntries.length === 1 && restoredEntries[0].text === noteText && restoredEntries[0].photos.length === 3);
    await ctxClean.close();

    // ---- 3. ?seed=60 desktop & mobile 390x844 + 30 random picks ----
    const ctxMobile = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      reducedMotion: 'reduce',
    });
    const pageM = await ctxMobile.newPage();
    pageM.on('console', (m) => { if (m.type() === 'error') errors.push(`[mobile console] ${m.text()}`); });
    await pageM.goto(`${URL}/?seed=60`, { waitUntil: 'networkidle' });
    await pageM.waitForFunction(() => window.__memoryJar?.director?.state?.get?.() === 'IDLE', { timeout: 25000 });
    await waitFrames(pageM, 6);
    await pageM.screenshot({ path: path.join(OUT, 'idle-mobile.png') });

    const picks = await pageM.evaluate(async () => {
      const arr = [];
      for (let i = 0; i < 30; i++) {
        const e = await window.__memoryJar.journal.pickRandom();
        arr.push(e?.id ?? null);
      }
      return arr;
    });
    let repeats = 0;
    for (let i = 1; i < picks.length; i++) {
      if (picks[i] && picks[i] === picks[i - 1]) repeats++;
    }
    ok('30 picks with ?seed=60 vary & never repeat back-to-back', new Set(picks).size >= 15 && repeats === 0,
      `unique=${new Set(picks).size}, repeats=${repeats}`);

    // Mobile editor & reader
    await pageM.getByRole('button', { name: /Write today's note/i }).click();
    await pageM.waitForFunction(() => {
      const el = document.querySelector('.mj-editor-overlay');
      return el && !el.hidden && parseFloat(el.style.opacity || '0') > 0.9;
    }, { timeout: 15000 });
    await pageM.screenshot({ path: path.join(OUT, 'editor-mobile.png') });
    await pageM.getByRole('button', { name: /^Close$/i }).click();
    await pageM.waitForFunction(() => window.__memoryJar.director.state.get() === 'IDLE', { timeout: 15000 });

    await pageM.getByRole('button', { name: /Take one out/i }).click();
    await pageM.waitForFunction(() => window.__memoryJar.director.state.get() === 'READING', { timeout: 20000 });
    await waitFrames(pageM, 4);
    await pageM.screenshot({ path: path.join(OUT, 'reader-mobile.png') });
    await ctxMobile.close();

    // Clean up temp files
    for (const p of [...photoPaths, backupPath]) {
      try { fs.unlinkSync(p); } catch { /* ignore */ }
    }

    console.log(`\nSUMMARY: ${checks.filter((c) => c.pass).length}/${checks.length} passed, ${errors.length} errors`);
    if (errors.length > 0) {
      for (const e of errors) console.error('ERROR:', e);
      process.exitCode = 1;
    }
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
