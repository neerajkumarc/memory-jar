import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { launchBrowser } from './browser.js';

const PORT = 4175;
const URL = `http://localhost:${PORT}`;

function parseOutArg() {
  const idx = process.argv.indexOf('--out');
  if (idx !== -1 && process.argv[idx + 1]) {
    return path.resolve(process.argv[idx + 1]);
  }
  return path.resolve('scripts/baseline-phase0.json');
}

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
    setTimeout(() => { if (!ready) resolve(proc); }, 3000);
  });
}

const SCENARIOS = [
  { name: 'empty-desktop', query: '?date=2026-12-25', viewport: { width: 1920, height: 1080 }, hasTouch: false },
  { name: 'empty-mobile', query: '?date=2026-12-25', viewport: { width: 390, height: 844 }, hasTouch: true },
  { name: 'seed365-desktop', query: '?seed=365', viewport: { width: 1920, height: 1080 }, hasTouch: false },
  { name: 'seed365-mobile', query: '?seed=365', viewport: { width: 390, height: 844 }, hasTouch: true },
  { name: 'seed365-mobile-low', query: '?seed=365&tier=low', viewport: { width: 390, height: 844 }, hasTouch: true },
  { name: 'seed365-desktop-high', query: '?seed=365&tier=high', viewport: { width: 1920, height: 1080 }, hasTouch: false },
  { name: 'seed365-desktop-med', query: '?seed=365&tier=med', viewport: { width: 1920, height: 1080 }, hasTouch: false },
  { name: 'seed365-desktop-low', query: '?seed=365&tier=low', viewport: { width: 1920, height: 1080 }, hasTouch: false },
  { name: 'seed365-mobile-high', query: '?seed=365&tier=high', viewport: { width: 390, height: 844 }, hasTouch: true },
  { name: 'seed365-mobile-med', query: '?seed=365&tier=med', viewport: { width: 390, height: 844 }, hasTouch: true },
];

async function measureScenario(browser, scenario) {
  const ctx = await browser.newContext({
    viewport: scenario.viewport,
    hasTouch: scenario.hasTouch,
  });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));

  const t0 = Date.now();
  await page.goto(`${URL}/${scenario.query}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => window.__memoryJar?.director?.state?.get?.() === 'IDLE', { timeout: 60000 });
  const loadTimeMs = Date.now() - t0;

  // Let a few frames settle
  await page.waitForTimeout(800);

  const metrics = await page.evaluate(async () => {
    const mj = window.__memoryJar;
    const renderer = mj.renderer;

    // Measure idle rAF cadence over ~2500ms
    const durationMs = 2500;
    const frameTimes = [];
    await new Promise((resolve) => {
      const start = performance.now();
      let last = start;
      function tick(now) {
        frameTimes.push(now - last);
        last = now;
        if (now - start >= durationMs) {
          resolve();
        } else {
          requestAnimationFrame(tick);
        }
      }
      requestAnimationFrame(tick);
    });
    // Drop first delta
    const samples = frameTimes.slice(1);
    const totalMs = samples.reduce((a, b) => a + b, 0);
    const avgFrameMs = samples.length > 0 ? totalMs / samples.length : 0;
    const fps = avgFrameMs > 0 ? 1000 / avgFrameMs : 0;

    // Count DB notes
    let dbNoteCount = null;
    try {
      dbNoteCount = await mj.journal?.countSealed?.();
    } catch {
      dbNoteCount = null;
    }

    // Find visible instancedMesh count
    let visibleNotes = null;
    if (mj.notes?.instancedMesh && typeof mj.notes.instancedMesh.count === 'number') {
      visibleNotes = mj.notes.instancedMesh.count;
    } else if (mj.scene?.traverse) {
      let maxInst = 0;
      let found = false;
      mj.scene.traverse((obj) => {
        if (obj.isInstancedMesh) {
          found = true;
          if (obj.count > maxInst) maxInst = obj.count;
        }
      });
      if (found) visibleNotes = maxInst;
    }

    const info = renderer?.info;
    let drawCalls = info?.render?.calls ?? null;
    let triangles = info?.render?.triangles ?? null;
    const prevAutoReset = info?.autoReset ?? true;
    if (info && mj.post?.render) {
      info.autoReset = false;
      info.reset();
      mj.post.render(0.016);
      drawCalls = info.render.calls;
      triangles = info.render.triangles;
      info.autoReset = prevAutoReset;
    }
    const canvas = document.querySelector('canvas');
    const mem = performance.memory;

    return {
      tier: document.documentElement.dataset.tier || null,
      dpr: window.devicePixelRatio,
      rendererPR: renderer?.getPixelRatio?.() ?? null,
      canvasSize: canvas ? `${canvas.width}x${canvas.height}` : null,
      fps: Number(fps.toFixed(1)),
      avgFrameMs: Number(avgFrameMs.toFixed(1)),
      framesSampled: samples.length,
      drawCalls,
      triangles,
      textures: info?.memory?.textures ?? null,
      geometries: info?.memory?.geometries ?? null,
      programs: info?.programs?.length ?? null,
      autoReset: prevAutoReset,
      jsHeapMB: mem ? Number((mem.usedJSHeapSize / (1024 * 1024)).toFixed(2)) : null,
      dbNoteCount,
      visibleNotes,
    };
  });

  await ctx.close();
  return {
    name: scenario.name,
    query: scenario.query,
    viewport: `${scenario.viewport.width}x${scenario.viewport.height}`,
    loadTimeMs,
    ...metrics,
    errors,
  };
}

async function run() {
  const outPath = parseOutArg();
  const server = await startPreview();
  const browser = await launchBrowser();

  const results = [];
  try {
    for (const scenario of SCENARIOS) {
      console.log(`Running ${scenario.name} (${scenario.viewport.width}x${scenario.viewport.height} ${scenario.query})...`);
      const res = await measureScenario(browser, scenario);
      results.push(res);
      console.log(`  tier=${res.tier} pr=${res.rendererPR} canvas=${res.canvasSize} load=${res.loadTimeMs}ms fps=${res.fps} frame=${res.avgFrameMs}ms calls=${res.drawCalls} tris=${res.triangles} tex=${res.textures} geom=${res.geometries} prog=${res.programs} db=${res.dbNoteCount} vis=${res.visibleNotes} heap=${res.jsHeapMB}MB`);
    }
  } finally {
    await browser.close();
    server.kill('SIGTERM');
  }

  const report = {
    timestamp: new Date().toISOString(),
    results,
  };
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log(`\nSaved baseline report to ${outPath}`);
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
