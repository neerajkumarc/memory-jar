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
import { getStorage } from './data/storage.js';
import { QUALITY_STORAGE_KEY } from './data/backup.js';
import { prefersReducedMotion } from './core/motion.js';
import { validateRoomSelection } from './core/unlocks.js';
import {
  WINDOW_THEME_KEY,
  LAMP_STYLE_KEY,
  PLANT_STYLE_KEY,
  ROOM_DEFAULTS,
  getWindowPreset,
  normalizeRoomSettings,
} from './core/roomPresets.js';
import { createLoadingOverlay, createDebugPanel } from './ui.js';
import { initUiHaptics } from './ui/haptics.js';
import { initNativePlatform, resolveBackAction } from './native/platform.js';
import { showLockScreen, hideLockScreen, isLockScreenVisible } from './ui/lockScreen.js';
import { isPrivacyPolicyOpen, closePrivacyPolicy } from './ui/privacy.js';

const ROOM_SETTING_STORAGE_KEYS = {
  windowTheme: WINDOW_THEME_KEY,
  lampStyle: LAMP_STYLE_KEY,
  plantStyle: PLANT_STYLE_KEY,
};

const yieldToPaint = () => new Promise((resolve) => {
  if (typeof window.requestAnimationFrame === 'function') {
    requestAnimationFrame(() => setTimeout(resolve, 0));
  } else {
    setTimeout(resolve, 0);
  }
});

async function loadInitialPreferences() {
  try {
    const store = getStorage();
    const all = await store.settings.getAll();
    return {
      room: normalizeRoomSettings(all),
      quality: all?.quality ?? null,
    };
  } catch {
    try {
      return {
        room: normalizeRoomSettings({
          windowTheme: window.localStorage?.getItem(WINDOW_THEME_KEY),
          lampStyle: window.localStorage?.getItem(LAMP_STYLE_KEY),
          plantStyle: window.localStorage?.getItem(PLANT_STYLE_KEY),
        }),
        quality: window.localStorage?.getItem(QUALITY_STORAGE_KEY) ?? null,
      };
    } catch {
      return { room: { ...ROOM_DEFAULTS }, quality: null };
    }
  }
}

function resolveInitialQuality(flags, savedQuality, gl) {
  if (flags?.tier === 'low' || flags?.tier === 'med' || flags?.tier === 'high') {
    return flags.tier;
  }
  if (savedQuality === 'low' || savedQuality === 'med' || savedQuality === 'high') {
    return savedQuality;
  }

  const mem = Number(typeof navigator !== 'undefined' ? (/** @type {any} */ (navigator).deviceMemory || 0) : 0);
  const cores = Number(typeof navigator !== 'undefined' ? (navigator.hardwareConcurrency || 0) : 0);
  const maxTex = gl ? Number(gl.getParameter(gl.MAX_TEXTURE_SIZE) || 0) : 0;
  let rendererStr = '';
  if (gl) {
    try {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      if (ext) rendererStr = String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) || '');
    } catch {
      // ignore restricted WebGL debug info
    }
  }
  const weakGpuRe = /swiftshader|llvmpipe|software|adreno\s*(3|4|50[0-9]|51[0-9])|mali-(4|t[678]|g3|g5[12])|powervr\s*(sgx|ge8)/i;
  if (
    (mem > 0 && mem <= 2) ||
    (cores > 0 && cores <= 2) ||
    (maxTex > 0 && maxTex < 4096) ||
    (rendererStr && weakGpuRe.test(rendererStr))
  ) {
    return 'low';
  }
  if ((mem > 0 && mem <= 4) || (cores > 0 && cores <= 4)) {
    return 'med';
  }
  return 'high';
}

async function saveRoomSetting(key, value) {
  const storageKey = ROOM_SETTING_STORAGE_KEYS[key];
  if (!storageKey) return;
  try {
    await getStorage().settings.set(storageKey, String(value));
  } catch {
    try {
      window.localStorage?.setItem(storageKey, String(value));
    } catch {
      // ignore storage errors
    }
  }
}

async function boot() {
  const flags = parseDebug();
  const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('stage'));
  const root = /** @type {HTMLElement} */ (document.getElementById('ui-root'));

  const loaderOverlay = createLoadingOverlay(root);

  // Release native splash immediately so the warm WebView loader & any error messages are visible
  import('./native/features.js')
    .then((features) => {
      features.configureStatusBar?.();
      features.hideSplashScreen?.();
    })
    .catch(() => {});

  // Shared LoadingManager so the scene fades in cleanly once every texture/HDRI is ready
  const loadingManager = new THREE.LoadingManager();
  let loadDone = false;
  // The scene is only revealed after renderer.compileAsync() has run (programs pre-compiled).
  let sceneCompiled = false;
  const markLoaded = () => {
    if (loadDone) return;
    if (!sceneCompiled) return;
    loadDone = true;
    loaderOverlay.hide(() => {
      canvas.classList.add('is-ready');
      document.body.classList.add('scene-ready');
    });
  };
  loadingManager.onLoad = markLoaded;

  const rendererCtrl = createRenderer(canvas);
  const { renderer } = rendererCtrl;
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.08, 60);
  const bus = createBus();
  const isDemoMode = flags?.demo !== null && flags?.demo !== undefined;
  const journal = createJournal({
    dateKey: flags.dateKey,
    seed: flags.seed,
    seedYears: flags.seedYears,
    bus,
  });

  // Load room prefs, quality pref & unlock state before building environment so locked presets never download or flash
  const [prefs, bootMeta] = await Promise.all([
    loadInitialPreferences(),
    isDemoMode ? Promise.resolve(null) : (async () => {
      await journal.init?.();
      return journal.listEntryMeta();
    })(),
  ]);
  const initialUnlockState = isDemoMode
    ? { stats: { writtenNotes: 0, returnedNotes: 0 }, unlockedIds: [] }
    : await journal.syncUnlocks(bootMeta ? bootMeta.filter((e) => e.sealedAt !== null).length : 0);
  const validatedRoom = validateRoomSelection(prefs.room, initialUnlockState);
  const initialRoom = {
    windowTheme: validatedRoom.windowTheme,
    lampStyle: validatedRoom.lampStyle,
    plantStyle: validatedRoom.plantStyle,
  };
  let currentQuality = resolveInitialQuality(flags, prefs.quality, renderer.getContext());
  document.documentElement.dataset.tier = currentQuality;

  // Environment + jar are synchronous (only their textures load via the LoadingManager)
  const environment = createEnvironment(scene, renderer, loadingManager, initialRoom);
  const jar = createJar(loadingManager, { sillRestPos: environment.lidRestSpot });
  scene.add(jar.group);
  await yieldToPaint();

  // Parallelize independent async loads: HDRI (lighting) + Rapier physics world
  const [lighting, physics] = await Promise.all([
    createLighting(scene, renderer, loadingManager, { initialQuality: currentQuality }),
    createPhysicsWorld(),
  ]);
  // Apply saved window lighting & active lamp config before compileAsync/reveal
  lighting.applyWindowPreset(getWindowPreset(initialRoom.windowTheme));
  lighting.applyLampConfig(environment.getLampConfig());
  await yieldToPaint();

  const notes = createNotes({ physics, scene, loadingManager });
  await yieldToPaint();
  const post = createPostProcessing(renderer, scene, camera, { initialQuality: currentQuality });

  let animation = null;

  function applyQuality(level) {
    currentQuality = level;
    document.documentElement.dataset.tier = level;
    rendererCtrl.setQuality(level);
    post.setQuality(level);
    lighting.setQuality(level);
    jar.setQuality(level);
    animation?.dust?.setQuality?.(level);
    post.resize(window.innerWidth, window.innerHeight);
  }
  applyQuality(currentQuality);

  animation = createAnimationSystem({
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
    initialRoom,
    initialUnlockState,
    getQuality: () => currentQuality,
    saveRoomSetting,
    onShadowDirty: () => rendererCtrl.requestShadowUpdate(),
  });
  await yieldToPaint();

  await animation.start(bootMeta);
  await yieldToPaint();

  // Pre-compile all render programs & upload key textures before revealing the scene
  await rendererCtrl.compileAsync(scene, camera);
  sceneCompiled = true;
  await yieldToPaint();

  // Force one clean shadow-baked render right before fade-in
  rendererCtrl.requestShadowUpdate();
  animation.update(0.016);
  post.render(0.016);
  await yieldToPaint();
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
  const IDLE_FRAME_MS = 56; // ~18 fps ambient sway/flicker/dust on high/med
  const LOW_FRAME_MS = 33;  // ~30 fps cap on low tier
  const ACTIVE_WINDOW_MS = 1200;
  let slowFrames = 0;
  let fastFrames = 0;

  function onActivity() {
    const state = animation?.state?.get?.();
    const activeAnim = Boolean(animation?.isActive?.());
    if (!activeAnim && (state === 'WRITING' || state === 'READING')) {
      return;
    }
    lastPointerAt = performance.now();
    if (!document.hidden && running) {
      if (idleTimer) {
        clearTimeout(idleTimer);
        idleTimer = 0;
      }
      // Restart loop even when it was completely stopped (READING/WRITING pause or reduced motion)
      if (!rafId) {
        clock.getDelta();
        rafId = requestAnimationFrame(frame);
      }
    }
  }

  function scheduleNext(fast) {
    if (!running || document.hidden) return;
    if (currentQuality === 'low') {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        idleTimer = 0;
        if (running && !document.hidden && !rafId) rafId = requestAnimationFrame(frame);
      }, fast ? LOW_FRAME_MS : IDLE_FRAME_MS);
      return;
    }
    if (fast) {
      if (!rafId) rafId = requestAnimationFrame(frame);
    } else {
      if (idleTimer) clearTimeout(idleTimer);
      idleTimer = window.setTimeout(() => {
        idleTimer = 0;
        if (running && !document.hidden && !rafId) rafId = requestAnimationFrame(frame);
      }, IDLE_FRAME_MS);
    }
  }

  function frame() {
    rafId = 0;
    if (!running || document.hidden) return;
    const state = animation.state.get();
    const activeAnim = Boolean(animation.isActive?.());
    // Pause GPU completely ONLY after the paper-rise/unfold animation settles and HTML overlay covers the screen!
    // Fully stop scheduling until bus 'state:change' or user activity wakes us back up.
    if (!activeAnim && (state === 'WRITING' || state === 'READING')) {
      return;
    }

    const t0 = performance.now();
    const dt = Math.min(clock.getDelta(), 0.08);
    const pointerHot = t0 - lastPointerAt < ACTIVE_WINDOW_MS;

    // Only re-render shadow map when shadow-casting objects are actually moving!
    if (animation.needsShadowUpdate ? animation.needsShadowUpdate() : activeAnim) {
      rendererCtrl.requestShadowUpdate();
    }

    animation.update(dt);
    post.render(dt);
    const frameMs = performance.now() - t0;

    // Dynamic resolution scaling with hysteresis (only during active rendering)
    if (activeAnim || pointerHot) {
      if (frameMs > 36) {
        slowFrames++;
        fastFrames = 0;
        if (slowFrames >= 8) {
          slowFrames = 0;
          if (rendererCtrl.setDynamicScale(rendererCtrl.getDynamicScale() - 0.10)) {
            post.resize(window.innerWidth, window.innerHeight);
          }
        }
      } else if (frameMs < 14) {
        fastFrames++;
        slowFrames = 0;
        if (fastFrames >= 20) {
          fastFrames = 0;
          if (rendererCtrl.setDynamicScale(rendererCtrl.getDynamicScale() + 0.05)) {
            post.resize(window.innerWidth, window.innerHeight);
          }
        }
      } else {
        slowFrames = 0;
        fastFrames = 0;
      }
    }

    const reduced = prefersReducedMotion();
    if (reduced && !activeAnim) {
      // Static calm mode for reduced motion: wake only on activity (no 1200ms pointer burst)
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
      if (!rafId) rafId = requestAnimationFrame(frame);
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
      if (!rafId) rafId = requestAnimationFrame(frame);
    }
  }

  const wakeEvents = ['pointermove', 'pointerdown', 'touchstart', 'keydown', 'wheel'];
  for (const evt of wakeEvents) window.addEventListener(evt, onActivity, { passive: true });
  bus.on('state:change', onActivity);
  document.addEventListener('visibilitychange', onVisibilityChange);
  window.addEventListener('resize', onResize);
  renderer.domElement.addEventListener('webglcontextlost', onContextLost, false);
  renderer.domElement.addEventListener('webglcontextrestored', onContextRestored, false);

  // Block accidental pinch-zoom on the 3D canvas only (never on editor/reader)
  const preventGesture = (e) => e.preventDefault();
  canvas.addEventListener('gesturestart', preventGesture, { passive: false });

  let requiresUnlock = false;
  function presentLockScreen(features) {
    showLockScreen({
      onUnlock: async () => {
        requiresUnlock = true;
        const res = await features.unlockWithBiometrics?.();
        if (features.didBiometricUnlockSucceed?.(res) === true) {
          requiresUnlock = false;
          hideLockScreen();
        }
      },
    });
  }

  // Native boot hooks (no-op on web)
  import('./data/storage.js')
    .then(async ({ isNative }) => {
      if (!isNative()) return;
      const features = await import('./native/features.js');
      features.configureStatusBar?.();
      features.hideSplashScreen?.();
      features.initReminderTapListener?.(() => {
        animation?.openEditor?.();
      });
      if (await features.isAppLockEnabled?.()) {
        requiresUnlock = true;
        presentLockScreen(features);
      }
    })
    .catch(() => {});

  // Global light haptic feedback for buttons, icons and menu items
  const disposeUiHaptics = initUiHaptics();

  // Native platform lifecycle hooks (keyboard inset, back button, background/foreground)
  const { initLongPressTooltips } = await import('./ui/tooltip.js');
  const disposeTooltips = initLongPressTooltips();
  let nativePlatform = null;
  initNativePlatform({
    onBack: () => {
      const action = resolveBackAction({
        lockScreenVisible: isLockScreenVisible(),
        privacyOpen: isPrivacyPolicyOpen(),
        backupOpen: Boolean(document.querySelector('.mj-backup-overlay:not([hidden])')),
        duplicateModalOpen: Boolean(document.querySelector('.mj-duplicate-modal')),
        menuOpen: Boolean(document.querySelector('.mj-popover:not([hidden])')),
        customizeOpen: Boolean(document.querySelector('.mj-customize:not([hidden])')),
        calendarOpen: Boolean(document.querySelector('.mj-calendar:not([hidden])')),
        cupboardOpen: Boolean(document.querySelector('.mj-cupboard-bar:not([hidden])')),
        appState: animation?.state?.get?.() ?? 'BOOT',
      });
      if (action === 'exit') return false;
      if (action === 'close-privacy') {
        closePrivacyPolicy();
      } else if (action === 'close-backup') {
        document.querySelector('.mj-backup-overlay:not([hidden]) .mj-btn-ghost')?.click();
      } else if (action === 'cancel-duplicate') {
        document.querySelector('.mj-duplicate-modal .mj-btn-ghost')?.click();
      } else if (action === 'close-menu') {
        document.querySelector('.mj-hud-top-right .mj-icon-btn[aria-haspopup="menu"][aria-expanded="true"]')?.click();
      } else if (action === 'close-customize') {
        document.querySelector('.mj-customize:not([hidden]) .mj-customize-close')?.click();
      } else if (action === 'close-calendar') {
        document.querySelector('.mj-calendar-backdrop')?.click();
      } else if (action === 'back-editor') {
        const cancel = document.querySelector('.mj-editor-overlay .mj-confirm-row:not([hidden]) .mj-btn-ghost');
        if (cancel) cancel.click();
        else document.querySelector('.mj-editor-overlay .mj-btn-draft')?.click();
      } else if (action === 'back-reader') {
        const keep = document.querySelector('.mj-reader-overlay .mj-forget-confirm:not([hidden]) .mj-btn-ghost');
        if (keep) keep.click();
        else document.querySelector('.mj-reader-overlay .mj-btn-seal')?.click();
      } else if (action === 'close-cupboard') {
        animation?.closeCupboard?.();
      }
      return true;
    },
    onBackground: () => {
      running = false;
      if (rafId) cancelAnimationFrame(rafId);
      if (idleTimer) clearTimeout(idleTimer);
      rafId = 0;
      idleTimer = 0;
      import('./ui/sound.js')
        .then((s) => s.pauseForBackground?.())
        .catch(() => {});
      import('./native/features.js')
        .then(async (f) => {
          f.markAppBackgrounded?.();
          if (await f.isAppLockEnabled?.()) {
            presentLockScreen(f);
          }
        })
        .catch(() => {});
    },
    onForeground: () => {
      import('./ui/sound.js')
        .then((s) => s.resumeFromBackground?.())
        .catch(() => {});
      import('./native/features.js')
        .then(async (f) => {
          const lockOn = await f.isAppLockEnabled?.();
          if (!lockOn) {
            requiresUnlock = false;
            hideLockScreen();
          } else if (requiresUnlock || (await f.shouldLockOnResume?.())) {
            requiresUnlock = true;
            presentLockScreen(f);
          } else {
            hideLockScreen();
          }
        })
        .catch(() => {});
      if (!document.hidden && !running) {
        running = true;
        lastPointerAt = performance.now();
        clock.getDelta();
        if (!rafId) rafId = requestAnimationFrame(frame);
      }
    },
  })
    .then((cleanup) => {
      nativePlatform = cleanup;
    })
    .catch(() => { /* web fallback or platform module not present */ });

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
    cupboard: environment.cupboard,
    jar,
    notes,
    physics,
    journal,
    post,
    animation,
    director: animation,
    applyQuality,
    setWindowTheme: (id, opts) => animation.setWindowTheme(id, opts),
    setLampStyle: (id, opts) => animation.setLampStyle(id, opts),
    setPlantStyle: (id, opts) => animation.setPlantStyle(id, opts),
    openCupboard: () => animation.openCupboard(),
    closeCupboard: () => animation.closeCupboard(),
    selectYear: (year) => animation.selectYear(year),
    getActiveYear: () => animation.getActiveYear(),
    getYears: () => animation.getYears(),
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
    canvas.removeEventListener('gesturestart', preventGesture);
    disposeTooltips?.();
    disposeUiHaptics?.();
    nativePlatform?.();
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
  import('./native/features.js')
    .then((features) => features.hideSplashScreen?.())
    .catch(() => {});
  const root = document.getElementById('ui-root');
  if (root) root.innerHTML = `<div class="debug-badge">Boot error: ${String(err?.message ?? err)}</div>`;
});
