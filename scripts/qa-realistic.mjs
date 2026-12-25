import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { launchBrowser } from './browser.js';

const PORT = 4175;
const URL = `http://localhost:${PORT}`;
const OUT = path.resolve('screenshots/realistic');
fs.mkdirSync(OUT, { recursive: true });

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

async function waitFrames(page, n = 6) {
  await page.evaluate(async (count) => {
    for (let i = 0; i < count; i++) {
      window.__memoryJar?.invalidate?.();
      await new Promise((r) => requestAnimationFrame(r));
    }
  }, n);
}

async function run() {
  const server = await startPreview();
  const browser = await launchBrowser();
  const errors = [];

  try {
    const ctxD = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
    const page = await ctxD.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`[desktop console] ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`[desktop pageerror] ${e.message}`));

    await page.goto(`${URL}/?seed=60`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__memoryJar?.director?.state?.get?.() === 'IDLE', { timeout: 25000 });
    await waitFrames(page, 8);
    await page.screenshot({ path: path.join(OUT, 'idle-desktop.png') });
    console.log('saved idle-desktop.png');

    await page.evaluate(() => window.__memoryJar.rig.goTo('close', { instant: true }));
    await waitFrames(page, 6);
    await page.screenshot({ path: path.join(OUT, 'close-jar.png') });
    console.log('saved close-jar.png');

    await page.evaluate(() => window.__memoryJar.rig.goTo('angleRight', { instant: true }));
    await waitFrames(page, 6);
    await page.screenshot({ path: path.join(OUT, 'angle-right-window.png') });
    console.log('saved angle-right-window.png');

    await page.evaluate(() => window.__memoryJar.rig.goTo('angleLeft', { instant: true }));
    await waitFrames(page, 6);
    await page.screenshot({ path: path.join(OUT, 'angle-left-print.png') });
    console.log('saved angle-left-print.png');

    await page.evaluate(() => window.__memoryJar.rig.goTo('eyeHeight', { instant: true }));
    await waitFrames(page, 6);
    await page.screenshot({ path: path.join(OUT, 'eye-height.png') });
    console.log('saved eye-height.png');

    await ctxD.close();

    // Mobile 390x844
    const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: 'reduce' });
    const pageM = await ctxM.newPage();
    pageM.on('console', (m) => { if (m.type() === 'error') errors.push(`[mobile console] ${m.text()}`); });
    await pageM.goto(`${URL}/?seed=60`, { waitUntil: 'networkidle' });
    await pageM.waitForFunction(() => window.__memoryJar?.director?.state?.get?.() === 'IDLE', { timeout: 25000 });
    await waitFrames(pageM, 6);
    await pageM.screenshot({ path: path.join(OUT, 'idle-mobile.png') });
    console.log('saved idle-mobile.png');
    await ctxM.close();

    console.log(`TOTAL ERRORS: ${errors.length}`);
    for (const e of errors) console.error('ERROR:', e);
    if (errors.length > 0) process.exitCode = 1;
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}

run().catch((err) => { console.error(err); process.exit(1); });
