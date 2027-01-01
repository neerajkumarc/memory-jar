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

const MIN_LOADER_MS = 2800;
const QUOTE_CADENCE_MS = 3400;
const QUOTE_LEAVE_MS = 380;

export function createLoadingOverlay(root) {
  // Shuffle a copy of quotes once per session and start at a random index so we cycle sequentially without repeats
  const quotes = LOADER_QUOTES.slice();
  for (let i = quotes.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [quotes[i], quotes[j]] = [quotes[j], quotes[i]];
  }
  let quoteIndex = Math.floor(Math.random() * quotes.length);

  // Reuse the pre-rendered #boot-loader from index.html so there is zero flash of content before JS runs
  const existing = document.getElementById('boot-loader');
  const el = existing ?? document.createElement('div');
  el.className = 'mj-loader';
  el.setAttribute('aria-busy', 'true');
  el.innerHTML = `
    <div class="mj-loader-quote" aria-label=""></div>
    <div class="mj-loader-progress" role="progressbar" aria-label="Loading" aria-valuemin="0" aria-valuemax="100" aria-valuenow="0">
      <span class="mj-loader-progress-fill" aria-hidden="true"></span>
    </div>
  `;
  if (!el.parentElement) root.appendChild(el);

  const progressEl = el.querySelector('.mj-loader-progress');
  const fillEl = el.querySelector('.mj-loader-progress-fill');
  const quoteEl = el.querySelector('.mj-loader-quote');

  const prefersReducedMotion =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  let removeTimer = 0;
  let finishTimer = 0;
  let entryTimer = 0;
  let quoteTimer = 0;
  let quoteTransitionTimer = 0;
  let hidden = false;
  let loadComplete = false;
  let revealCallback = null;
  let phase = prefersReducedMotion ? 'done' : 'entry'; // 'entry' | 'creep' | 'done'
  let entryResolve = null;
  let transitionEndHandler = null;
  const entryReady = new Promise((resolve) => {
    entryResolve = resolve;
  });

  const showQuote = (index, animate) => {
    if (!quoteEl) return;
    const lines = quotes[index];
    const lineDur = 0.95;
    const lineStagger = 0.85;
    const linesHtml = lines
      .map((line, i) => {
        const style = animate
          ? ` style="animation-delay:${(i * lineStagger).toFixed(2)}s;animation-duration:${lineDur.toFixed(2)}s"`
          : '';
        return `<span class="mj-loader-line"${style}>${line}</span>`;
      })
      .join('');
    quoteEl.innerHTML = linesHtml;
    quoteEl.setAttribute('aria-label', lines.join(' '));
    quoteEl.classList.remove('is-leaving');
    quoteEl.classList.toggle('is-entering', !!animate);
  };

  const scheduleQuoteRotation = () => {
    if (quoteTimer) {
      clearTimeout(quoteTimer);
      quoteTimer = 0;
    }
    quoteTimer = window.setTimeout(function rotateQuote() {
      quoteTimer = 0;
      if (hidden || loadComplete || !quoteEl) return;
      quoteEl.classList.add('is-leaving');
      if (quoteTransitionTimer) clearTimeout(quoteTransitionTimer);
      quoteTransitionTimer = window.setTimeout(() => {
        quoteTransitionTimer = 0;
        if (hidden || loadComplete || !quoteEl) return;
        quoteIndex = (quoteIndex + 1) % quotes.length;
        showQuote(quoteIndex, true);
        scheduleQuoteRotation();
      }, QUOTE_LEAVE_MS);
    }, QUOTE_CADENCE_MS);
  };

  showQuote(quoteIndex, true);
  scheduleQuoteRotation();

  const setAria = (pct) => {
    progressEl?.setAttribute('aria-valuenow', String(pct));
  };

  const readCurrentScale = () => {
    if (!fillEl) return 0;
    const transform = window.getComputedStyle(fillEl).transform;
    if (!transform || transform === 'none') return 0;
    try {
      if (typeof DOMMatrixReadOnly === 'function') {
        const m = new DOMMatrixReadOnly(transform);
        if (Number.isFinite(m.a)) return Math.max(0, Math.min(1, m.a));
      }
    } catch {
      // fall through to regex parsing
    }
    const match = /matrix\(([^)]+)\)/.exec(transform);
    if (match) {
      const a = parseFloat(match[1].split(',')[0]);
      if (Number.isFinite(a)) return Math.max(0, Math.min(1, a));
    }
    return 0;
  };

  const clearProgressListeners = () => {
    if (fillEl) {
      fillEl.removeEventListener('animationend', onAnimationEnd);
      if (transitionEndHandler) {
        fillEl.removeEventListener('transitionend', transitionEndHandler);
        transitionEndHandler = null;
      }
    }
  };

  const reveal = () => {
    if (hidden) return;
    hidden = true;
    phase = 'done';
    if (removeTimer) clearTimeout(removeTimer);
    if (finishTimer) clearTimeout(finishTimer);
    if (entryTimer) clearTimeout(entryTimer);
    if (quoteTimer) clearTimeout(quoteTimer);
    if (quoteTransitionTimer) clearTimeout(quoteTransitionTimer);
    removeTimer = 0;
    finishTimer = 0;
    entryTimer = 0;
    quoteTimer = 0;
    quoteTransitionTimer = 0;
    clearProgressListeners();
    setAria(100);
    el.setAttribute('aria-busy', 'false');
    const cb = revealCallback;
    revealCallback = null;
    cb?.();
    el.classList.add('is-hidden');
    removeTimer = window.setTimeout(() => el.remove(), 520);
  };

  const finishEntry = () => {
    if (phase !== 'entry') return;
    phase = 'creep';
    if (entryTimer) {
      clearTimeout(entryTimer);
      entryTimer = 0;
    }
    el.classList.remove('is-filling');
    el.classList.add('is-creeping');
    setAria(90);
    const resolve = entryResolve;
    entryResolve = null;
    resolve?.();
  };

  function onAnimationEnd(e) {
    if (e.target !== fillEl) return;
    if (e.animationName && e.animationName !== 'mj-loader-fill') return;
    finishEntry();
  }

  const startFinish = () => {
    if (hidden || phase === 'done') return;
    const current = readCurrentScale();
    phase = 'done';
    el.classList.remove('is-filling', 'is-creeping');
    if (fillEl) {
      // Pin the interpolated value, force a reflow, then let the base CSS transition sweep to 100%
      fillEl.style.transform = `scaleX(${current})`;
      void fillEl.offsetWidth;
      fillEl.style.transform = 'scaleX(1)';
    }
    setAria(100);
    const finish = () => {
      if (finishTimer) {
        clearTimeout(finishTimer);
        finishTimer = 0;
      }
      if (fillEl && transitionEndHandler) {
        fillEl.removeEventListener('transitionend', transitionEndHandler);
        transitionEndHandler = null;
      }
      reveal();
    };
    transitionEndHandler = (e) => {
      if (e.target !== fillEl) return;
      if (e.propertyName && e.propertyName !== 'transform') return;
      finish();
    };
    fillEl?.addEventListener('transitionend', transitionEndHandler);
    finishTimer = window.setTimeout(finish, 600);
  };

  if (!prefersReducedMotion) {
    el.classList.add('is-filling');
    fillEl?.addEventListener('animationend', onAnimationEnd);
    entryTimer = window.setTimeout(finishEntry, MIN_LOADER_MS + 150);
    setAria(0);
  } else {
    phase = 'done';
    setAria(0);
  }

  return {
    hide(onReveal) {
      if (hidden || loadComplete) return;
      loadComplete = true;
      revealCallback = onReveal ?? null;
      if (prefersReducedMotion) {
        if (fillEl) fillEl.style.transform = 'scaleX(1)';
        setAria(100);
        reveal();
        return;
      }
      if (phase === 'entry') {
        entryReady.then(() => {
          if (hidden) return;
          startFinish();
        });
      } else {
        startFinish();
      }
    },
    remove() {
      hidden = true;
      phase = 'done';
      if (removeTimer) clearTimeout(removeTimer);
      if (finishTimer) clearTimeout(finishTimer);
      if (entryTimer) clearTimeout(entryTimer);
      if (quoteTimer) clearTimeout(quoteTimer);
      if (quoteTransitionTimer) clearTimeout(quoteTransitionTimer);
      removeTimer = 0;
      finishTimer = 0;
      entryTimer = 0;
      quoteTimer = 0;
      quoteTransitionTimer = 0;
      clearProgressListeners();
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
