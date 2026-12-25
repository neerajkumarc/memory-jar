import * as THREE from 'three';
import { parseDebug } from './core/debug.js';
import { createBus } from './core/events.js';
import { createRenderer } from './renderer.js';
import { createLighting } from './lighting.js';
import { createEnvironment } from './environment.js';
import { createJar } from './jar.js';
import { createPhysicsWorld } from './physics.js';
import { createNotes } from './notes.js';
import { createAnimationSystem } from './animation.js';
import { createPostProcessing } from './post-processing.js';
import { createJournal } from './data/journal.js';
import { createLoadingOverlay, createDebugPanel } from './ui.js';

async function boot() {
  const flags = parseDebug();
  const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('stage'));
  const root = /** @type {HTMLElement} */ (document.getElementById('ui-root'));

  const loaderOverlay = createLoadingOverlay(root);
  await document.fonts.ready;

  // Shared LoadingManager so the scene fades in cleanly once every texture/HDRI is ready
  const loadingManager = new THREE.LoadingManager();
  let loadDone = false;
  const markLoaded = () => {
    if (loadDone) return;
    loadDone = true;
    loaderOverlay.hide();
    canvas.classList.add('is-ready');
  };
  loadingManager.onLoad = markLoaded;
  // Safety fallback in case a texture is cached synchronously or fails
  setTimeout(markLoaded, 4500);

  const rendererCtrl = createRenderer(canvas);
  const { renderer } = rendererCtrl;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.08, 60);
  const bus = createBus();

  const lighting = await createLighting(scene, renderer, loadingManager);
  const environment = createEnvironment(scene, renderer, loadingManager);
  // Align lantern PointLight & lattice SpotLight.map accurately to the ceramic lantern core
  lighting.setLanternPosition(environment.lanternLightPos);

  const jar = createJar(loadingManager, { sillRestPos: environment.lidRestSpot });
  scene.add(jar.group);

  const physics = await createPhysicsWorld();
  const notes = createNotes({ physics, scene, loadingManager });
  const journal = createJournal({ dateKey: flags.dateKey, seed: flags.seed, bus });
  const post = createPostProcessing(renderer, scene, camera);

  // Adaptive quality tier starting point
  const isMobile = typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches;
  const lowCores = typeof navigator.hardwareConcurrency === 'number'
    && navigator.hardwareConcurrency > 0
    && navigator.hardwareConcurrency <= 4;
  let currentQuality = isMobile || lowCores ? 'med' : 'high';

  function applyQuality(level) {
    currentQuality = level;
    rendererCtrl.setQuality(level);
    post.setQuality(level);
    lighting.setQuality(level);
    jar.setQuality(level);
  }
  applyQuality(currentQuality);

  const animation = createAnimationSystem({
    flags,
    scene,
    camera,
    bus,
    jar,
    notes,
    journal,
    environment,
    lighting,
    root,
    canvas,
    onShadowDirty: () => rendererCtrl.requestShadowUpdate(),
  });

  await animation.start();

  // Force one clean shadow-baked render right before fade-in
  rendererCtrl.requestShadowUpdate();
  animation.update(0.016);
  post.render(0.016);
  markLoaded();

  // Ultra-cool adaptive render loop:
  // - 0 fps when tab is hidden OR HTML editor/reader covers the screen
  // - 60 fps while animating, unscrewing lid, dropping notes, or moving pointer
  // - ~18 fps gentle ambient breathing when calmly idle (3.3x cooler GPU!)
  // - Shadow map ONLY re-bakes while lid moves or notes are active!
  const clock = new THREE.Clock();
  let rafId = 0;
  let idleTimer = 0;
  let running = true;
  let lastPointerAt = 0;
  const IDLE_FRAME_MS = 56; // ~18 fps ambient sway/flicker/dust
  const ACTIVE_WINDOW_MS = 1200;

  function onActivity() {
    lastPointerAt = performance.now();
    if (!document.hidden && running && idleTimer) {
      clearTimeout(idleTimer);
      idleTimer = 0;
      clock.getDelta();
      rafId = requestAnimationFrame(frame);
    }
  }

  function scheduleNext(fast) {
    if (!running || document.hidden) return;
    if (fast) {
      rafId = requestAnimationFrame(frame);
    } else {
      idleTimer = window.setTimeout(() => {
        idleTimer = 0;
        if (running && !document.hidden) rafId = requestAnimationFrame(frame);
      }, IDLE_FRAME_MS);
    }
  }

  function frame() {
    if (!running || document.hidden) return;
    const state = animation.state.get();
    const activeAnim = Boolean(animation.isActive?.());
    // Pause GPU completely ONLY after the paper-rise/unfold animation settles and HTML overlay covers the screen!
    // Fully stop scheduling until bus 'state:change' or user activity wakes us back up.
    if (!activeAnim && (state === 'WRITING' || state === 'READING')) {
      return;
    }

    const dt = Math.min(clock.getDelta(), 0.08);
    const pointerHot = performance.now() - lastPointerAt < ACTIVE_WINDOW_MS;

    // Only re-render shadow map when shadow-casting objects are actually moving!
    if (animation.needsShadowUpdate ? animation.needsShadowUpdate() : activeAnim) {
      rendererCtrl.requestShadowUpdate();
    }

    animation.update(dt);
    post.render(dt);

    const reduced = typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduced && !activeAnim && !pointerHot) {
      // Static calm mode for reduced motion: wake only on activity
      return;
    }
    scheduleNext(activeAnim || pointerHot);
  }

  function onVisibilityChange() {
    if (document.hidden) {
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (idleTimer) clearTimeout(idleTimer);
      rafId = 0;
      idleTimer = 0;
    } else if (!running) {
      running = true;
      lastPointerAt = performance.now();
      clock.getDelta();
      rafId = requestAnimationFrame(frame);
    }
  }

  function onResize() {
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    rendererCtrl.resize(w, h);
    post.resize(w, h);
    animation.resize();
    rendererCtrl.requestShadowUpdate();
    onActivity();
  }

  function onContextLost(e) {
    e.preventDefault();
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    if (idleTimer) clearTimeout(idleTimer);
    rafId = 0;
    idleTimer = 0;
  }

  function onContextRestored() {
    rendererCtrl.requestShadowUpdate();
    if (jar.refreshTag) jar.refreshTag();
    running = !document.hidden;
    if (running) {
      lastPointerAt = performance.now();
      clock.getDelta();
      rafId = requestAnimationFrame(frame);
    }
  }

  const wakeEvents = ['pointermove', 'pointerdown', 'touchstart', 'keydown', 'wheel'];
  for (const evt of wakeEvents) window.addEventListener(evt, onActivity, { passive: true });
  bus.on('state:change', onActivity);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('resize', onResize);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

  if (!document.hidden) {
    clock.getDelta();
    rafId = requestAnimationFrame(frame);
  }

  // Optional ?debug lil-gui panel
  let debugHandles = null;
  if (flags.debug) {
    debugHandles = await createDebugPanel({
      rendererCtrl,
      lighting,
      jar,
      post,
      camera,
      animation,
      bus,
      initialQuality: currentQuality,
      onQuality: applyQuality,
    });
  }

  // Expose lightweight debug/QA inspection handle
  window.__memoryJar = {
    flags,
    renderer,
    rendererCtrl,
    scene,
    camera,
    lighting,
    environment,
    jar,
    notes,
    physics,
    journal,
    post,
    animation,
    director: animation,
    applyQuality,
    invalidate: () => {
      animation.update(0.016);
      post.render(0.016);
    },
  };

  window.addEventListener('pagehide', () => {
    running = false;
    if (rafId) cancelAnimationFrame(rafId);
    if (idleTimer) clearTimeout(idleTimer);
    for (const evt of wakeEvents) window.removeEventListener(evt, onActivity);
    document.removeEventListener('visibilitychange', onVisibilityChange);
    window.removeEventListener('resize', onResize);
    renderer.domElement.removeEventListener('webglcontextlost', onContextLost, false);
    renderer.domElement.removeEventListener('webglcontextrestored', onContextRestored, false);
    debugHandles?.gui?.destroy?.();
    debugHandles?.badge?.remove?.();
    animation.dispose();
    notes.dispose();
    physics.dispose();
    jar.dispose();
    environment.dispose();
    lighting.dispose();
    post.dispose();
    rendererCtrl.dispose();
  });
}

boot().catch((err) => {
  console.error('[memory-jar] boot failed', err);
  const root = document.getElementById('ui-root');
  if (root) root.innerHTML = `<div class="debug-badge">Boot error: ${String(err?.message ?? err)}</div>`;
});
