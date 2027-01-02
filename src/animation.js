import * as THREE from 'three';
import gsap from 'gsap';
import { STATES, EVENTS } from './core/contracts.js';
import { createStateMachine } from './core/state.js';
import { renderPage } from './paper/pageTexture.js';
import { createSheet } from './paper/sheet.js';
import { createEditor } from './ui/editor.js';
import { createReader } from './ui/reader.js';
import { disintegratePage, disintegrateDraftContent } from './ui/disintegrate.js';
import { createCalendar } from './ui/calendar.js';
import { createHud } from './ui/hud.js';
import { createCustomizePanel } from './ui/customize.js';
import { createSound } from './ui/sound.js';
import {
  ROOM_DEFAULTS,
  getWindowPreset,
  getLampPreset,
  getPlantPreset,
  normalizeRoomSettings,
} from './core/roomPresets.js';
import { prefersReducedMotion } from './core/motion.js';
import {
  formatUnlockToast,
  getUnlockHint,
  getUnlockedIdSets,
  isUnlocked,
  validateRoomSelection,
} from './core/unlocks.js';

function playHaptic() {
  import('./native/features.js').then((f) => f.hapticLightTap?.()).catch(() => {});
}

function awaitAnim(anim) {
  if (!anim || anim.progress() >= 1) return Promise.resolve();
  return new Promise((resolve) => {
    const prevC = anim.eventCallback('onComplete');
    const prevI = anim.eventCallback('onInterrupt');
    let done = false;
    const finish = () => { if (!done) { done = true; resolve(); } };
    anim.eventCallback('onComplete', function () {
      if (typeof prevC === 'function') prevC.apply(this, arguments);
      finish();
    });
    anim.eventCallback('onInterrupt', function () {
      if (typeof prevI === 'function') prevI.apply(this, arguments);
      finish();
    });
  });
}

function tweenArc(obj, p0, p1, p2, duration, opts = {}) {
  const st = { t: 0 };
  const tmp = new THREE.Vector3();
  return gsap.to(st, {
    t: 1,
    duration,
    ease: opts.ease ?? 'power2.inOut',
    onUpdate() {
      const u = 1 - st.t;
      tmp.set(0, 0, 0)
        .addScaledVector(p0, u * u)
        .addScaledVector(p1, 2 * u * st.t)
        .addScaledVector(p2, st.t * st.t);
      obj.position.copy(tmp);
    },
  });
}

/**
 * GPU-animated drifting golden dust motes (zero CPU loop, zero per-frame buffer uploads!).
 * @param {THREE.Scene} scene
 */
function createDustMotes(scene) {
  const count = 64;
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count * 2);

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (Math.random() - 0.5) * 4.8;
    positions[i * 3 + 1] = Math.random(); // normalized height [0..1]
    positions[i * 3 + 2] = -1.6 + Math.random() * 3.1;
    seeds[i * 2] = Math.random() * Math.PI * 2;
    seeds[i * 2 + 1] = 0.012 + Math.random() * 0.022; // gentle upward drift speed
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seeds, 2));

  const uTime = { value: 0 };
  const uColor = { value: new THREE.Color(0xffe8b8) };
  const uOpacity = { value: 0.56 };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime,
      uColor,
      uOpacity,
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 1.5) },
    },
    vertexShader: /* glsl */ `
      attribute vec2 aSeed;
      uniform float uTime;
      uniform float uOpacity;
      uniform float uPixelRatio;
      varying float vAlpha;
      void main() {
        float phase = aSeed.x;
        float speed = aSeed.y;
        vec3 p = position;
        float h = fract(p.y + uTime * speed);
        p.y = 0.22 + h * 2.55;
        p.x += sin(uTime * 0.42 + phase) * 0.14;
        p.z += cos(uTime * 0.34 + phase * 1.3) * 0.09;
        // Fade softly at bottom & top of sunbeam
        vAlpha = smoothstep(0.0, 0.16, h) * (1.0 - smoothstep(0.82, 1.0, h)) * uOpacity;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_PointSize = (18.0 * uPixelRatio) / max(-mv.z, 0.5);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying float vAlpha;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5));
        if (d > 0.5) discard;
        float glow = smoothstep(0.5, 0.04, d);
        gl_FragColor = vec4(uColor, glow * vAlpha);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.name = 'sunbeamDustMotes';
  points.frustumCulled = false;
  scene.add(points);

  function update(dt, reducedMotion = false) {
    if (reducedMotion || !dt) return;
    uTime.value += dt;
  }

  function setQuality(level) {
    const n = level === 'low' ? 16 : (level === 'med' ? 32 : Math.min(count, 48));
    geo.setDrawRange(0, n);
    mat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, level === 'low' ? 1.0 : (level === 'med' ? 1.5 : 2.0));
  }

  function setTint(hex, opacity) {
    if (hex !== undefined) uColor.value.setHex(hex);
    if (typeof opacity === 'number') uOpacity.value = opacity;
  }

  return {
    points,
    update,
    setQuality,
    setTint,
    dispose() {
      points.removeFromParent();
      geo.dispose();
      mat.dispose();
    },
  };
}

/**
 * Compute camera pose so the jar (height 2.0, centered at origin) is the hero:
 * - FOV 32°, looking down ~15°
 * - Jar occupies ~55–60% of viewport height
 * - Portrait screens match Image 2 tightly; landscape extends sideways cleanly
 *
 * @param {THREE.PerspectiveCamera} camera
 */
export function computeHeroCameraPose(camera) {
  const aspect = Math.max(0.32, camera.aspect || window.innerWidth / window.innerHeight);
  const vFovRad = THREE.MathUtils.degToRad(camera.fov || 32);
  const jarHeight = 2.04;
  // Keep desktop landscape 100% untouched. On portrait phones (< 0.85), pull back
  // and center so jar, plant (left), lantern+books (right), paper & pencil all fit cleanly.
  const isPortrait = aspect < 0.85;
  const targetFill = isPortrait ? 0.22 : 0.56;

  const baseDist = (jarHeight / targetFill) / (2 * Math.tan(vFovRad * 0.5));
  const pitchRad = THREE.MathUtils.degToRad(isPortrait ? 16.0 : 15.2);

  const target = new THREE.Vector3(
    isPortrait ? 0.08 : 0.0,
    isPortrait ? 0.86 : 0.94,
    0.0,
  );

  const yawRad = THREE.MathUtils.degToRad(isPortrait ? -3.0 : -8.5);
  const horiz = Math.cos(pitchRad) * baseDist;
  const pos = new THREE.Vector3(
    target.x + Math.sin(yawRad) * horiz,
    target.y + Math.sin(pitchRad) * baseDist,
    target.z + Math.cos(yawRad) * horiz,
  );

  return { position: pos, target, distance: baseDist };
}

/** Exact resting transform for the cream ruled A5 journal paper on the oak sill */
const IDLE_PAPER_TRANSFORM = Object.freeze({
  position: Object.freeze({ x: 0.0, y: 0.008, z: 1.32 }),
  rotation: Object.freeze({ x: -Math.PI / 2, y: 0, z: 0 }),
  scale: 0.52,
});

/** Horizontal sill extents (left pothos pot -> right stacked books & ceramic lantern) */
const SCENE_MIN_X = -2.35;
const SCENE_MAX_X = 2.65;

/**
 * Main animation, interaction, ambient-life & sequence director.
 */
export function createAnimationSystem(ctx) {
  const { scene, camera, bus, jar, notes, journal, environment, lighting, root, canvas, flags, onShadowDirty } = ctx;
  const saveRoomSetting = typeof ctx.saveRoomSetting === 'function' ? ctx.saveRoomSetting : () => {};
  const getQuality = typeof ctx.getQuality === 'function' ? ctx.getQuality : () => (flags?.tier || 'high');
  const currentRoomSettings = normalizeRoomSettings(ctx.initialRoom ?? ROOM_DEFAULTS);
  let unlockState = ctx.initialUnlockState ?? { stats: { writtenNotes: 0, returnedNotes: 0 }, unlockedIds: [] };
  const sound = createSound();
  const dust = createDustMotes(scene);
  const initialWindowPreset = getWindowPreset(currentRoomSettings.windowTheme);
  dust.setTint(initialWindowPreset.dustTint, initialWindowPreset.dustOpacity);

  const sm = createStateMachine((next, prev) => {
    bus.emit(EVENTS.STATE_CHANGE, next, prev);
  });

  const basePose = {
    position: new THREE.Vector3(),
    target: new THREE.Vector3(),
  };
  let pointerX = 0;
  let pointerY = 0;
  let smoothPX = 0;
  let smoothPY = 0;
  let panX = 0;
  let panTargetX = 0;
  let panMinX = 0;
  let panMaxX = 0;
  let panScale = 0.006;
  let panVelocityX = 0;
  let isPanning = false;
  let inSequence = false;
  let camTweenActive = false;
  let inPaperView = false;

  const isDemoMode = flags?.demo !== null && flags?.demo !== undefined;
  /** @type {any[]} */
  let demoEntries = [];
  const currentYear = typeof journal.currentYear === 'function'
    ? journal.currentYear()
    : Number(String(journal.todayKey()).slice(0, 4));
  let activeYear = currentYear;
  /** @type {Array<{ year: number, count: number, isCurrent: boolean }>} */
  let yearsList = [{ year: currentYear, count: 0, isCurrent: true }];
  let sealedCount = 0;
  let hasSealedToday = false;
  let activeDraft = null;
  let currentEntry = null;
  let editingFromJar = false;
  let cupboardViewOpen = false;
  let lastCupboardFocusedYear = null;
  let cupboardCoastUntil = 0;
  /** @type {any} */
  let idleSheet = null;
  /** @type {any} */
  let animSheet = null;
  let disposed = false;
  let envWasTransitioning = false;

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();

  function placeIdleSheet(sheet) {
    sheet.mesh.position.set(
      IDLE_PAPER_TRANSFORM.position.x,
      IDLE_PAPER_TRANSFORM.position.y,
      IDLE_PAPER_TRANSFORM.position.z,
    );
    sheet.mesh.rotation.set(
      IDLE_PAPER_TRANSFORM.rotation.x,
      IDLE_PAPER_TRANSFORM.rotation.y,
      IDLE_PAPER_TRANSFORM.rotation.z,
    );
    sheet.mesh.scale.setScalar(IDLE_PAPER_TRANSFORM.scale);
  }

  async function ensureIdleSheet(entry) {
    const pageCanvas = await renderPage(entry);
    if (!idleSheet) {
      // Lightweight 16x22 mesh when idle/flat (~30x fewer triangles than 90x120!)
      idleSheet = createSheet(pageCanvas, { segX: 16, segY: 22 });
      idleSheet.mesh.name = 'idle-journal-sheet';
      scene.add(idleSheet.mesh);
    } else {
      idleSheet.updateCanvas(pageCanvas);
    }
    idleSheet.setFold(0);
    placeIdleSheet(idleSheet);
    idleSheet.mesh.visible = true;
    onShadowDirty?.();
  }

  async function syncIdleSheetVisibility() {
    const showPaper = isDemoMode || !hasSealedToday || Boolean(activeDraft);
    environment.setSparePaperVisible?.(showPaper);
    if (showPaper) {
      let entry;
      if (isDemoMode) {
        entry = { id: 'demo-today', dateKey: journal.todayKey(), createdAt: Date.now(), sealedAt: null, text: '', photos: [], rest: null };
      } else if (!activeDraft) {
        entry = { id: `blank-${journal.todayKey()}`, dateKey: journal.todayKey(), createdAt: Date.now(), sealedAt: null, text: '', photos: [], rest: null };
      } else if (activeDraft.photoCount > 0) {
        entry = (await journal.getEntry(activeDraft.id)) ?? { ...activeDraft, photos: [] };
      } else {
        entry = { ...activeDraft, photos: [] };
      }
      await ensureIdleSheet(entry);
    } else if (idleSheet) {
      idleSheet.mesh.visible = false;
      onShadowDirty?.();
    }
  }

  /** Lightweight camera glide tween (pauses pointer parallax during glide) */
  function tweenCamera(toPos, toTarget, duration = 0.72) {
    if (prefersReducedMotion()) {
      camera.position.copy(toPos);
      camera.lookAt(toTarget);
      return Promise.resolve();
    }
    camTweenActive = true;
    const state = {
      px: camera.position.x,
      py: camera.position.y,
      pz: camera.position.z,
      tx: basePose.target.x + (inPaperView ? 0 : panX),
      ty: basePose.target.y,
      tz: basePose.target.z,
    };
    return awaitAnim(gsap.to(state, {
      px: toPos.x,
      py: toPos.y,
      pz: toPos.z,
      tx: toTarget.x,
      ty: toTarget.y,
      tz: toTarget.z,
      duration,
      ease: 'power2.inOut',
      onUpdate() {
        camera.position.set(state.px, state.py, state.pz);
        camera.lookAt(state.tx, state.ty, state.tz);
      },
      onComplete() {
        camTweenActive = false;
      },
      onInterrupt() {
        camTweenActive = false;
      },
    }));
  }

  function applyHeroFraming(instant = true) {
    const pose = computeHeroCameraPose(camera);
    basePose.position.copy(pose.position);
    basePose.target.copy(pose.target);

    // Compute horizontal pan range when the viewport is too narrow to show the whole sill (e.g. phones)
    const aspect = Math.max(0.32, camera.aspect || window.innerWidth / window.innerHeight);
    environment.setHangingPlantVisible?.(aspect >= 0.85);
    const vFovRad = THREE.MathUtils.degToRad(camera.fov || 32);
    const halfVisW = pose.distance * Math.tan(vFovRad * 0.5) * aspect;
    panMinX = Math.min(0, (SCENE_MIN_X + halfVisW) - pose.target.x);
    panMaxX = Math.max(0, (SCENE_MAX_X - halfVisW) - pose.target.x);
    panScale = (halfVisW * 2) / Math.max(window.innerWidth || 1, 1);
    panX = THREE.MathUtils.clamp(panX, panMinX, panMaxX);
    panTargetX = THREE.MathUtils.clamp(panTargetX, panMinX, panMaxX);
    panVelocityX = 0;

    if (instant) {
      camera.position.set(pose.position.x + panX, pose.position.y, pose.position.z);
      camera.lookAt(pose.target.x + panX, pose.target.y, pose.target.z);
    }
  }
  applyHeroFraming(true);

  function removeAnimSheet() {
    if (animSheet) {
      scene.remove(animSheet.mesh);
      animSheet.dispose?.();
      animSheet = null;
    }
  }

  function computeYearsFromList(list) {
    /** @type {Map<number, number>} */
    const counts = new Map();
    counts.set(currentYear, 0);
    for (const e of list) {
      if (e?.sealedAt === null || e?.sealedAt === undefined) continue;
      const yr = Number(String(e?.dateKey || '').slice(0, 4));
      if (Number.isFinite(yr)) counts.set(yr, (counts.get(yr) ?? 0) + 1);
    }
    return Array.from(counts.entries())
      .sort((a, b) => a[0] - b[0])
      .map(([year, count]) => ({ year, count, isCurrent: year === currentYear }));
  }

  function filterSealedByYear(list, year) {
    return list
      .filter((e) => e?.sealedAt !== null && e?.sealedAt !== undefined && Number(String(e?.dateKey || '').slice(0, 4)) === year)
      .sort((a, b) => (a.sealedAt ?? 0) - (b.sealedAt ?? 0));
  }

  function applyYearsList(nextYears) {
    yearsList = nextYears;
    if (!yearsList.some((y) => y.year === currentYear)) {
      yearsList.push({ year: currentYear, count: 0, isCurrent: true });
      yearsList.sort((a, b) => a.year - b.year);
    }
    if (!yearsList.some((y) => y.year === activeYear)) {
      activeYear = currentYear;
    }
    const activeMeta = yearsList.find((y) => y.year === activeYear);
    sealedCount = activeMeta ? activeMeta.count : 0;
    jar.setYear(activeYear);
    // Shelf never duplicates whichever jar is currently on the desk, and always holds next year's jar!
    environment.cupboard?.setYears?.(getShelfYearsList(), activeYear);
  }

  function applyMetaSnapshot(allMeta) {
    const today = journal.todayKey();
    hasSealedToday = allMeta.some((e) => e.sealedAt !== null && e.dateKey === today);
    const unsealed = allMeta
      .filter((e) => e.sealedAt === null)
      .sort((a, b) => {
        if (a.dateKey !== b.dateKey) return a.dateKey.localeCompare(b.dateKey);
        return (a.createdAt ?? 0) - (b.createdAt ?? 0);
      });
    activeDraft = unsealed.length > 0 ? unsealed[0] : null;
    applyYearsList(computeYearsFromList(allMeta));
  }

  async function getEntriesForYear(year, preloadedMeta = null) {
    if (isDemoMode) {
      return filterSealedByYear(demoEntries, year);
    }
    if (Array.isArray(preloadedMeta)) {
      return filterSealedByYear(preloadedMeta, year);
    }
    if (typeof journal.getSealedEntriesByYearMeta === 'function') {
      return journal.getSealedEntriesByYearMeta(year);
    }
    const all = await journal.getSealedEntries();
    return filterSealedByYear(all, year);
  }

  async function syncYearData(preloadedMeta = null) {
    if (isDemoMode) {
      applyYearsList(computeYearsFromList(demoEntries));
      return;
    }
    if (Array.isArray(preloadedMeta)) {
      applyYearsList(computeYearsFromList(preloadedMeta));
      return;
    }
    if (typeof journal.getYears === 'function') {
      applyYearsList(await journal.getYears());
      return;
    }
    const all = await journal.getSealedEntries();
    applyYearsList(computeYearsFromList(all));
  }

  function getShelfYearsList() {
    const shelf = yearsList
      .filter((y) => y.year !== activeYear)
      .map((y) => ({ ...y, isFuture: false }));
    shelf.push({
      year: currentYear + 1,
      count: 0,
      isCurrent: false,
      isFuture: true,
    });
    return shelf.sort((a, b) => a.year - b.year);
  }

  async function refreshMeta() {
    if (isDemoMode) {
      hasSealedToday = false;
      activeDraft = null;
      applyYearsList(computeYearsFromList(demoEntries));
      return demoEntries;
    }
    const allMeta = await journal.listEntryMeta();
    applyMetaSnapshot(allMeta);
    return allMeta;
  }

  async function switchActiveYear(year, { restoreNotes = true } = {}) {
    const targetYear = Number(year);
    if (!Number.isFinite(targetYear)) return activeYear;
    activeYear = targetYear;
    const entries = await getEntriesForYear(activeYear);
    if (restoreNotes) notes.restore(entries);
    jar.setYear(activeYear);
    sealedCount = entries.length;
    environment.cupboard?.setYears?.(getShelfYearsList(), activeYear);
    onShadowDirty?.();
    syncHud();
    return activeYear;
  }

  function getCupboardCameraPose() {
    const base = environment.cupboard?.getCameraPose?.() ?? {
      position: new THREE.Vector3(0, -0.68, 5.45),
      target: new THREE.Vector3(0, -1.58, 1.22),
    };
    const aspect = Math.max(0.32, camera.aspect || (window.innerWidth / window.innerHeight));
    if (aspect >= 0.85) {
      return {
        position: base.position.clone(),
        target: base.target.clone(),
      };
    }
    const vFovRad = THREE.MathUtils.degToRad(camera.fov || 32);
    const tanHalf = Math.tan(vFovRad * 0.5);
    const baseDist = base.position.distanceTo(base.target);
    const minDist = 1.42 / (tanHalf * aspect);
    const dist = Math.min(11.4, Math.max(baseDist, minDist));
    const dir = base.position.clone().sub(base.target).normalize();
    const target = base.target.clone();
    target.y -= 0.14;
    const position = target.clone().addScaledVector(dir, dist);
    return { position, target };
  }

  function syncHud() {
    const shelfYears = getShelfYearsList();
    const focusedYear = cupboardViewOpen
      ? (environment.cupboard?.getFocusedYear?.() ?? shelfYears[0]?.year ?? (currentYear + 1))
      : activeYear;
    lastCupboardFocusedYear = focusedYear;
    const focusedMeta = shelfYears.find((y) => y.year === focusedYear);
    hud.setState(sm.get(), {
      sealedCount,
      hasSealedToday,
      hasActiveDraft: Boolean(activeDraft),
      muted: sound.isMuted(),
      activeYear,
      currentYear,
      cupboardOpen: cupboardViewOpen,
      cupboardYear: focusedYear,
      cupboardYearCount: focusedMeta?.count ?? 0,
      cupboardYearIsFuture: Boolean(focusedMeta?.isFuture),
      cupboardIsCurrentOnDesk: focusedYear === activeYear,
      cupboardYearsCount: shelfYears.length,
    });
  }

  function applyWindowTheme(id, { persist = true, force = false } = {}) {
    const preset = getWindowPreset(id);
    if (!force && !isUnlocked('window', preset.id, unlockState)) {
      return currentRoomSettings.windowTheme;
    }
    const applied = environment.setWindowTheme(preset.id);
    lighting.applyWindowPreset(applied);
    dust.setTint(applied.dustTint, applied.dustOpacity);
    currentRoomSettings.windowTheme = applied.id;
    customize?.setValues?.(currentRoomSettings);
    if (persist) saveRoomSetting('windowTheme', applied.id);
    onShadowDirty?.();
    return applied.id;
  }

  function applyLampStyle(id, { persist = true, force = false } = {}) {
    const preset = getLampPreset(id);
    if (!force && !isUnlocked('lamp', preset.id, unlockState)) {
      return currentRoomSettings.lampStyle;
    }
    const cfg = environment.setLampStyle(preset.id);
    if (cfg) lighting.applyLampConfig(cfg);
    currentRoomSettings.lampStyle = cfg?.id ?? preset.id;
    customize?.setValues?.(currentRoomSettings);
    if (persist) saveRoomSetting('lampStyle', currentRoomSettings.lampStyle);
    onShadowDirty?.();
    return currentRoomSettings.lampStyle;
  }

  function applyPlantStyle(id, { persist = true, force = false } = {}) {
    const preset = getPlantPreset(id);
    if (!force && !isUnlocked('plant', preset.id, unlockState)) {
      return currentRoomSettings.plantStyle;
    }
    const plantId = environment.setPlantStyle(preset.id);
    currentRoomSettings.plantStyle = plantId ?? preset.id;
    customize?.setValues?.(currentRoomSettings);
    if (persist) saveRoomSetting('plantStyle', currentRoomSettings.plantStyle);
    onShadowDirty?.();
    return currentRoomSettings.plantStyle;
  }

  function applyUnlockUpdate(nextState, { toast = false } = {}) {
    if (!nextState) return;
    unlockState = {
      stats: nextState.stats ?? unlockState.stats,
      unlockedIds: Array.isArray(nextState.unlockedIds) ? nextState.unlockedIds : unlockState.unlockedIds,
    };
    customize?.setUnlocks?.(unlockState);
    const validated = validateRoomSelection(currentRoomSettings, unlockState);
    if (validated.changed) {
      if (validated.windowTheme !== currentRoomSettings.windowTheme) {
        applyWindowTheme(validated.windowTheme, { persist: !isDemoMode, force: true });
      }
      if (validated.lampStyle !== currentRoomSettings.lampStyle) {
        applyLampStyle(validated.lampStyle, { persist: !isDemoMode, force: true });
      }
      if (validated.plantStyle !== currentRoomSettings.plantStyle) {
        applyPlantStyle(validated.plantStyle, { persist: !isDemoMode, force: true });
      }
    }
    if (toast && Array.isArray(nextState.newlyUnlocked) && nextState.newlyUnlocked.length > 0) {
      const msg = formatUnlockToast(nextState.newlyUnlocked);
      if (msg) hud.toast(msg);
    }
  }

  async function openCupboard() {
    if (inSequence || !sm.is(STATES.IDLE) || !environment.cupboard || cupboardViewOpen) return;
    if (calendar.isOpen()) calendar.close();
    if (customize.isOpen()) customize.close();
    inSequence = true;
    cupboardViewOpen = true;
    inPaperView = true;
    cupboardCoastUntil = performance.now() + 2200;
    hud.setCupboardExpanded?.(true);
    try {
      await syncYearData();
      syncHud();
      const pose = getCupboardCameraPose();
      await tweenCamera(pose.position, pose.target, 0.78);
      await environment.cupboard.open({
        onDoorStart: () => sound.play('cupboard_open'),
      });
      onShadowDirty?.();
      syncHud();
    } finally {
      inSequence = false;
    }
  }

  async function closeCupboard() {
    if (inSequence || !cupboardViewOpen) return;
    inSequence = true;
    cupboardCoastUntil = performance.now() + 1800;
    try {
      await environment.cupboard.close({
        onDoorStart: () => sound.play('cupboard_close'),
      });
      await tweenCamera(basePose.position, basePose.target, 0.72);
      cupboardViewOpen = false;
      inPaperView = false;
      panX = 0;
      panTargetX = 0;
      panVelocityX = 0;
      hud.setCupboardExpanded?.(false);
      onShadowDirty?.();
      syncHud();
    } finally {
      inSequence = false;
    }
  }

  async function selectYearFromCupboard(year) {
    if (inSequence) return;
    const targetYear = Number(year);
    if (!Number.isFinite(targetYear)) return;
    if (targetYear > currentYear) {
      sound.play('glass_clink', 0.42);
      hud.toast('Use this next year');
      return;
    }
    if (cupboardViewOpen) {
      environment.cupboard?.snapToYear?.(targetYear);
      cupboardCoastUntil = performance.now() + 800;
      if (!prefersReducedMotion()) {
        await new Promise((resolve) => window.setTimeout(resolve, 180));
      }
      await switchActiveYear(targetYear);
      await closeCupboard();
      return;
    }
    await switchActiveYear(targetYear);
  }

  const editor = createEditor({
    root,
    journal,
    async onSeal(entry) { await handleSeal(entry); },
    async onDiscard(entry) { await handleDiscard(entry); },
    async onClose() { await handleCloseEditor(); },
  });

  const reader = createReader({
    root,
    journal,
    async onReturn(entry) { await handleReturn(entry); },
    async onForget(entry) { await handleForget(entry); },
    async onEdit(entry) {
      if (inSequence || !sm.is(STATES.READING) || !entry) return;
      if (entry.dateKey !== journal.todayKey()) return;
      reader.close();
      currentEntry = entry;
      editingFromJar = true;
      editor.open(entry);
      editor.setOpacity(1);
      editor.setEnabled(true);
      sm.set(STATES.WRITING);
      syncHud();
    },
  });

  const calendar = createCalendar({
    root,
    todayKey: () => journal.todayKey(),
    onOpenChange: (open) => hud.setCalendarExpanded(open),
    onSelectEntry: (entry) => { void handlePickEntry(entry); },
  });

  const customize = createCustomizePanel({
    root,
    unlockState,
    onSelectWindow: (id) => { applyWindowTheme(id); },
    onSelectLamp: (id) => { applyLampStyle(id); },
    onSelectPlant: (id) => { applyPlantStyle(id); },
    onLockedSelect: (category, preset) => {
      const hint = getUnlockHint(category, preset.id, unlockState);
      if (hint) hud.toast(hint);
    },
    onOpenChange: (open) => {
      if (!open) return;
      customize.setUnlocks?.(unlockState);
      environment.prewarmVariants?.({
        allowedIds: getUnlockedIdSets(unlockState),
        tier: getQuality(),
      });
    },
  });

  const hud = createHud({
    root,
    onPick: () => { void handlePick(); },
    onWrite: () => { void handleOpenEditor(); },
    onCalendar: async () => {
      if (inSequence || !sm.is(STATES.IDLE)) return;
      if (calendar.isOpen()) {
        calendar.close();
        return;
      }
      if (customize.isOpen()) customize.close();
      const entries = isDemoMode ? demoEntries : await journal.getSealedEntriesMeta();
      calendar.open(entries, { initialYear: activeYear });
    },
    onCupboard: () => {
      if (cupboardViewOpen) void closeCupboard();
      else void openCupboard();
    },
    onCupboardStep: (dir) => {
      if (!cupboardViewOpen || inSequence) return;
      environment.cupboard?.stepYear?.(dir);
      cupboardCoastUntil = performance.now() + 900;
      syncHud();
    },
    onCupboardSelectFocused: () => {
      if (!cupboardViewOpen || inSequence) return;
      const focused = environment.cupboard?.getFocusedYear?.();
      if (focused !== null && focused !== undefined) {
        void selectYearFromCupboard(focused);
      }
    },
    onCupboardClose: () => { void closeCupboard(); },
    onCustomize: () => {
      if (inSequence || !sm.is(STATES.IDLE)) return;
      if (calendar.isOpen()) calendar.close();
      customize.open(currentRoomSettings, unlockState);
    },
    onReturnCurrentYear: () => {
      if (inSequence || !sm.is(STATES.IDLE)) return;
      void switchActiveYear(currentYear);
    },
    onMute: (m) => {
      sound.setMuted(m);
      bus.emit(EVENTS.MUTE_CHANGED, m);
    },
    onExport: async () => {
      try {
        await journal.downloadBackup();
        hud.toast('Backup saved');
      } catch {
        hud.toast('Could not export backup');
      }
    },
    onImport: async (file) => {
      try {
        if (typeof journal.inspectBackupFile === 'function' && typeof journal.commitImportedBackup === 'function') {
          const inspection = await journal.inspectBackupFile(file);
          const { parsed, duplicateIds = [], warnings = [] } = inspection;

          if (warnings.length > 0) {
            hud.toast(warnings[0]);
          }

          let duplicateStrategy = 'replace';
          if (duplicateIds.length > 0) {
            duplicateStrategy = await new Promise((resolve) => {
              const backdrop = document.createElement('div');
              backdrop.className = 'mj-duplicate-modal';
              const card = document.createElement('div');
              card.style.cssText = 'background:#fbf6ec;color:#2e241b;border-radius:18px;padding:22px 24px;max-width:380px;width:90%;box-shadow:0 18px 48px rgba(0,0,0,0.22);font-family:inherit;';
              const title = document.createElement('h3');
              title.textContent = 'Duplicate notes found';
              title.style.cssText = 'margin:0 0 8px;font-size:18px;font-weight:600;';
              const msg = document.createElement('p');
              msg.textContent = `${duplicateIds.length} note${duplicateIds.length === 1 ? '' : 's'} in this backup already exist in your jar.` + (warnings.length ? ` (${warnings.length} layout warning${warnings.length === 1 ? '' : 's'}).` : '');
              msg.style.cssText = 'margin:0 0 18px;font-size:14px;line-height:1.45;opacity:0.85;';
              const row = document.createElement('div');
              row.style.cssText = 'display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap;';
              const mkBtn = (label, cls, val) => {
                const b = document.createElement('button');
                b.type = 'button';
                b.className = `mj-btn ${cls}`;
                b.textContent = label;
                b.addEventListener('click', () => {
                  backdrop.remove();
                  resolve(val);
                });
                return b;
              };
              row.appendChild(mkBtn('Cancel', 'mj-btn-ghost', null));
              row.appendChild(mkBtn('Skip duplicates', 'mj-btn-secondary', 'skip'));
              row.appendChild(mkBtn('Replace duplicates', 'mj-btn-primary', 'replace'));
              card.append(title, msg, row);
              backdrop.appendChild(card);
              root.appendChild(backdrop);
            });
            if (!duplicateStrategy) {
              hud.toast('Import cancelled');
              return;
            }
          }

          const res = await journal.commitImportedBackup(parsed, { duplicateStrategy });
          const allMeta = await refreshMeta();
          const yearEntries = await getEntriesForYear(activeYear, allMeta);
          notes.restore(yearEntries);
          if (!isDemoMode && typeof journal.syncUnlocks === 'function') {
            const sealedTotal = allMeta.filter((e) => e.sealedAt !== null).length;
            const hadStats = Boolean(parsed?.stats);
            applyUnlockUpdate(await journal.syncUnlocks(sealedTotal, { floorWritten: !hadStats }), { toast: false });
          }
          syncHud();
          hud.toast(`Added ${res?.added ?? 0}, replaced ${res?.replaced ?? 0}, skipped ${res?.skipped ?? 0}`);
        } else {
          const res = await journal.importBackupFile(file);
          const allMeta = await refreshMeta();
          const yearEntries = await getEntriesForYear(activeYear, allMeta);
          notes.restore(yearEntries);
          if (!isDemoMode && typeof journal.syncUnlocks === 'function') {
            const sealedTotal = allMeta.filter((e) => e.sealedAt !== null).length;
            applyUnlockUpdate(await journal.syncUnlocks(sealedTotal, { floorWritten: true }), { toast: false });
          }
          syncHud();
          hud.toast(`Restored ${res?.importedCount ?? yearEntries.length} notes`);
        }
      } catch (err) {
        hud.toast(err?.message ? `Import failed: ${err.message}` : 'Could not import that file');
      }
    },
  });

  /**
   * Compute exact front-on pose so the lifted 3D A5 sheet fills the exact same
   * screen rectangle as the HTML `.mj-page` editor/reader overlay (no over-zoom!).
   */
  function getMatchedSheetPose() {
    const sheetScale = 0.80;
    const sheetW = 1.48 * sheetScale;
    const sheetH = 2.10 * sheetScale;
    const center = new THREE.Vector3(0, 0.94, 1.55);

    const aspect = Math.max(0.32, camera.aspect || (window.innerWidth / window.innerHeight));
    const vFov = THREE.MathUtils.degToRad(camera.fov || 32);
    const tanHalf = Math.tan(vFov * 0.5);

    const hFill = Math.min(0.84, Math.max(0.55, (window.innerHeight - 116) / Math.max(window.innerHeight, 320)));
    const wFill = Math.min(0.90, 620 / Math.max(window.innerWidth, 320));
    const distH = (sheetH / hFill) / (2 * tanHalf);
    const distW = (sheetW / wFill) / (2 * tanHalf * aspect);
    const camDist = Math.max(distH, distW);

    // Slight downward shift on lookAt so sheet sits cleanly above the action buttons bar
    const targetY = center.y - sheetH * 0.045;
    return {
      sheetPos: center,
      sheetRot: new THREE.Euler(0, 0, 0),
      sheetScale,
      camPos: new THREE.Vector3(center.x, targetY, center.z + camDist),
      camTarget: new THREE.Vector3(center.x, targetY, center.z),
    };
  }

  /** Unscrew jar, lift the given sealed entry out, fly to camera & unfold into animSheet. */
  async function liftEntryFromJar(entry) {
    sound.play('glass_clink', 0.26);
    jar.bump(0.75);
    notes.jostle(0.45);
    sound.play('lid_open');
    await awaitAnim(jar.openLid());

    notes.jostle(0.35);
    const packet = notes.lift(entry.id);
    const pageCanvas = await renderPage(entry);
    removeAnimSheet();
    animSheet = createSheet(pageCanvas, { segX: 28, segY: 38 });
    animSheet.setFold(1);
    animSheet.mesh.scale.setScalar(0.32);
    animSheet.mesh.visible = false;
    scene.add(animSheet.mesh);

    if (packet) {
      scene.add(packet);
      const startP = packet.position.clone();
      const midP = new THREE.Vector3(0, jar.mouth.y + 0.12, 0);
      const endP = new THREE.Vector3(0, jar.mouth.y + 0.55, 0.35);
      await awaitAnim(tweenArc(packet, startP, midP, endP, 0.9, { ease: 'power2.out' }));
      animSheet.mesh.position.copy(packet.position);
      animSheet.mesh.rotation.copy(packet.rotation);
      packet.removeFromParent();
      if (packet.material && !Array.isArray(packet.material)) packet.material.dispose();
    } else {
      animSheet.mesh.position.set(0, jar.mouth.y + 0.4, 0.2);
    }

    const matched = getMatchedSheetPose();
    animSheet.mesh.visible = true;
    sound.play('paper_open');
    const unfold = { t: 1 };
    const flyTl = gsap.timeline();
    flyTl.to(animSheet.mesh.position, { x: matched.sheetPos.x, y: matched.sheetPos.y, z: matched.sheetPos.z, duration: 0.9, ease: 'power2.inOut' }, 0);
    flyTl.to(animSheet.mesh.rotation, { x: matched.sheetRot.x, y: matched.sheetRot.y, z: matched.sheetRot.z, duration: 0.9, ease: 'power2.inOut' }, 0);
    flyTl.to(animSheet.mesh.scale, { x: matched.sheetScale, y: matched.sheetScale, z: matched.sheetScale, duration: 0.9, ease: 'power2.inOut' }, 0);
    flyTl.to(unfold, { t: 0, duration: 0.9, ease: 'power2.out', onUpdate: () => animSheet?.setFold(unfold.t) }, 0.15);
    await Promise.all([tweenCamera(matched.camPos, matched.camTarget, 0.9), awaitAnim(flyTl)]);
  }

  /** Swap folded animSheet to the real rounded folded-packet mesh and arc it into the jar mouth. */
  async function arcPacketIntoJar(id, startPos, startRot, duration = 0.72) {
    const packet = notes.createPacketMesh(id);
    packet.position.copy(startPos);
    if (startRot) packet.rotation.copy(startRot);
    scene.add(packet);

    const endPos = new THREE.Vector3(0, jar.mouth.y + 0.08, 0);
    const midPos = new THREE.Vector3(
      startPos.x * 0.45,
      Math.max(startPos.y, jar.mouth.y) + 0.55,
      startPos.z * 0.45 + 0.35,
    );
    const tl = gsap.timeline();
    tl.add(tweenArc(packet, startPos.clone(), midPos, endPos, duration, { ease: 'power2.inOut' }), 0);
    tl.to(packet.rotation, {
      x: -Math.PI * 0.5,
      y: packet.rotation.y + 0.45,
      z: 0.15,
      duration,
      ease: 'power2.inOut',
    }, 0);
    await awaitAnim(tl);
    packet.removeFromParent();
    if (packet.material && !Array.isArray(packet.material)) packet.material.dispose();
  }

  /** Fold an edited sealed note back into the jar, settle it, and screw the lid closed. */
  async function returnEditedEntryToJar(entry) {
    sm.set(STATES.RETURNING);
    editor.setEnabled(false);
    syncHud();

    if (prefersReducedMotion()) {
      editor.close();
      notes.settle(entry.id, entry.rest);
      await awaitAnim(jar.closeLid());
    } else {
      const matched = getMatchedSheetPose();
      const pageCanvas = await renderPage(entry);
      removeAnimSheet();
      animSheet = createSheet(pageCanvas, { segX: 28, segY: 38 });
      animSheet.setFold(0);
      animSheet.mesh.position.copy(matched.sheetPos);
      animSheet.mesh.rotation.copy(matched.sheetRot);
      animSheet.mesh.scale.setScalar(matched.sheetScale);
      scene.add(animSheet.mesh);

      const fade = { v: 1 };
      await awaitAnim(gsap.to(fade, { v: 0, duration: 0.24, onUpdate: () => editor.setOpacity(fade.v) }));
      editor.close();

      const camBack = tweenCamera(basePose.position, basePose.target, 0.78);
      sound.play('paper_fold', 0.35);
      const fold = { t: 0 };
      const tl = gsap.timeline();
      tl.to(fold, { t: 1, duration: 0.68, ease: 'power1.inOut', onUpdate: () => animSheet?.setFold(fold.t) }, 0);
      tl.to(animSheet.mesh.scale, { x: 0.34, y: 0.34, z: 0.34, duration: 0.62, ease: 'power2.inOut' }, 0.08);
      await awaitAnim(tl);

      const dropStart = animSheet.mesh.position.clone();
      const dropRot = animSheet.mesh.rotation.clone();
      removeAnimSheet();
      await Promise.all([camBack, arcPacketIntoJar(entry.id, dropStart, dropRot, 0.72)]);

      sound.play('paper_settle');
      if (entry.rest) notes.settle(entry.id, entry.rest);
      else {
        const rest = await notes.drop(entry.id, { startPos: { x: 0, y: jar.mouth.y - 0.04, z: 0 } });
        if (!isDemoMode) await journal.saveRest(entry.id, rest);
      }

      await awaitAnim(jar.closeLid({ onScrewStart: () => sound.play('lid_close') }));
    }

    currentEntry = null;
    await refreshMeta();
    sm.set(STATES.IDLE);
    inPaperView = false;
    panX = 0;
    panTargetX = 0;
    panVelocityX = 0;
    await syncIdleSheetVisibility();
    syncHud();
  }

  async function handleOpenEditor() {
    if (inSequence || !sm.is(STATES.IDLE)) return;
    if (cupboardViewOpen) {
      await closeCupboard();
    }
    if (activeYear !== currentYear) {
      await switchActiveYear(currentYear);
    }
    if (customize.isOpen()) customize.close();
    inSequence = true;
    inPaperView = true;
    try {
      let entry;
      if (isDemoMode) {
        entry = { id: `demo-draft-${Date.now()}`, dateKey: journal.todayKey(), createdAt: Date.now(), sealedAt: null, text: '', photos: [], rest: null };
      } else if (hasSealedToday && !activeDraft) {
        entry = await journal.getTodaySealed();
        if (entry) {
          // Today's note is already inside the jar: unscrew lid and lift it out!
          editingFromJar = true;
          currentEntry = entry;
          sm.set(STATES.PICKING);
          syncHud();

          if (!prefersReducedMotion()) {
            await liftEntryFromJar(entry);
          }

          editor.open(entry);
          editor.setOpacity(prefersReducedMotion() ? 1 : 0);
          editor.setEnabled(true);
          if (!prefersReducedMotion()) {
            const fade = { v: 0 };
            await awaitAnim(gsap.to(fade, {
              v: 1,
              duration: 0.26,
              ease: 'power1.out',
              onUpdate: () => editor.setOpacity(fade.v),
            }));
            removeAnimSheet();
          }
          sm.set(STATES.WRITING);
          syncHud();
          return;
        }
        entry = await journal.getActiveDraft();
      } else {
        entry = await journal.getActiveDraft();
      }

      editingFromJar = false;
      sound.play('paper_grab');
      sm.set(STATES.WRITING);
      syncHud();
      currentEntry = entry;
      await ensureIdleSheet(entry);

      const matched = getMatchedSheetPose();

      if (!prefersReducedMotion() && idleSheet) {
        // Lift paper straight up facing the camera at the exact size/position of .mj-page!
        const liftTl = gsap.timeline();
        liftTl.to(idleSheet.mesh.position, {
          x: matched.sheetPos.x,
          y: matched.sheetPos.y,
          z: matched.sheetPos.z,
          duration: 0.72,
          ease: 'power2.inOut',
        }, 0);
        liftTl.to(idleSheet.mesh.rotation, {
          x: matched.sheetRot.x,
          y: matched.sheetRot.y,
          z: matched.sheetRot.z,
          duration: 0.72,
          ease: 'power2.inOut',
        }, 0);
        liftTl.to(idleSheet.mesh.scale, {
          x: matched.sheetScale,
          y: matched.sheetScale,
          z: matched.sheetScale,
          duration: 0.72,
          ease: 'power2.inOut',
        }, 0);
        await Promise.all([
          tweenCamera(matched.camPos, matched.camTarget, 0.72),
          awaitAnim(liftTl),
        ]);
      }

      editor.open(entry);
      editor.setOpacity(0);
      editor.setEnabled(true);
      // Smooth 280ms crossfade while the matched 3D sheet stays underneath (zero pop!)
      const fade = { v: 0 };
      await awaitAnim(gsap.to(fade, {
        v: 1,
        duration: prefersReducedMotion() ? 0.1 : 0.28,
        ease: 'power1.out',
        onUpdate: () => editor.setOpacity(fade.v),
        onComplete: () => { if (idleSheet) idleSheet.mesh.visible = false; },
      }));
    } finally {
      inSequence = false;
    }
  }

  async function handleCloseEditor() {
    if (inSequence || !sm.is(STATES.WRITING)) return;
    inSequence = true;
    try {
      const entry = editor.getEntry();
      const wasFromJar = editingFromJar;
      editingFromJar = false;
      if (!isDemoMode && entry) {
        try {
          if (entry.sealedAt === null && ((entry.text ?? '').trim() || entry.photos?.length)) {
            await journal.saveDraft(entry);
          } else if (entry.sealedAt !== null && entry.dateKey === journal.todayKey()) {
            await journal.updateSealedToday(entry);
          }
        } catch (err) {
          console.error('[animation] save on close failed', err);
          hud.toast('Could not save your note — your draft is still open. Please try again.');
          editor.setEnabled(true);
          return;
        }
      }
      if (wasFromJar && entry) {
        await returnEditedEntryToJar(entry);
        return;
      }
      const matched = getMatchedSheetPose();
      if (entry) {
        await ensureIdleSheet(entry);
        // Start sheet at the exact same pose as .mj-page so crossfade back is invisible!
        if (!prefersReducedMotion() && idleSheet) {
          idleSheet.mesh.position.copy(matched.sheetPos);
          idleSheet.mesh.rotation.copy(matched.sheetRot);
          idleSheet.mesh.scale.setScalar(matched.sheetScale);
        }
      }
      const fade = { v: 1 };
      await awaitAnim(gsap.to(fade, {
        v: 0,
        duration: prefersReducedMotion() ? 0.1 : 0.26,
        ease: 'power1.in',
        onUpdate: () => editor.setOpacity(fade.v),
      }));
      editor.close();
      currentEntry = null;
      await refreshMeta();

      if (!prefersReducedMotion() && idleSheet?.mesh?.visible) {
        const downTl = gsap.timeline();
        downTl.to(idleSheet.mesh.position, {
          x: IDLE_PAPER_TRANSFORM.position.x,
          y: IDLE_PAPER_TRANSFORM.position.y,
          z: IDLE_PAPER_TRANSFORM.position.z,
          duration: 0.68,
          ease: 'power2.inOut',
        }, 0);
        downTl.to(idleSheet.mesh.rotation, {
          x: IDLE_PAPER_TRANSFORM.rotation.x,
          y: IDLE_PAPER_TRANSFORM.rotation.y,
          z: IDLE_PAPER_TRANSFORM.rotation.z,
          duration: 0.68,
          ease: 'power2.inOut',
        }, 0);
        downTl.to(idleSheet.mesh.scale, {
          x: IDLE_PAPER_TRANSFORM.scale,
          y: IDLE_PAPER_TRANSFORM.scale,
          z: IDLE_PAPER_TRANSFORM.scale,
          duration: 0.68,
          ease: 'power2.inOut',
        }, 0);
        await Promise.all([tweenCamera(basePose.position, basePose.target, 0.68), awaitAnim(downTl)]);
      } else {
        await tweenCamera(basePose.position, basePose.target, 0.65);
      }

      sm.set(STATES.IDLE);
      inPaperView = false;
      panX = 0;
      panTargetX = 0;
      panVelocityX = 0;
      await syncIdleSheetVisibility();
      syncHud();
    } finally {
      inSequence = false;
    }
  }

  async function handleDiscard(entry) {
    if (inSequence || !sm.is(STATES.WRITING)) return;
    inSequence = true;
    try {
      editor.setEnabled(false);
      if (!isDemoMode && entry?.id) {
        try {
          await journal.discard(entry.id);
        } catch (err) {
          console.error('[animation] discard failed', err);
          hud.toast('Could not discard draft — please try again.');
          editor.setEnabled(true);
          return;
        }
      }

      // Disintegrate ONLY the written text & photos into particles, leaving the ruled cream paper intact!
      const hasContent = Boolean((entry?.text ?? '').trim()) || Boolean(entry?.photos?.length);
      if (hasContent && !prefersReducedMotion()) {
        const els = editor.getContentElements?.();
        if (els) {
          sound.play('paper_grab', 0.22);
          const animPromise = disintegrateDraftContent({
            pageEl: els.pageEl,
            textarea: els.textarea,
            photosWrap: els.photosWrap,
            root,
            duration: 1200,
          });
          editor.hideContentForDisintegrate?.();
          await animPromise;
          // Brief peaceful pause on the spotless blank sheet before closing back to the desk
          await new Promise((resolve) => window.setTimeout(resolve, 180));
        }
      }

      editor.close({ skipPersist: true });
      currentEntry = null;
      await refreshMeta();
      await syncIdleSheetVisibility();
      await tweenCamera(basePose.position, basePose.target, 0.65);
      sm.set(STATES.IDLE);
      inPaperView = false;
      panX = 0;
      panTargetX = 0;
      panVelocityX = 0;
      syncHud();
      hud.toast('Draft discarded');
    } finally {
      inSequence = false;
    }
  }

  async function handleSeal(entry) {
    if (inSequence || (!sm.is(STATES.WRITING) && !sm.is(STATES.IDLE))) return;
    if (!entry?.id) return;
    // Editing today's already-sealed note: save changes and return smoothly without duplicating it in the jar.
    if (!isDemoMode && entry.sealedAt !== null && entry.dateKey === journal.todayKey()) {
      inSequence = true;
      try {
        const updated = await journal.updateSealedToday(entry);
        const wasFromJar = editingFromJar;
        editingFromJar = false;
        if (wasFromJar) {
          await returnEditedEntryToJar(updated);
        } else {
          editor.close();
          currentEntry = null;
          await refreshMeta();
          await tweenCamera(basePose.position, basePose.target, 0.65);
          sm.set(STATES.IDLE);
          inPaperView = false;
          panX = 0;
          panTargetX = 0;
          panVelocityX = 0;
          await syncIdleSheetVisibility();
          syncHud();
        }
        hud.toast('Note updated');
      } catch (err) {
        console.error('[animation] update sealed note failed', err);
        hud.toast('Could not save your note — your draft is still open. Please try again.');
        editor.setEnabled(true);
      } finally {
        inSequence = false;
      }
      return;
    }
    inSequence = true;
    try {
      sm.set(STATES.SEALING);
      editor.setEnabled(false);
      syncHud();

      let sealed = entry;
      if (!isDemoMode) {
        try {
          if (entry.sealedAt === null) await journal.saveDraft(entry);
          sealed = await journal.seal(entry.id);
        } catch (err) {
          console.error('[animation] seal failed', err);
          sm.set(STATES.WRITING);
          editor.setEnabled(true);
          syncHud();
          hud.toast('Could not save your note — your draft is still open. Please try again.');
          return;
        }
      } else {
        sealed = { ...entry, sealedAt: Date.now() };
        demoEntries.push(sealed);
      }
      currentEntry = sealed;
      bus.emit(EVENTS.NOTE_SEALED, sealed);

      // Crossfade editor -> lightweight 3D sheet starting at the EXACT same pose & size as .mj-page (zero jump!)
      const matched = getMatchedSheetPose();
      const pageCanvas = await renderPage(sealed);
      removeAnimSheet();
      animSheet = createSheet(pageCanvas, { segX: 28, segY: 38 });
      animSheet.setFold(0);
      animSheet.mesh.position.copy(matched.sheetPos);
      animSheet.mesh.rotation.copy(matched.sheetRot);
      animSheet.mesh.scale.setScalar(matched.sheetScale);
      scene.add(animSheet.mesh);
      if (idleSheet) idleSheet.mesh.visible = false;

      const fade = { v: 1 };
      await awaitAnim(gsap.to(fade, { v: 0, duration: prefersReducedMotion() ? 0.08 : 0.24, onUpdate: () => editor.setOpacity(fade.v) }));
      editor.close();
      const camBackPromise = tweenCamera(basePose.position, basePose.target, 0.78);

      if (prefersReducedMotion()) {
        removeAnimSheet();
        const rest = await notes.drop(sealed.id, { startPos: { x: 0, y: 1.8, z: 0 } });
        if (!isDemoMode) await journal.saveRest(sealed.id, rest);
      } else {
        // Lid unscrews to oak sill while note folds into a packet & drops in under physics
        sound.play('lid_open');
        const lidOpen = jar.openLid();
        sound.play('paper_fold');
        const foldState = { t: 0 };
        const tl = gsap.timeline();
        tl.to(foldState, { t: 1, duration: 0.78, ease: 'power1.inOut', onUpdate: () => animSheet?.setFold(foldState.t) }, 0);
        tl.to(animSheet.mesh.scale, { x: 0.34, y: 0.34, z: 0.34, duration: 0.68, ease: 'power2.inOut' }, 0.12);
        await awaitAnim(tl);

        const dropStart = animSheet.mesh.position.clone();
        const dropRot = animSheet.mesh.rotation.clone();
        removeAnimSheet();
        await Promise.all([camBackPromise, awaitAnim(lidOpen), arcPacketIntoJar(sealed.id, dropStart, dropRot, 0.78)]);

        sound.play('paper_settle');
        const rest = await notes.drop(sealed.id, { startPos: { x: (Math.random() - 0.5) * 0.14, y: jar.mouth.y - 0.02, z: (Math.random() - 0.5) * 0.14 } });
        if (!isDemoMode) await journal.saveRest(sealed.id, rest);
        await awaitAnim(jar.closeLid({ onScrewStart: () => sound.play('lid_close') }));
      }

      currentEntry = null;
      await refreshMeta();
      sm.set(STATES.IDLE);
      inPaperView = false;
      panX = 0;
      panTargetX = 0;
      panVelocityX = 0;
      await syncIdleSheetVisibility();
      syncHud();
      if (!isDemoMode && typeof journal.consumePendingUnlocks === 'function') {
        try {
          const newlyUnlocked = journal.consumePendingUnlocks();
          const nextState = typeof journal.getUnlockState === 'function' ? await journal.getUnlockState() : null;
          applyUnlockUpdate({ ...(nextState ?? unlockState), newlyUnlocked }, { toast: true });
        } catch {
          // ignore unlock UI refresh errors after successful seal
        }
      }
    } finally {
      inSequence = false;
    }
  }

  async function handlePickEntry(picked) {
    if (inSequence || !sm.is(STATES.IDLE) || !picked) return;
    let entry = picked;
    if (!isDemoMode && !Array.isArray(entry.photos)) {
      inSequence = true;
      try {
        entry = await journal.getEntry(entry.id);
      } finally {
        inSequence = false;
      }
      if (!entry) {
        hud.toast('Could not open that note');
        return;
      }
    }
    const entryYear = Number(String(entry.dateKey || '').slice(0, 4));
    if (cupboardViewOpen) {
      await closeCupboard();
    }
    if (Number.isFinite(entryYear) && entryYear !== activeYear) {
      await switchActiveYear(entryYear);
    }
    if (customize.isOpen()) customize.close();
    inSequence = true;
    try {
      sm.set(STATES.PICKING);
      inPaperView = true;
      currentEntry = entry;
      bus.emit(EVENTS.NOTE_PICKED, entry);
      syncHud();

      if (prefersReducedMotion()) {
        reader.open(entry);
        reader.setOpacity(1);
        sm.set(STATES.READING);
        syncHud();
        return;
      }

      await liftEntryFromJar(entry);

      // Seamless crossfade to crisp selectable HTML reader
      reader.open(entry);
      reader.setOpacity(0);
      const fade = { v: 0 };
      await awaitAnim(gsap.to(fade, { v: 1, duration: 0.26, onUpdate: () => reader.setOpacity(fade.v) }));
      removeAnimSheet();

      sm.set(STATES.READING);
      syncHud();
    } finally {
      inSequence = false;
    }
  }

  async function handlePick() {
    if (inSequence || !sm.is(STATES.IDLE)) return;
    if (sealedCount <= 0) {
      hud.toast('The jar is empty');
      return;
    }
    let picked = null;
    if (isDemoMode) {
      const pool = await getEntriesForYear(activeYear);
      if (pool.length > 0) picked = pool[Math.floor(Math.random() * pool.length)];
    } else {
      picked = await journal.pickRandom(activeYear);
    }
    if (!picked) {
      hud.toast('The jar is empty');
      return;
    }
    await handlePickEntry(picked);
  }

  async function handleReturn(entry) {
    if (inSequence || !sm.is(STATES.READING)) return;
    const target = entry ?? currentEntry;
    if (!target) return;
    inSequence = true;
    try {
      sm.set(STATES.RETURNING);
      syncHud();

      if (prefersReducedMotion()) {
        reader.close();
        notes.settle(target.id, target.rest);
        await awaitAnim(jar.closeLid());
      } else {
        const matched = getMatchedSheetPose();
        const pageCanvas = await renderPage(target);
        removeAnimSheet();
        animSheet = createSheet(pageCanvas, { segX: 28, segY: 38 });
        animSheet.setFold(0);
        animSheet.mesh.position.copy(matched.sheetPos);
        animSheet.mesh.rotation.copy(matched.sheetRot);
        animSheet.mesh.scale.setScalar(matched.sheetScale);
        scene.add(animSheet.mesh);

        const fade = { v: 1 };
        await awaitAnim(gsap.to(fade, { v: 0, duration: 0.24, onUpdate: () => reader.setOpacity(fade.v) }));
        reader.close();

        const camBack = tweenCamera(basePose.position, basePose.target, 0.78);
        sound.play('paper_fold', 0.35);
        const fold = { t: 0 };
        const tl = gsap.timeline();
        tl.to(fold, { t: 1, duration: 0.68, ease: 'power1.inOut', onUpdate: () => animSheet?.setFold(fold.t) }, 0);
        tl.to(animSheet.mesh.scale, { x: 0.34, y: 0.34, z: 0.34, duration: 0.62, ease: 'power2.inOut' }, 0.08);
        await awaitAnim(tl);

        const dropStart = animSheet.mesh.position.clone();
        const dropRot = animSheet.mesh.rotation.clone();
        removeAnimSheet();
        await Promise.all([camBack, arcPacketIntoJar(target.id, dropStart, dropRot, 0.72)]);

        sound.play('paper_settle');
        if (target.rest) notes.settle(target.id, target.rest);
        else {
          const rest = await notes.drop(target.id, { startPos: { x: 0, y: jar.mouth.y - 0.04, z: 0 } });
          if (!isDemoMode) await journal.saveRest(target.id, rest);
        }

        // Screw lid back on from the sill (play sound when lid meets the threads)
        await awaitAnim(jar.closeLid({ onScrewStart: () => sound.play('lid_close') }));
      }

      bus.emit(EVENTS.NOTE_RETURNED, target);
      currentEntry = null;
      sm.set(STATES.IDLE);
      inPaperView = false;
      panX = 0;
      panTargetX = 0;
      panVelocityX = 0;
      syncHud();
      if (!isDemoMode && typeof journal.recordReturn === 'function') {
        try {
          applyUnlockUpdate(await journal.recordReturn(), { toast: true });
        } catch {
          // ignore unlock counter errors after returning note
        }
      }
    } finally {
      inSequence = false;
    }
  }

  async function handleForget(entry) {
    if (inSequence || !sm.is(STATES.READING)) return;
    const target = entry ?? currentEntry;
    if (!target?.id) return;
    inSequence = true;
    try {
      sm.set(STATES.RETURNING);
      syncHud();

      if (!isDemoMode) {
        try {
          await journal.forget(target.id);
        } catch (err) {
          console.error('[animation] forget failed', err);
          sm.set(STATES.READING);
          syncHud();
          hud.toast('Could not forget this memory — please try again.');
          return;
        }
      } else {
        demoEntries = demoEntries.filter((e) => e.id !== target.id);
      }

      notes.remove?.(target.id);

      const pageRect = reader.getPageRect();
      if (prefersReducedMotion()) {
        const fade = { v: 1 };
        await awaitAnim(gsap.to(fade, {
          v: 0,
          duration: 0.35,
          ease: 'power1.out',
          onUpdate: () => reader.setOpacity(fade.v),
        }));
        reader.close();
      } else {
        const pageCanvas = await renderPage(target);
        sound.play('paper_grab', 0.28);
        reader.beginDisintegrate();
        const camBack = tweenCamera(basePose.position, basePose.target, 1.05);
        await disintegratePage({
          pageCanvas,
          rect: pageRect,
          root,
          duration: 1350,
        });
        reader.close();
        await camBack;
      }

      // Close the open jar lid smoothly now that the memory is gone
      if (prefersReducedMotion()) {
        await awaitAnim(jar.closeLid());
      } else {
        await awaitAnim(jar.closeLid({ onScrewStart: () => sound.play('lid_close') }));
      }

      bus.emit(EVENTS.NOTE_FORGOTTEN, target);
      currentEntry = null;
      await refreshMeta();
      sm.set(STATES.IDLE);
      inPaperView = false;
      panX = 0;
      panTargetX = 0;
      panVelocityX = 0;
      await syncIdleSheetVisibility();
      syncHud();
      hud.toast('Memory forgotten');
    } finally {
      inSequence = false;
    }
  }

  // ---- Pointer parallax, narrow-screen horizontal drag pan & Raycaster hover/tap ----
  const hoverNdc = new THREE.Vector2();
  let lastHoverRaycastAt = 0;
  let dragPointerId = -1;
  let dragStartX = 0;
  let dragStartY = 0;
  let dragStartPan = 0;
  let lastDragX = 0;
  let lastDragAt = 0;
  let isCupboardDragging = false;
  let cupboardDragPointerId = -1;
  let cupboardDragStartX = 0;
  let cupboardLastDragX = 0;
  const canPan = () => (panMaxX - panMinX) > 0.04;

  function onPointerMove(e) {
    // Horizontal drag rolls the cupboard turntable smoothly while cupboard is open
    if (cupboardViewOpen && cupboardDragPointerId === e.pointerId && !inSequence) {
      const dx = e.clientX - cupboardDragStartX;
      if (!isCupboardDragging && Math.abs(dx) > 5) {
        isCupboardDragging = true;
        try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      }
      if (isCupboardDragging) {
        const stepDx = e.clientX - cupboardLastDragX;
        cupboardLastDragX = e.clientX;
        environment.cupboard?.rollBy?.(stepDx * 0.0085);
        cupboardCoastUntil = performance.now() + 900;
      }
      return;
    }

    // Handle horizontal drag panning on narrow/phone viewports first (zero raycasts!)
    if (dragPointerId === e.pointerId && canPan() && sm.is(STATES.IDLE) && !inSequence && !inPaperView) {
      const dx = e.clientX - dragStartX;
      const dy = e.clientY - dragStartY;
      if (!isPanning && Math.abs(dx) > 7 && Math.abs(dx) > Math.abs(dy) * 0.9) {
        isPanning = true;
        panVelocityX = 0;
        try { canvas.setPointerCapture(e.pointerId); } catch { /* ignore */ }
      }
      if (isPanning) {
        const now = performance.now();
        const rawTarget = dragStartPan - dx * panScale;
        // Soft rubber-band resistance at the edges of the windowsill
        if (rawTarget < panMinX) panTargetX = panMinX + (rawTarget - panMinX) * 0.22;
        else if (rawTarget > panMaxX) panTargetX = panMaxX + (rawTarget - panMaxX) * 0.22;
        else panTargetX = rawTarget;

        const dtMs = Math.max(8, now - lastDragAt);
        const instVel = -((e.clientX - lastDragX) * panScale) / (dtMs * 0.001);
        panVelocityX = panVelocityX * 0.4 + instVel * 0.6;
        lastDragX = e.clientX;
        lastDragAt = now;
        return;
      }
    }

    // Touch pointers shouldn't drive desktop parallax or hover raycasts
    if (e.pointerType === 'touch') return;

    const w = window.innerWidth || 1;
    const h = window.innerHeight || 1;
    pointerX = (e.clientX / w) * 2 - 1;
    pointerY = -(e.clientY / h) * 2 + 1;

    if (!sm.is(STATES.IDLE) || inSequence) return;
    const now = performance.now();
    if (now - lastHoverRaycastAt < 45) return;
    lastHoverRaycastAt = now;

    hoverNdc.set(pointerX, pointerY);
    raycaster.setFromCamera(hoverNdc, camera);

    if (cupboardViewOpen) {
      const hitArchiveJar = environment.cupboard?.hitTestJar?.(raycaster) !== null;
      canvas.style.cursor = hitArchiveJar ? 'pointer' : 'grab';
      return;
    }

    const hitPaper = Boolean(idleSheet?.mesh?.visible && raycaster.intersectObject(idleSheet.mesh, true).length > 0);
    const hitSparePaper = Boolean(environment?.sparePaper?.visible && raycaster.intersectObject(environment.sparePaper, true).length > 0);
    const hitPencil = Boolean(environment?.pencil && raycaster.intersectObject(environment.pencil, true).length > 0);
    const hitLantern = Boolean(environment?.lantern && raycaster.intersectObject(environment.lantern, true).length > 0);
    const hitDoor = Boolean(environment?.cupboard?.hitTestDoor?.(raycaster));
    const hitJar = raycaster.intersectObject(jar.wobblePivot, true).length > 0;

    canvas.style.cursor = (hitPaper || hitSparePaper || hitPencil || hitLantern || hitDoor || hitJar) ? 'pointer' : 'default';
  }

  let downX = 0;
  let downY = 0;
  let downT = 0;
  function onPointerDown(e) {
    downX = e.clientX;
    downY = e.clientY;
    downT = performance.now();
    if (cupboardViewOpen && !inSequence) {
      cupboardDragPointerId = e.pointerId;
      cupboardDragStartX = e.clientX;
      cupboardLastDragX = e.clientX;
      isCupboardDragging = false;
      return;
    }
    if (canPan() && sm.is(STATES.IDLE) && !inSequence && !inPaperView) {
      dragPointerId = e.pointerId;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      dragStartPan = panTargetX;
      lastDragX = e.clientX;
      lastDragAt = downT;
      isPanning = false;
      panVelocityX = 0;
    }
  }
  function endCupboardDrag(pointerId) {
    if (cupboardDragPointerId !== pointerId) return false;
    const wasDragging = isCupboardDragging;
    cupboardDragPointerId = -1;
    isCupboardDragging = false;
    try { canvas.releasePointerCapture(pointerId); } catch { /* ignore */ }
    return wasDragging;
  }
  function endDrag(pointerId) {
    if (dragPointerId !== pointerId) return;
    const wasDragging = isPanning;
    dragPointerId = -1;
    isPanning = false;
    try { canvas.releasePointerCapture(pointerId); } catch { /* ignore */ }
    if (wasDragging) {
      // Gentle flick momentum, then settle cleanly inside [panMinX, panMaxX]
      const projected = panTargetX + THREE.MathUtils.clamp(panVelocityX, -3.2, 3.2) * 0.16;
      panTargetX = THREE.MathUtils.clamp(projected, panMinX, panMaxX);
      panVelocityX = 0;
    }
  }
  function onPointerCancel(e) {
    endCupboardDrag(e.pointerId);
    endDrag(e.pointerId);
  }
  function onPointerUp(e) {
    const wasCupboardDragging = endCupboardDrag(e.pointerId);
    const wasDragging = isPanning;
    endDrag(e.pointerId);
    if (wasCupboardDragging || wasDragging || Math.hypot(e.clientX - downX, e.clientY - downY) > 10 || performance.now() - downT > 420) return;
    if (!sm.is(STATES.IDLE) || inSequence) return;
    const rect = canvas.getBoundingClientRect();
    pointerNdc.set(((e.clientX - rect.left) / rect.width) * 2 - 1, -((e.clientY - rect.top) / rect.height) * 2 + 1);
    raycaster.setFromCamera(pointerNdc, camera);

    // While cupboard is open, clicking any archive jar selects that year & closes shelf
    if (cupboardViewOpen) {
      const hitYear = environment.cupboard?.hitTestJar?.(raycaster);
      if (hitYear !== null && hitYear !== undefined) {
        playHaptic();
        void selectYearFromCupboard(hitYear);
      }
      return;
    }

    // Closed cupboard doors/knobs beneath the desk -> open past-years shelf
    if (environment.cupboard?.hitTestDoor?.(raycaster)) {
      playHaptic();
      void openCupboard();
      return;
    }

    // Paper sheet, spare paper, or yellow pencil -> open writer (paper lifts & camera zooms cleanly!)
    if (idleSheet?.mesh?.visible && raycaster.intersectObject(idleSheet.mesh, true).length > 0) {
      playHaptic();
      void handleOpenEditor();
      return;
    }
    if (environment?.sparePaper?.visible && raycaster.intersectObject(environment.sparePaper, true).length > 0) {
      playHaptic();
      void handleOpenEditor();
      return;
    }
    if (environment?.pencil && raycaster.intersectObject(environment.pencil, true).length > 0) {
      playHaptic();
      void handleOpenEditor();
      return;
    }

    // Active desk lamp -> smoothly toggle on / off
    if (environment?.lantern && raycaster.intersectObject(environment.lantern, true).length > 0) {
      playHaptic();
      const next = !lighting.isLanternOn();
      lighting.setLanternOn(next);
      sound.play(next ? 'lamp_on' : 'lamp_off');
      return;
    }

    // Jar -> take one note out (or gentle clink/toast if empty)
    if (raycaster.intersectObject(jar.wobblePivot, true).length > 0) {
      playHaptic();
      if (sealedCount > 0) {
        void handlePick();
      } else {
        sound.play('glass_clink', 0.42);
        jar.bump(0.85);
        hud.toast('The jar is empty');
      }
    }
  }

  function onWheel(e) {
    if (!cupboardViewOpen || inSequence) return;
    e.preventDefault();
    const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
    environment.cupboard?.rollBy?.(delta * 0.0045);
    cupboardCoastUntil = performance.now() + 900;
  }

  function onKeydown(e) {
    if (!cupboardViewOpen || inSequence) return;
    if (calendar.isOpen() || customize.isOpen()) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      void closeCupboard();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      environment.cupboard?.stepYear?.(-1);
      cupboardCoastUntil = performance.now() + 900;
      syncHud();
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      environment.cupboard?.stepYear?.(1);
      cupboardCoastUntil = performance.now() + 900;
      syncHud();
    }
  }

  window.addEventListener('pointermove', onPointerMove, { passive: true });
  window.addEventListener('keydown', onKeydown);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);
  canvas.addEventListener('pointercancel', onPointerCancel);
  canvas.addEventListener('wheel', onWheel, { passive: false });

  function update(dt) {
    const reduced = prefersReducedMotion();
    const damp = 1 - Math.exp(-dt * 3.8);
    smoothPX += (pointerX - smoothPX) * damp;
    smoothPY += (pointerY - smoothPY) * damp;

    // Smoothly damp horizontal pan offset (instant under reduced motion)
    if (reduced) {
      panX = THREE.MathUtils.clamp(panTargetX, panMinX, panMaxX);
    } else {
      const panDamp = 1 - Math.exp(-dt * (isPanning ? 22 : 10));
      panX += (panTargetX - panX) * panDamp;
      if (!isPanning && Math.abs(panTargetX - panX) < 0.001) panX = panTargetX;
    }

    // 1–2° subtle pointer camera parallax + horizontal phone pan (ONLY when in hero view!)
    if (!camTweenActive && !inPaperView) {
      const parallaxX = reduced || canPan() ? 0 : smoothPX * 0.16;
      const parallaxY = reduced || canPan() ? 0 : smoothPY * 0.08;
      camera.position.set(
        basePose.position.x + panX + parallaxX,
        basePose.position.y + parallaxY,
        basePose.position.z,
      );
      camera.lookAt(basePose.target.x + panX, basePose.target.y, basePose.target.z);
    }

    const flicker = lighting.update(dt, reduced);
    environment.update(dt, smoothPX, smoothPY, flicker, reduced);
    const envTransitioning = Boolean(environment.isTransitioning?.());
    if (envWasTransitioning && !envTransitioning) onShadowDirty?.();
    envWasTransitioning = envTransitioning;
    jar.update(dt, reduced);
    notes.setWobble?.(jar.wobblePivot.rotation.z);
    notes.update(dt);
    dust.update(dt, reduced);

    if (cupboardViewOpen) {
      const focused = environment.cupboard?.getFocusedYear?.();
      if (focused !== undefined && focused !== lastCupboardFocusedYear) {
        syncHud();
      }
    }
  }

  const isActive = () =>
    inSequence ||
    camTweenActive ||
    isPanning ||
    isCupboardDragging ||
    Math.abs(panTargetX - panX) > 0.002 ||
    Boolean(environment.cupboard?.isTransitioning?.()) ||
    Boolean(environment.isTransitioning?.()) ||
    (cupboardViewOpen && !prefersReducedMotion() && performance.now() < cupboardCoastUntil) ||
    Boolean(jar.isWobbling?.()) ||
    notes.isActive?.() ||
    sm.isTransitioning?.() ||
    Boolean(lighting.isLanternTransitioning?.());

  const needsShadowUpdate = () =>
    inSequence ||
    Boolean(jar.isWobbling?.()) ||
    notes.isActive?.() ||
    sm.isTransitioning?.();

  return {
    state: sm,
    dust,
    isActive,
    needsShadowUpdate,
    resize: () => {
      if (cupboardViewOpen && !inSequence) {
        const pose = getCupboardCameraPose();
        camera.position.copy(pose.position);
        camera.lookAt(pose.target);
        return;
      }
      if (!inPaperView) applyHeroFraming(true);
    },
    update,
    setBasePose(pos, target) {
      basePose.position.copy(pos);
      basePose.target.copy(target);
      camera.position.copy(pos);
      camera.lookAt(target);
    },
    getMatchedSheetPose,
    getBasePose: () => basePose,
    setWindowTheme: (id, opts) => applyWindowTheme(id, opts),
    setLampStyle: (id, opts) => applyLampStyle(id, opts),
    setPlantStyle: (id, opts) => applyPlantStyle(id, opts),
    openCupboard,
    closeCupboard,
    selectYear: (year) => selectYearFromCupboard(year),
    getActiveYear: () => activeYear,
    getYears: () => yearsList.map((y) => ({ ...y })),
    getRoomSettings: () => ({ ...currentRoomSettings }),
    async start(preloadedMeta = null) {
      await journal.init?.();
      await jar.tagReadyPromise;

      if (isDemoMode) {
        demoEntries = notes.buildDemoEntries(flags.demo);
        hasSealedToday = false;
        activeDraft = null;
        applyYearsList(computeYearsFromList(demoEntries));
        notes.restore(filterSealedByYear(demoEntries, activeYear));
      } else {
        const allMeta = Array.isArray(preloadedMeta) ? preloadedMeta : await journal.listEntryMeta();
        applyMetaSnapshot(allMeta);
        notes.restore(filterSealedByYear(allMeta, activeYear));
        if (!ctx.initialUnlockState && typeof journal.syncUnlocks === 'function') {
          const sealedTotal = allMeta.filter((e) => e.sealedAt !== null).length;
          applyUnlockUpdate(await journal.syncUnlocks(sealedTotal), { toast: false });
        }
      }

      await syncIdleSheetVisibility();
      sm.set(STATES.IDLE);
      syncHud();
    },
    pick: handlePick,
    openEditor: handleOpenEditor,
    dispose() {
      if (disposed) return;
      disposed = true;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('keydown', onKeydown);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerCancel);
      canvas.removeEventListener('wheel', onWheel);
      if (idleSheet) {
        scene.remove(idleSheet.mesh);
        idleSheet.dispose?.();
        idleSheet = null;
      }
      removeAnimSheet();
      dust.dispose();
      customize.dispose();
      editor.dispose();
      reader.dispose();
      calendar.dispose();
      hud.dispose();
    },
  };
}
