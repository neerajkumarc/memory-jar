import * as THREE from 'three';
import gsap from 'gsap';
import { STATES, EVENTS } from './core/contracts.js';
import { createStateMachine } from './core/state.js';
import { IDLE_SHEET_TRANSFORM } from './scene/camera.js';
import { renderPage } from './paper/pageTexture.js';
import { createSheet } from './paper/sheet.js';
import { createEditor } from './ui/editor.js';
import { createReader } from './ui/reader.js';
import { createHud } from './ui/hud.js';
import { createSound } from './ui/sound.js';

/** @returns {boolean} */
function prefersReducedMotion() {
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** @param {gsap.core.Timeline | gsap.core.Tween | null | undefined} anim */
function awaitAnim(anim) {
  if (!anim || anim.progress() >= 1) return Promise.resolve();
  return new Promise((resolve) => {
    const prevComplete = anim.eventCallback('onComplete');
    const prevInterrupt = anim.eventCallback('onInterrupt');
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      resolve();
    };
    anim.eventCallback('onComplete', function () {
      if (typeof prevComplete === 'function') prevComplete.apply(this, arguments);
      finish();
    });
    anim.eventCallback('onInterrupt', function () {
      if (typeof prevInterrupt === 'function') prevInterrupt.apply(this, arguments);
      finish();
    });
  });
}

/**
 * Helper: animate an Object3D along a quadratic Bezier curve.
 * @param {THREE.Object3D} obj
 * @param {THREE.Vector3} p0
 * @param {THREE.Vector3} p1
 * @param {THREE.Vector3} p2
 * @param {number} duration
 * @param {{ ease?: string, onUpdate?: (t: number) => void }} [opts]
 */
function tweenArc(obj, p0, p1, p2, duration, opts = {}) {
  const state = { t: 0 };
  const tmp = new THREE.Vector3();
  return gsap.to(state, {
    t: 1,
    duration,
    ease: opts.ease ?? 'power2.inOut',
    onUpdate() {
      const u = 1 - state.t;
      tmp.set(0, 0, 0)
        .addScaledVector(p0, u * u)
        .addScaledVector(p1, 2 * u * state.t)
        .addScaledVector(p2, state.t * state.t);
      obj.position.copy(tmp);
      opts.onUpdate?.(state.t);
    },
  });
}

/**
 * Central state machine and animation director for Memory Jar.
 * Only this module changes application state.
 *
 * @param {{
 *   flags: any,
 *   renderer: THREE.WebGLRenderer,
 *   scene: THREE.Scene,
 *   camera: THREE.PerspectiveCamera,
 *   bus: any,
 *   rig: any,
 *   jar: any,
 *   notes: any,
 *   journal: any,
 *   root: HTMLElement,
 *   canvas: HTMLCanvasElement,
 * }} ctx
 */
export function createDirector(ctx) {
  const { scene, camera, bus, rig, jar, notes, journal, root, canvas } = ctx;
  const sound = createSound();

  const sm = createStateMachine((next, prev) => {
    bus.emit(EVENTS.STATE_CHANGE, next, prev);
  });

  /** @type {any} */
  let idleSheet = null;
  /** @type {any} */
  let animSheet = null;
  /** @type {any} */
  let currentEntry = null;
  /** @type {gsap.core.Timeline[]} */
  let activeTimelines = [];
  let spedUp = false;
  let sealedCount = 0;
  let hasSealedToday = false;
  let activeDraft = null;
  let disposed = false;

  const raycaster = new THREE.Raycaster();
  const pointerNdc = new THREE.Vector2();
  let downX = 0;
  let downY = 0;
  let downTime = 0;

  function trackTimeline(tl) {
    activeTimelines.push(tl);
    if (spedUp) tl.timeScale(3.2);
    return tl;
  }

  function clearTimelines() {
    for (const tl of activeTimelines) tl.kill();
    activeTimelines = [];
    spedUp = false;
  }

  function speedUpActive() {
    if (spedUp) return;
    spedUp = true;
    for (const tl of activeTimelines) {
      if (typeof tl.timeScale === 'function') tl.timeScale(3.2);
    }
  }

  function placeSheetAtIdle(sheet) {
    const t = rig.getIdleSheetTransform?.() ?? IDLE_SHEET_TRANSFORM;
    sheet.mesh.position.set(t.position.x, t.position.y, t.position.z);
    sheet.mesh.rotation.set(t.rotation.x, t.rotation.y, t.rotation.z);
    sheet.mesh.scale.set(1, 1, 1);
  }

  function placeSheetFlatInFrontOfCamera(sheet, distFactor = 0.85) {
    const ov = rig.getOverheadPageTransform?.(sheet.width, sheet.height, distFactor);
    if (ov) {
      sheet.mesh.position.copy(ov.target);
      sheet.mesh.rotation.set(-Math.PI / 2, 0, 0);
      sheet.mesh.scale.set(1, 1, 1);
    } else {
      placeSheetAtIdle(sheet);
    }
  }

  async function refreshJournalMeta() {
    sealedCount = await journal.countSealed();
    hasSealedToday = await journal.hasSealedToday();
    activeDraft = await journal.getStoredDraft();
  }

  function syncHud() {
    hud.setState(sm.get(), {
      sealedCount,
      hasSealedToday,
      hasActiveDraft: Boolean(activeDraft),
      muted: sound.isMuted(),
    });
  }

  async function ensureIdleSheet(entry) {
    if (!idleSheet) {
      const c = await renderPage(entry);
      idleSheet = createSheet(c);
      idleSheet.mesh.name = 'idle-sheet';
      scene.add(idleSheet.mesh);
    } else {
      const c = await renderPage(entry);
      idleSheet.updateCanvas(c);
    }
    idleSheet.setFold(0);
    placeSheetAtIdle(idleSheet);
    idleSheet.mesh.visible = true;
  }

  function removeAnimSheet() {
    if (animSheet) {
      scene.remove(animSheet.mesh);
      animSheet.dispose?.();
      animSheet = null;
    }
  }

  async function syncIdleSheetVisibility() {
    if (!hasSealedToday || activeDraft) {
      const entry = activeDraft ?? await journal.getDraft(journal.todayKey());
      await ensureIdleSheet(entry);
    } else if (idleSheet) {
      idleSheet.mesh.visible = false;
    }
  }

  // ---- UI ----
  const editor = createEditor({
    root,
    journal,
    onChange() {
      // draft saved inside editor via journal.saveDraft
    },
    async onSeal(entry) {
      await handleSeal(entry);
    },
    async onDiscard(entry) {
      await handleDiscard(entry);
    },
    async onClose() {
      await handleCloseEditor();
    },
  });

  const reader = createReader({
    root,
    async onReturn(entry) {
      await handleReturn(entry);
    },
  });

  const hud = createHud({
    root,
    onPick() {
      handlePick();
    },
    onWrite() {
      handleOpenEditor();
    },
    onMute(muted) {
      sound.setMuted(muted);
      bus.emit(EVENTS.MUTE_CHANGED, muted);
    },
    async onExport() {
      try {
        await journal.downloadBackup();
        hud.toast('Backup saved');
      } catch (err) {
        console.error('[director] export failed', err);
        hud.toast('Could not export backup');
      }
    },
    async onImport(file) {
      try {
        const result = await journal.importBackupFile(file);
        const sealed = await journal.getSealedEntries();
        notes.restore(sealed);
        await refreshJournalMeta();
        await syncIdleSheetVisibility();
        syncHud();
        hud.toast(`Restored ${result?.count ?? sealed.length} notes`);
      } catch (err) {
        console.error('[director] import failed', err);
        hud.toast('Could not import that file');
      }
    },
  });

  // ---- Flows ----
  async function handleOpenEditor() {
    if (!sm.is(STATES.IDLE)) return;
    if (hasSealedToday && !activeDraft) {
      hud.toast('Come back tomorrow');
      return;
    }

    sound.play('paper_fold', 0.22);
    sm.set(STATES.WRITING);
    rig.setOrbit(false);
    syncHud();

    const entry = await journal.getActiveDraft();
    currentEntry = entry;
    await ensureIdleSheet(entry);

    await rig.goTo('overhead', { duration: 1.25 });
    editor.open(entry);
    editor.setOpacity(0);
    editor.setEnabled(true);

    // 200ms invisible crossfade from 3D sheet to HTML editor
    const fadeObj = { v: 0 };
    await awaitAnim(gsap.to(fadeObj, {
      v: 1,
      duration: prefersReducedMotion() ? 0.12 : 0.2,
      onUpdate() {
        editor.setOpacity(fadeObj.v);
      },
      onComplete() {
        if (idleSheet) idleSheet.mesh.visible = false;
      },
    }));
  }

  async function handleCloseEditor() {
    if (!sm.is(STATES.WRITING)) return;
    const entry = editor.getEntry();
    if (entry && entry.sealedAt === null && ((entry.text ?? '').trim().length > 0 || (entry.photos?.length ?? 0) > 0)) {
      await journal.saveDraft(entry);
    }
    await refreshJournalMeta();
    if (entry) await ensureIdleSheet(entry);

    const fadeObj = { v: 1 };
    await awaitAnim(gsap.to(fadeObj, {
      v: 0,
      duration: prefersReducedMotion() ? 0.12 : 0.2,
      onUpdate() {
        editor.setOpacity(fadeObj.v);
      },
    }));
    editor.close();
    currentEntry = null;

    await rig.goTo('idle', { duration: 1.15 });
    sm.set(STATES.IDLE);
    rig.setOrbit(true);
    await syncIdleSheetVisibility();
    syncHud();
  }

  async function handleDiscard(entry) {
    if (!sm.is(STATES.WRITING)) return;
    if (entry?.id) await journal.discard(entry.id);
    editor.close();
    currentEntry = null;
    await refreshJournalMeta();

    await rig.goTo('idle', { duration: 1.0 });
    sm.set(STATES.IDLE);
    rig.setOrbit(true);
    await syncIdleSheetVisibility();
    syncHud();
    hud.toast('Draft discarded');
  }

  async function handleSeal(entry) {
    if (!sm.is(STATES.WRITING) && !sm.is(STATES.IDLE)) return;
    if (!entry?.id) return;

    sm.set(STATES.SEALING);
    rig.setOrbit(false);
    editor.setEnabled(false);
    syncHud();

    // Flush the latest draft text/photos, then commit the seal in ONE
    // IndexedDB transaction BEFORE any animation starts so closing the tab
    // mid-fold loses nothing.
    if (entry.sealedAt === null) {
      await journal.saveDraft(entry);
    }
    const sealed = await journal.seal(entry.id);
    currentEntry = sealed;
    bus.emit(EVENTS.NOTE_SEALED, sealed);

    // Prepare the 3D sheet with the sealed entry's texture
    const pageCanvas = await renderPage(sealed);
    removeAnimSheet();
    animSheet = createSheet(pageCanvas);
    animSheet.mesh.name = 'sealing-sheet';
    animSheet.setFold(0);
    placeSheetFlatInFrontOfCamera(animSheet, 0.85);
    scene.add(animSheet.mesh);
    if (idleSheet) idleSheet.mesh.visible = false;

    // 200ms crossfade HTML editor -> 3D sheet
    const fadeObj = { v: 1 };
    await awaitAnim(gsap.to(fadeObj, {
      v: 0,
      duration: prefersReducedMotion() ? 0.1 : 0.2,
      onUpdate() { editor.setOpacity(fadeObj.v); },
    }));
    editor.close();

    if (prefersReducedMotion()) {
      const rest = await notes.drop(sealed.id, {
        startPos: { x: 0, y: 1.85, z: 0 },
      });
      await journal.saveRest(sealed.id, rest);
      removeAnimSheet();
      await rig.goTo('idle', { duration: 0.2, instant: true });
      await refreshJournalMeta();
      sm.set(STATES.IDLE);
      rig.setOrbit(true);
      await syncIdleSheetVisibility();
      syncHud();
      hud.toast('Folded away');
      return;
    }

    // Move camera back to idle view to watch the seal
    const camPromise = rig.goTo('idle', { duration: 1.1 });

    // Place sheet comfortably above the table as it begins to fold
    const foldState = { t: 0 };
    const tl = trackTimeline(gsap.timeline());
    sound.play('paper_fold');

    tl.to(animSheet.mesh.position, {
      x: 0,
      y: 0.85,
      z: 1.65,
      duration: 0.9,
      ease: 'power2.out',
    }, 0);

    tl.to(animSheet.mesh.rotation, {
      x: -Math.PI * 0.25,
      y: 0,
      z: 0,
      duration: 0.9,
      ease: 'power2.out',
    }, 0);

    tl.to(foldState, {
      t: 1,
      duration: 1.8,
      ease: 'power1.inOut',
      onUpdate() {
        animSheet?.setFold(foldState.t);
      },
    }, 0.25);

    // Unscrew and lift lid while folding finishes
    tl.add(() => {
      sound.play('lid_open');
      const lidOpen = jar.openLid();
      if (lidOpen) trackTimeline(lidOpen);
    }, 1.35);

    // Shrink folded packet to 45% (0.33 x 0.32) and arc through the jar mouth
    const p0 = new THREE.Vector3(0, 0.85, 1.65);
    const p1 = new THREE.Vector3(0, 2.75, 0.82);
    const mouthY = jar.mouth?.y ?? 2.0;
    const p2 = new THREE.Vector3(0, mouthY + 0.08, 0);

    tl.to(animSheet.mesh.scale, {
      x: 0.45,
      y: 0.45,
      z: 0.45,
      duration: 0.9,
      ease: 'power2.inOut',
    }, 2.0);

    tl.add(tweenArc(animSheet.mesh, p0, p1, p2, 1.25, {
      ease: 'power2.inOut',
    }), 2.15);

    tl.to(animSheet.mesh.rotation, {
      x: -Math.PI / 2,
      y: 0.25,
      z: 0.1,
      duration: 1.15,
      ease: 'power2.inOut',
    }, 2.2);

    await Promise.all([camPromise, awaitAnim(tl)]);

    // Swap deforming sheet for physics packet dropping through the mouth
    removeAnimSheet();
    sound.play('paper_settle');
    const rest = await notes.drop(sealed.id, {
      startPos: { x: (Math.random() - 0.5) * 0.1, y: mouthY - 0.02, z: (Math.random() - 0.5) * 0.1 },
    });
    await journal.saveRest(sealed.id, rest);

    // Close lid
    sound.play('lid_close');
    const lidClose = jar.closeLid();
    if (lidClose) {
      trackTimeline(lidClose);
      await awaitAnim(lidClose);
    }

    clearTimelines();
    currentEntry = null;
    await refreshJournalMeta();
    sm.set(STATES.IDLE);
    rig.setOrbit(true);
    await syncIdleSheetVisibility();
    syncHud();
  }

  async function handlePick() {
    if (!sm.is(STATES.IDLE)) return;
    if (sealedCount <= 0) {
      hud.toast('The jar is empty');
      return;
    }

    const picked = await journal.pickRandom();
    if (!picked) {
      hud.toast('The jar is empty');
      return;
    }

    sm.set(STATES.PICKING);
    rig.setOrbit(false);
    currentEntry = picked;
    bus.emit(EVENTS.NOTE_PICKED, picked);
    syncHud();

    if (idleSheet) idleSheet.mesh.visible = false;

    if (prefersReducedMotion()) {
      await rig.goTo('reading', { duration: 0.2, instant: true });
      reader.open(picked);
      reader.setOpacity(1);
      sm.set(STATES.READING);
      syncHud();
      return;
    }

    sound.play('glass_clink', 0.25);
    sound.play('lid_open');
    const lidOpen = jar.openLid();
    if (lidOpen) {
      trackTimeline(lidOpen);
      await awaitAnim(lidOpen);
    }

    notes.stir?.();

    const packet = notes.lift(picked.id);
    const mouthY = jar.mouth?.y ?? 2.0;

    // Render target sheet in advance
    const pageCanvas = await renderPage(picked);
    removeAnimSheet();
    animSheet = createSheet(pageCanvas);
    animSheet.mesh.name = 'reading-sheet';
    animSheet.setFold(1);
    animSheet.mesh.scale.set(0.45, 0.45, 0.45);
    animSheet.mesh.visible = false;
    scene.add(animSheet.mesh);

    if (packet) {
      const startP = packet.position.clone();
      const midP = new THREE.Vector3(0, mouthY + 0.15, 0);
      const endP = new THREE.Vector3(0, mouthY + 0.72, 0.55);

      const liftTl = trackTimeline(gsap.timeline());
      liftTl.add(tweenArc(packet, startP, midP, endP, 1.05, { ease: 'power2.out' }), 0);
      liftTl.to(packet.rotation, { x: -Math.PI * 0.35, y: 0.2, z: 0, duration: 1.05, ease: 'power2.out' }, 0);
      await awaitAnim(liftTl);

      // Copy packet pose to animSheet and dispose temp packet
      animSheet.mesh.position.copy(packet.position);
      animSheet.mesh.rotation.copy(packet.rotation);
      packet.removeFromParent();
    } else {
      animSheet.mesh.position.set(0, mouthY + 0.5, 0.4);
      animSheet.mesh.rotation.set(-Math.PI * 0.35, 0, 0);
    }

    // Close lid gently while note flies toward camera
    sound.play('lid_close');
    const lidClose = jar.closeLid();
    if (lidClose) trackTimeline(lidClose);

    // Move camera overhead and unfold the note
    animSheet.mesh.visible = true;
    const ov = rig.getOverheadPageTransform?.(animSheet.width, animSheet.height, 0.85);
    const targetPos = ov ? ov.target.clone() : new THREE.Vector3(0, 0.008, 1.85);

    const camPromise = rig.goTo('reading', { duration: 1.15 });
    const unfoldState = { t: 1 };
    const flyTl = trackTimeline(gsap.timeline());
    sound.play('paper_fold', 0.32);

    flyTl.to(animSheet.mesh.position, {
      x: targetPos.x,
      y: targetPos.y,
      z: targetPos.z,
      duration: 1.05,
      ease: 'power2.inOut',
    }, 0);
    flyTl.to(animSheet.mesh.rotation, {
      x: -Math.PI / 2,
      y: 0,
      z: 0,
      duration: 1.05,
      ease: 'power2.inOut',
    }, 0);
    flyTl.to(animSheet.mesh.scale, {
      x: 1,
      y: 1,
      z: 1,
      duration: 1.05,
      ease: 'power2.inOut',
    }, 0);
    flyTl.to(unfoldState, {
      t: 0,
      duration: 1.15,
      ease: 'power2.out',
      onUpdate() {
        animSheet?.setFold(unfoldState.t);
      },
    }, 0.25);

    await Promise.all([camPromise, awaitAnim(flyTl)]);

    // 200ms crossfade 3D sheet -> real selectable HTML reader
    reader.open(picked);
    reader.setOpacity(0);
    const fadeObj = { v: 0 };
    await awaitAnim(gsap.to(fadeObj, {
      v: 1,
      duration: 0.2,
      onUpdate() { reader.setOpacity(fadeObj.v); },
    }));
    removeAnimSheet();
    clearTimelines();

    sm.set(STATES.READING);
    syncHud();
  }

  async function handleReturn(entry) {
    if (!sm.is(STATES.READING)) return;
    const target = entry ?? currentEntry;
    if (!target) return;

    sm.set(STATES.RETURNING);
    syncHud();

    if (prefersReducedMotion()) {
      reader.close();
      notes.settle(target.id, target.rest);
      await rig.goTo('idle', { duration: 0.2, instant: true });
      currentEntry = null;
      sm.set(STATES.IDLE);
      rig.setOrbit(true);
      await syncIdleSheetVisibility();
      syncHud();
      return;
    }

    const pageCanvas = await renderPage(target);
    removeAnimSheet();
    animSheet = createSheet(pageCanvas);
    animSheet.mesh.name = 'returning-sheet';
    animSheet.setFold(0);
    placeSheetFlatInFrontOfCamera(animSheet, 0.85);
    scene.add(animSheet.mesh);

    // 200ms crossfade HTML reader -> 3D sheet
    const fadeObj = { v: 1 };
    await awaitAnim(gsap.to(fadeObj, {
      v: 0,
      duration: 0.2,
      onUpdate() { reader.setOpacity(fadeObj.v); },
    }));
    reader.close();

    const camPromise = rig.goTo('idle', { duration: 1.05 });
    const foldState = { t: 0 };
    const tl = trackTimeline(gsap.timeline());
    sound.play('paper_fold');

    tl.to(foldState, {
      t: 1,
      duration: 1.25,
      ease: 'power1.inOut',
      onUpdate() { animSheet?.setFold(foldState.t); },
    }, 0);
    tl.to(animSheet.mesh.scale, {
      x: 0.45,
      y: 0.45,
      z: 0.45,
      duration: 0.85,
      ease: 'power2.inOut',
    }, 0.5);

    tl.add(() => {
      sound.play('lid_open');
      const lidOpen = jar.openLid();
      if (lidOpen) trackTimeline(lidOpen);
    }, 0.55);

    const p0 = animSheet.mesh.position.clone();
    const mouthY = jar.mouth?.y ?? 2.0;
    const p1 = new THREE.Vector3(0, 2.75, 0.8);
    const p2 = new THREE.Vector3(0, mouthY + 0.08, 0);

    tl.add(tweenArc(animSheet.mesh, p0, p1, p2, 1.0, { ease: 'power2.inOut' }), 0.7);
    tl.to(animSheet.mesh.rotation, { x: -Math.PI / 2, y: 0.2, z: 0, duration: 0.9, ease: 'power2.inOut' }, 0.7);

    await Promise.all([camPromise, awaitAnim(tl)]);

    removeAnimSheet();
    sound.play('paper_settle');
    const rest = await notes.drop(target.id, {
      startPos: { x: (Math.random() - 0.5) * 0.1, y: mouthY - 0.02, z: (Math.random() - 0.5) * 0.1 },
    });
    await journal.saveRest(target.id, rest);

    sound.play('lid_close');
    const lidClose = jar.closeLid();
    if (lidClose) {
      trackTimeline(lidClose);
      await awaitAnim(lidClose);
    }

    bus.emit(EVENTS.NOTE_RETURNED, target);
    clearTimelines();
    currentEntry = null;
    sm.set(STATES.IDLE);
    rig.setOrbit(true);
    await syncIdleSheetVisibility();
    syncHud();
  }

  // ---- Canvas tap / raycast handling ----
  function onPointerDown(e) {
    downX = e.clientX;
    downY = e.clientY;
    downTime = performance.now();
  }

  function onPointerUp(e) {
    const moved = Math.hypot(e.clientX - downX, e.clientY - downY);
    const elapsed = performance.now() - downTime;
    if (moved > 8 || elapsed > 450) return;

    if (sm.isTransitioning()) {
      speedUpActive();
      return;
    }

    if (!sm.is(STATES.IDLE)) return;

    const rect = canvas.getBoundingClientRect();
    pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointerNdc, camera);

    // Check sheet first (closer to camera)
    if (idleSheet && idleSheet.mesh.visible) {
      const sheetHits = raycaster.intersectObject(idleSheet.mesh, true);
      if (sheetHits.length > 0) {
        handleOpenEditor();
        return;
      }
    }

    // Check jar
    const jarHits = raycaster.intersectObject(jar.group, true);
    if (jarHits.length > 0) {
      handlePick();
    }
  }

  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);

  return {
    state: sm,
    async start() {
      await journal.init?.();
      const sealed = await journal.getSealedEntries();
      notes.restore(sealed);
      await refreshJournalMeta();
      await syncIdleSheetVisibility();

      sm.set(STATES.IDLE);
      rig.setOrbit(true);
      syncHud();
    },
    openEditor: handleOpenEditor,
    pick: handlePick,
    dispose() {
      if (disposed) return;
      disposed = true;
      clearTimelines();
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointerup', onPointerUp);
      if (idleSheet) {
        scene.remove(idleSheet.mesh);
        idleSheet.dispose?.();
      }
      removeAnimSheet();
      editor.dispose();
      reader.dispose();
      hud.dispose();
    },
  };
}
