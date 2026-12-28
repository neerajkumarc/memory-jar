/**
 * UI & Debug helper:
 * - Warm loading fade-in overlay controlled by Three.js LoadingManager
 * - Optional ?debug lil-gui panel (exposure, tone mapping, lights, glass, lid, camera, post, quality)
 */

const LOADER_QUOTES = [
  ['Collect moments, not things'],
  ['Life is a collection of moments.'],
  ['Today is a memory in the making.'],
  ['The little things are the big things.'],
  ['We forget days, not feelings.'],
  ['Hearts remember what minds forget.'],
  ['Some moments last a lifetime.'],
  ['Every moment happens only once.'],
  ['A good memory never gets old.'],
  ['Joy is worth keeping.'],
];

const MIN_LOADER_MS = 3500;

export function createLoadingOverlay(root) {
  const lines = LOADER_QUOTES[Math.floor(Math.random() * LOADER_QUOTES.length)];
  const lineDur = lines.length > 1 ? 0.95 : 1.35;
  const lineStagger = 0.85;
  const startedAt = performance.now();

  // Reuse the pre-rendered #boot-loader from index.html so there is zero flash of content before JS runs
  const existing = document.getElementById('boot-loader');
  const el = existing ?? document.createElement('div');
  el.className = 'mj-loader';
  el.setAttribute('aria-busy', 'true');
  const linesHtml = lines
    .map(
      (line, i) =>
        `<span class="mj-loader-line" style="animation-delay:${(i * lineStagger).toFixed(2)}s;animation-duration:${lineDur.toFixed(2)}s">${line}</span>`,
    )
    .join('');
  el.innerHTML = `
    <div class="mj-loader-quote" aria-label="${lines.join(' ')}">${linesHtml}</div>
    <div class="mj-loader-progress" role="progressbar" aria-label="Loading" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
      <span class="mj-loader-progress-fill" aria-hidden="true"></span>
    </div>
  `;
  if (!el.parentElement) root.appendChild(el);

  const progressEl = el.querySelector('.mj-loader-progress');
  const fillEl = el.querySelector('.mj-loader-progress-fill');

  let rafId = 0;
  let removeTimer = 0;
  let finishTimer = 0;
  let hidden = false;
  let loadComplete = false;
  let revealCallback = null;
  let realProgress = 0;
  let displayedProgress = 0;
  let lastAriaPct = -1;
  let lastTick = startedAt;

  const renderProgress = (value) => {
    if (!fillEl || !progressEl) return;
    const clamped = Math.max(0, Math.min(1, value));
    fillEl.style.transform = `scaleX(${clamped.toFixed(4)})`;
    const pct = Math.round(clamped * 100);
    if (pct !== lastAriaPct) {
      lastAriaPct = pct;
      progressEl.setAttribute('aria-valuenow', String(pct));
    }
  };

  const reveal = () => {
    if (hidden) return;
    hidden = true;
    if (rafId) {
      cancelAnimationFrame(rafId);
      rafId = 0;
    }
    if (finishTimer) {
      clearTimeout(finishTimer);
      finishTimer = 0;
    }
    renderProgress(1);
    el.setAttribute('aria-busy', 'false');
    const cb = revealCallback;
    revealCallback = null;
    cb?.();
    el.classList.add('is-hidden');
    removeTimer = window.setTimeout(() => el.remove(), 680);
  };

  const tick = (now) => {
    rafId = 0;
    if (hidden) return;
    const dt = Math.max(0.008, Math.min(0.06, (now - lastTick) / 1000));
    lastTick = now;

    const elapsed = now - startedAt;
    const timeProgress = Math.min(1, elapsed / MIN_LOADER_MS);

    let target;
    if (loadComplete) {
      // Smoothly finish to 100% right at the 3.5s mark (or briskly if loading took longer than 3.5s)
      target = elapsed >= MIN_LOADER_MS ? 1 : timeProgress;
    } else {
      // Cap honestly at 94% until loading finishes, and pace smoothly with elapsed time so it never stalls near 90%
      const measured = realProgress > 0 ? realProgress * 0.94 : 0.12;
      target = Math.min(0.94, Math.min(timeProgress, measured));
    }

    // Never jump backwards; smoothly catch up to target
    if (target > displayedProgress) {
      const rate = loadComplete && elapsed >= MIN_LOADER_MS ? 8.5 : 4.2;
      displayedProgress = Math.min(target, displayedProgress + (target - displayedProgress) * (1 - Math.exp(-dt * rate)));
      // Ensure tiny remaining gap converges cleanly to 1.0 when complete
      if (loadComplete && timeProgress >= 1 && 1 - displayedProgress < 0.015) {
        displayedProgress = 1;
      }
    }

    renderProgress(displayedProgress);

    if (loadComplete && elapsed >= MIN_LOADER_MS && displayedProgress >= 0.995) {
      if (!finishTimer) {
        finishTimer = window.setTimeout(reveal, 120);
      }
      return;
    }

    rafId = requestAnimationFrame(tick);
  };

  const setProgress = (fraction) => {
    if (hidden) return;
    const v = Math.max(0, Math.min(1, Number(fraction) || 0));
    if (v > realProgress) realProgress = v;
  };

  rafId = requestAnimationFrame(tick);

  return {
    setProgress,
    hide(onReveal) {
      if (hidden || loadComplete) return;
      loadComplete = true;
      realProgress = 1;
      revealCallback = onReveal ?? null;
      if (!rafId) {
        lastTick = performance.now();
        rafId = requestAnimationFrame(tick);
      }
    },
    remove() {
      if (rafId) cancelAnimationFrame(rafId);
      if (removeTimer) clearTimeout(removeTimer);
      if (finishTimer) clearTimeout(finishTimer);
      rafId = 0;
      removeTimer = 0;
      finishTimer = 0;
      el.remove();
    },
  };
}

/**
 * Mount the ?debug lil-gui tuning panel.
 */
export async function createDebugPanel({ rendererCtrl, lighting, jar, post, camera, animation, bus, initialQuality, onQuality }) {
  const { default: GUI } = await import('lil-gui');
  const gui = new GUI({ title: 'Memory Jar · ?debug' });

  const badge = document.createElement('div');
  badge.className = 'debug-badge';
  badge.textContent = `IDLE · ?debug · ${initialQuality}`;
  document.body.appendChild(badge);
  bus.on('state:change', (s) => { badge.textContent = `${s} · ?debug · ${post.getQuality()}`; });

  const colorFolder = gui.addFolder('Renderer & Colour');
  const cState = {
    toneMapping: rendererCtrl.getToneMapping(),
    exposure: rendererCtrl.renderer.toneMappingExposure,
    quality: initialQuality,
  };
  colorFolder.add(cState, 'toneMapping', ['Neutral', 'ACESFilmic', 'AgX']).onChange((v) => rendererCtrl.setToneMapping(v));
  colorFolder.add(cState, 'exposure', 0.4, 2.0, 0.02).onChange((v) => { rendererCtrl.renderer.toneMappingExposure = v; });
  colorFolder.add(cState, 'quality', ['high', 'med', 'low']).onChange((v) => onQuality(v));

  const lightFolder = gui.addFolder('Lighting');
  lightFolder.add(lighting.keyLight, 'intensity', 0, 6, 0.05).name('Key Sun');
  lightFolder.add(lighting.hemiLight, 'intensity', 0, 2, 0.05).name('Hemi Fill');
  lightFolder.add(lighting.windowLight, 'intensity', 0, 8, 0.1).name('Window Glow');
  lightFolder.add(lighting.rimLight, 'intensity', 0, 3, 0.05).name('Rim Light');
  lightFolder.add(lighting.lanternPoint, 'intensity', 0, 8, 0.1).name('Lantern Glow');

  const glassFolder = gui.addFolder('Glass & Silver Lid');
  glassFolder.add(jar.glassMaterial, 'roughness', 0.02, 0.4, 0.005).name('Glass rough');
  glassFolder.add(jar.glassMaterial, 'thickness', 0.01, 0.2, 0.005).name('Wall thickness');
  glassFolder.add(jar.glassMaterial, 'attenuationDistance', 0.5, 10, 0.1).name('Attenuation dist');
  glassFolder.add(jar.glassMaterial, 'envMapIntensity', 0.2, 2.5, 0.05).name('Glass env');
  glassFolder.add(jar.lidMaterials.lidTopMat, 'roughness', 0.08, 0.6, 0.01).name('Silver rough');
  glassFolder.add(jar.lidMaterials.lidTopMat, 'anisotropy', 0, 1, 0.02).name('Lid anisotropy');
  glassFolder.add({ open: () => jar.openLid() }, 'open').name('Open lid to sill');
  glassFolder.add({ close: () => jar.closeLid() }, 'close').name('Close lid');
  glassFolder.add({ bump: () => jar.bump(1.0) }, 'bump').name('Tap / wobble jar');

  const postFolder = gui.addFolder('Post-Processing');
  postFolder.add(post.bloomPass, 'enabled').name('Bloom');
  postFolder.add(post.bloomPass, 'strength', 0, 0.6, 0.01).name('Bloom strength');
  postFolder.add(post.bloomPass, 'threshold', 0.5, 2.0, 0.05).name('Bloom threshold');
  postFolder.add(post.gtaoPass, 'enabled').name('GTAO');
  postFolder.add(post.bokehPass, 'enabled').name('Bokeh DoF');
  postFolder.add(post.gradePass.uniforms.uVignette, 'value', 0, 0.45, 0.01).name('Vignette');

  const camFolder = gui.addFolder('Camera');
  camFolder.add(camera, 'fov', 22, 50, 0.5).onChange(() => {
    camera.updateProjectionMatrix();
    animation.resize();
  });

  gui.close();
  return { gui, badge };
}
