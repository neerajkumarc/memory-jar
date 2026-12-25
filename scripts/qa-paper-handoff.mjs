import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { launchBrowser } from './browser.js';

const PORT = 4181;
const URL = `http://localhost:${PORT}`;
const OUT = path.resolve('screenshots/paper-handoff');
fs.mkdirSync(OUT, { recursive: true });

function startPreview() {
  return new Promise((resolve, reject) => {
    const proc = spawn('npx', ['vite', 'preview', '--port', String(PORT), '--strictPort'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let ready = false;
    const onData = (b) => { if (!ready && b.toString().includes(`:${PORT}`)) { ready = true; resolve(proc); } };
    proc.stdout.on('data', onData);
    proc.stderr.on('data', onData);
    proc.on('error', reject);
    setTimeout(() => { if (!ready) resolve(proc); }, 3000);
  });
}

async function waitFrames(page, n = 4) {
  await page.evaluate(async (c) => {
    for (let i = 0; i < c; i++) {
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
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(e.message));

    await page.goto(`${URL}/?demo=40`, { waitUntil: 'networkidle' });
    await page.waitForFunction(() => window.__memoryJar?.animation?.state?.get?.() === 'IDLE', { timeout: 25000 });
    await waitFrames(page, 4);
    await page.screenshot({ path: path.join(OUT, 'idle-desktop.png') });
    console.log('saved idle-desktop.png');

    // Click Write button and wait for HTML editor to finish lifting & crossfading in
    await page.click('.mj-hud-bottom .mj-btn-primary');
    await page.waitForFunction(() => {
      const ov = document.querySelector('.mj-editor-overlay');
      return ov && !ov.hidden && parseFloat(getComputedStyle(ov).opacity) > 0.98;
    }, { timeout: 25000 });
    await page.fill('.mj-editor-textarea', 'Today the golden hour light fell gently across the oak desk.\nEvery single line now sits right on the ruled paper!\nAnd I can drag or resize photos anywhere I like.');
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(OUT, 'editor-open.png') });
    console.log('saved editor-open.png');
    await ctx.close();

    console.log('TOTAL ERRORS:', errors.length);
    for (const e of errors) console.error('ERR:', e);
    if (errors.length) process.exitCode = 1;
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }
}
run().catch((e) => { console.error(e); process.exit(1); });
