import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { launchBrowser } from './browser.js';

const PORT = 4173;
const URL = `http://localhost:${PORT}`;
const OUT = path.resolve('screenshots/qa');
fs.mkdirSync(OUT, { recursive: true });

function startPreview() {
  return new Promise((resolve, reject) => {
    const proc = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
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
    setTimeout(() => { if (!ready) resolve(proc); }, 2500);
  });
}

async function waitFrames(page, count = 6) {
  await page.evaluate(async (n) => {
    for (let i = 0; i < n; i++) {
      await new Promise((r) => requestAnimationFrame(r));
    }
  }, count);
}

async function run() {
  const server = await startPreview();
  const browser = await launchBrowser();
  const errors = [];

  try {
    // 1. Desktop 1440x900 with ?seed=60
    const ctxD = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctxD.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`[desktop console] ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`[desktop pageerror] ${e.message}`));

    await page.goto(`${URL}/?seed=60`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__memoryJar?.director?.state?.get?.() === 'IDLE', { timeout: 25000 });
    await waitFrames(page, 10);
    await page.screenshot({ path: path.join(OUT, 'idle-desktop.png') });
    console.log('saved idle-desktop.png');

    // Close-up of jar
    await page.evaluate(() => window.__memoryJar.rig.goTo('close', { instant: true }));
    await waitFrames(page, 8);
    await page.screenshot({ path: path.join(OUT, 'close-jar.png') });
    console.log('saved close-jar.png');

    // Angle left
    await page.evaluate(() => window.__memoryJar.rig.goTo('angleLeft', { instant: true }));
    await waitFrames(page, 8);
    await page.screenshot({ path: path.join(OUT, 'angle-left.png') });
    console.log('saved angle-left.png');

    // Angle right
    await page.evaluate(() => window.__memoryJar.rig.goTo('angleRight', { instant: true }));
    await waitFrames(page, 8);
    await page.screenshot({ path: path.join(OUT, 'angle-right.png') });
    console.log('saved angle-right.png');

    // Back to idle and open editor
    await page.evaluate(() => window.__memoryJar.rig.goTo('idle', { instant: true }));
    await waitFrames(page, 4);
    await page.getByRole('button', { name: /Write today's note|Continue draft/i }).click();
    await page.waitForFunction(() => {
      const el = document.querySelector('.mj-editor-overlay');
      return el && !el.hidden && parseFloat(el.style.opacity || '0') > 0.95;
    }, { timeout: 25000 });
    await page.screenshot({ path: path.join(OUT, 'editor-desktop.png') });
    console.log('saved editor-desktop.png');

    // Close editor and test Pick -> Reader
    await page.getByRole('button', { name: /^Close$/i }).click();
    await page.waitForFunction(() => window.__memoryJar.director.state.get() === 'IDLE', { timeout: 25000 });
    await waitFrames(page, 4);
    await page.getByRole('button', { name: /Take one out/i }).click();
    await page.waitForFunction(() => window.__memoryJar.director.state.get() === 'READING', { timeout: 45000 });
    await waitFrames(page, 4);
    await page.screenshot({ path: path.join(OUT, 'reader-desktop.png') });
    console.log('saved reader-desktop.png');

    // Test pickRandom randomness & no back-to-back repeats
    const picks = await page.evaluate(async () => {
      const arr = [];
      for (let i = 0; i < 20; i++) {
        const e = await window.__memoryJar.journal.pickRandom();
        arr.push(e?.id ?? null);
      }
      return arr;
    });
    let repeats = 0;
    for (let i = 1; i < picks.length; i++) {
      if (picks[i] && picks[i] === picks[i - 1]) repeats++;
    }
    console.log('20 picks unique:', new Set(picks).size, 'back-to-back repeats:', repeats);
    if (repeats > 0) errors.push(`pickRandom repeated back-to-back ${repeats} times`);

    await ctxD.close();

    // 2. Mobile 390x844 with ?seed=60
    const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const pageM = await ctxM.newPage();
    pageM.on('console', (m) => { if (m.type() === 'error') errors.push(`[mobile console] ${m.text()}`); });
    pageM.on('pageerror', (e) => errors.push(`[mobile pageerror] ${e.message}`));

    await pageM.goto(`${URL}/?seed=60`, { waitUntil: 'networkidle' });
    await pageM.waitForFunction(() => window.__memoryJar?.director?.state?.get?.() === 'IDLE', { timeout: 25000 });
    await waitFrames(pageM, 10);
    await pageM.screenshot({ path: path.join(OUT, 'idle-mobile.png') });
    console.log('saved idle-mobile.png');

    await ctxM.close();

    // 3. Empty jar check
    const ctxE = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const pageE = await ctxE.newPage();
    pageE.on('console', (m) => { if (m.type() === 'error') errors.push(`[empty console] ${m.text()}`); });
    await pageE.goto(`${URL}/`, { waitUntil: 'networkidle' });
    await pageE.waitForFunction(() => window.__memoryJar?.director?.state?.get?.() === 'IDLE', { timeout: 25000 });
    const pickDisabled = await pageE.getByRole('button', { name: /Take one out/i }).isDisabled();
    console.log('empty jar pick button disabled:', pickDisabled);
    if (!pickDisabled) errors.push('Empty jar pick button should be disabled');
    await waitFrames(pageE, 6);
    await pageE.screenshot({ path: path.join(OUT, 'idle-empty.png') });
    console.log('saved idle-empty.png');
    await ctxE.close();

    console.log('TOTAL ERRORS:', errors.length);
    for (const e of errors) console.error(e);
    if (errors.length > 0) process.exitCode = 1;
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
