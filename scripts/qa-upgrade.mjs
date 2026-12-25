import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { launchBrowser } from './browser.js';

const PORT = 4179;
const URL = `http://localhost:${PORT}`;
const OUT = path.resolve('screenshots/upgrade');
fs.mkdirSync(OUT, { recursive: true });

function startPreview() {
  return new Promise((resolve, reject) => {
    const proc = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let ready = false;
    const onData = (buf) => {
      if (!ready && buf.toString().includes(`:${PORT}`)) {
        ready = true;
        resolve(proc);
      }
    };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.on('error', reject);
    setTimeout(() => { if (!ready) resolve(proc); }, 3000);
  });
}

async function waitFrames(page, n = 4) {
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
    // 1) Landscape 1920x1080 (?demo=40)
    const ctxD = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const page = await ctxD.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(`[1920 console] ${m.text()}`); });
    page.on('pageerror', (e) => errors.push(`[1920 pageerror] ${e.message}`));

    await page.goto(`${URL}/?demo=40`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__memoryJar?.animation?.state?.get?.() === 'IDLE', { timeout: 30000 });
    await waitFrames(page, 4);
    await page.screenshot({ path: path.join(OUT, 'desktop-1920x1080-neutral.png') });
    console.log('saved desktop-1920x1080-neutral.png');

    // Compare ACESFilmicToneMapping
    await page.evaluate(() => window.__memoryJar.rendererCtrl.setToneMapping('ACESFilmic'));
    await waitFrames(page, 3);
    await page.screenshot({ path: path.join(OUT, 'desktop-1920x1080-aces.png') });
    console.log('saved desktop-1920x1080-aces.png');
    await page.evaluate(() => window.__memoryJar.rendererCtrl.setToneMapping('Neutral'));

    // Close-up of jar, silver lid, twine, bow & tag
    await page.evaluate(() => {
      const m = window.__memoryJar;
      m.camera.fov = 30;
      m.camera.updateProjectionMatrix();
      m.animation.setBasePose(
        m.camera.position.clone().set(0.35, 1.85, 2.95),
        m.camera.position.clone().set(0.08, 1.32, 0.0),
      );
    });
    await waitFrames(page, 3);
    await page.screenshot({ path: path.join(OUT, 'desktop-close-jar.png') });
    console.log('saved desktop-close-jar.png');

    // Restore pose & open lid onto oak sill
    await page.evaluate(() => {
      const m = window.__memoryJar;
      m.camera.fov = 32;
      m.camera.updateProjectionMatrix();
      m.animation.resize();
      const tl = m.jar.openLid();
      tl.progress(1);
    });
    await waitFrames(page, 3);
    await page.screenshot({ path: path.join(OUT, 'desktop-lid-open.png') });
    console.log('saved desktop-lid-open.png');
    await ctxD.close();

    // 2) Portrait 390x844 (?demo=40)
    const ctxM = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
    const pageM = await ctxM.newPage();
    pageM.on('console', (m) => { if (m.type() === 'error') errors.push(`[390 console] ${m.text()}`); });
    pageM.on('pageerror', (e) => errors.push(`[390 pageerror] ${e.message}`));

    await pageM.goto(`${URL}/?demo=40`, { waitUntil: 'networkidle' });
    await pageM.waitForFunction(() => window.__memoryJar?.animation?.state?.get?.() === 'IDLE', { timeout: 30000 });
    await waitFrames(pageM, 4);
    await pageM.screenshot({ path: path.join(OUT, 'mobile-390x844-demo40.png') });
    console.log('saved mobile-390x844-demo40.png');
    await ctxM.close();

    // 3) Empty jar check (no fake waterline!)
    const ctxE = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const pageE = await ctxE.newPage();
    pageE.on('console', (m) => { if (m.type() === 'error') errors.push(`[empty console] ${m.text()}`); });
    await pageE.goto(`${URL}/`, { waitUntil: 'networkidle' });
    await pageE.waitForFunction(() => window.__memoryJar?.animation?.state?.get?.() === 'IDLE', { timeout: 30000 });
    await waitFrames(pageE, 3);
    await pageE.screenshot({ path: path.join(OUT, 'desktop-1920x1080-empty.png') });
    console.log('saved desktop-1920x1080-empty.png');
    await ctxE.close();

    console.log(`TOTAL ERRORS: ${errors.length}`);
    for (const e of errors) console.error('ERROR:', e);
    if (errors.length > 0) process.exitCode = 1;
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}

run().catch((err) => { console.error(err); process.exit(1); });
