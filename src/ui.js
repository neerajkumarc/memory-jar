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

export function createLoadingOverlay(root) {
  const lines = LOADER_QUOTES[Math.floor(Math.random() * LOADER_QUOTES.length)];
  const lineDur = lines.length > 1 ? 0.95 : 1.35;
  const lineStagger = 0.85;
  const writeDoneMs = ((lines.length - 1) * lineStagger + lineDur) * 1000;
  const reduced = typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const minVisibleUntil = performance.now() + (reduced ? 0 : writeDoneMs + 1000);

  const el = document.createElement('div');
  el.className = 'mj-loader';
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
  root.appendChild(el);

  const progressEl = el.querySelector('.mj-loader-progress');
  const fillEl = el.querySelector('.mj-loader-progress-fill');

  let waitTimer = 0;
  let removeTimer = 0;
  let slowTimer = 0;
  let hidden = false;
  let maxPct = 0;

  const setProgress = (fraction) => {
    if (hidden || !fillEl || !progressEl) return;
    const pct = Math.max(maxPct, Math.min(100, Math.round((Number(fraction) || 0) * 100)));
    maxPct = pct;
    fillEl.style.transform = `scaleX(${(pct / 100).toFixed(3)})`;
    progressEl.setAttribute('aria-valuenow', String(pct));
    if (pct > 0) el.classList.add('has-progress');
  };

  const slowDelayMs = reduced ? 900 : writeDoneMs + 250;
  slowTimer = window.setTimeout(() => {
    slowTimer = 0;
    if (!hidden) el.classList.add('is-slow');
  }, slowDelayMs);

  const reveal = (onReveal) => {
    if (hidden) return;
    hidden = true;
    if (slowTimer) {
      clearTimeout(slowTimer);
      slowTimer = 0;
    }
    onReveal?.();
    el.classList.add('is-hidden');
    removeTimer = window.setTimeout(() => el.remove(), 680);
  };

  return {
    setProgress,
    hide(onReveal) {
      if (hidden || waitTimer) return;
      setProgress(1);
      const remaining = Math.max(0, minVisibleUntil - performance.now());
      if (remaining <= 0) {
        reveal(onReveal);
      } else {
        waitTimer = window.setTimeout(() => {
          waitTimer = 0;
          reveal(onReveal);
        }, remaining);
      }
    },
    remove() {
      if (waitTimer) clearTimeout(waitTimer);
      if (removeTimer) clearTimeout(removeTimer);
      if (slowTimer) clearTimeout(slowTimer);
      waitTimer = 0;
      removeTimer = 0;
      slowTimer = 0;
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
