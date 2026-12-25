import * as THREE from 'three';
import gsap from 'gsap';

/**
 * Exact idle A5 sheet transform (1 world unit = 10 cm).
 *
 * Jar sits at origin with outer radius 0.65 (front edge at z = 0.65).
 * Sheet is A5 (1.48 x 2.10), flat at y = 0.008, rotated -PI/2 about X so its
 * long axis runs along Z toward the camera.
 * Centered at z = 1.85 so its back edge (1.85 - 1.05 = 0.80) leaves a clean
 * 0.15 unit (1.5 cm) gap in front of the jar base instead of clipping it.
 */
export const IDLE_SHEET_TRANSFORM = Object.freeze({
  position: Object.freeze({ x: 0, y: 0.008, z: 1.85 }),
  rotation: Object.freeze({ x: -Math.PI / 2, y: 0, z: 0 }),
  size: Object.freeze({ width: 1.48, height: 2.10 }),
});

/** Narrow orbit drag limits (radians) around the active view. */
const MAX_AZIMUTH_DELTA = 0.35;
const MAX_POLAR_DELTA = 0.12;

/** @returns {boolean} */
function prefersReducedMotion() {
  return typeof window.matchMedia === 'function'
    && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * @param {THREE.PerspectiveCamera} camera
 * @param {number} pageW
 * @param {number} pageH
 * @param {number} [fill=0.85]
 */
function computeOverheadTransform(camera, pageW = 1.48, pageH = 2.10, fill = 0.85) {
  const aspect = Math.max(0.25, camera.aspect || (window.innerWidth / window.innerHeight));
  const vFov = THREE.MathUtils.degToRad(camera.fov || 38);
  const tanHalfV = Math.tan(vFov / 2);

  // Distance so the page fills `fill` (~84-88%) of the limiting viewport axis.
  const distH = (pageH / fill) / (2 * tanHalfV);
  const distW = (pageW / fill) / (2 * tanHalfV * aspect);
  const distance = Math.max(distH, distW);

  const cx = IDLE_SHEET_TRANSFORM.position.x;
  const cy = IDLE_SHEET_TRANSFORM.position.y;
  const cz = IDLE_SHEET_TRANSFORM.position.z;

  return {
    // Tiny +0.02 Z offset keeps camera.lookAt aligned with top-of-page = -Z
    // and prevents gimbal flip without changing camera.up.
    position: new THREE.Vector3(cx, cy + distance, cz + 0.02),
    target: new THREE.Vector3(cx, cy, cz),
    distance,
    fill,
  };
}

/**
 * Compute camera position & look target for a named view, adapting cleanly
 * for portrait phones (`aspect < 1`) and desktop screens.
 *
 * @param {string} view
 * @param {THREE.PerspectiveCamera} camera
 * @param {{ pageW?: number, pageH?: number, fill?: number }} [opts]
 */
function getViewPose(view, camera, opts = {}) {
  const aspect = Math.max(0.25, camera.aspect || (window.innerWidth / window.innerHeight));
  const portraitT = THREE.MathUtils.clamp((1.05 - aspect) / 0.6, 0, 1);

  switch (view) {
    case 'overhead':
    case 'reading': {
      const ov = computeOverheadTransform(
        camera,
        opts.pageW ?? IDLE_SHEET_TRANSFORM.size.width,
        opts.pageH ?? IDLE_SHEET_TRANSFORM.size.height,
        opts.fill ?? 0.85,
      );
      return { position: ov.position, target: ov.target };
    }
    case 'close':
      return {
        position: new THREE.Vector3(0, 1.55 + portraitT * 0.35, 3.15 + portraitT * 1.15),
        target: new THREE.Vector3(0, 0.92, 0.05),
      };
    case 'eyeHeight':
      // Standing human eye height (~1.6 m above floor y = -7.2 => y = 8.8 above table).
      return {
        position: new THREE.Vector3(
          0,
          THREE.MathUtils.lerp(8.8, 9.6, portraitT),
          THREE.MathUtils.lerp(6.8, 9.2, portraitT),
        ),
        target: new THREE.Vector3(0, 0.55, 0.75),
      };
    case 'angleLeft':
      return {
        position: new THREE.Vector3(-4.2 - portraitT * 1.0, 2.55 + portraitT * 0.5, 4.35 + portraitT * 1.4),
        target: new THREE.Vector3(0, 0.80, 0.30),
      };
    case 'angleRight':
      return {
        position: new THREE.Vector3(4.2 + portraitT * 1.0, 2.55 + portraitT * 0.5, 4.35 + portraitT * 1.4),
        target: new THREE.Vector3(0, 0.80, 0.30),
      };
    case 'idle':
    default: {
      // Calm seated hero angle showing tabletop grain, window light, molding depth,
      // full jar (origin, height 2.0), and flat A5 sheet (z: 0.80..2.90) together.
      return {
        position: new THREE.Vector3(
          0,
          THREE.MathUtils.lerp(3.22, 4.15, portraitT),
          THREE.MathUtils.lerp(6.55, 8.95, portraitT),
        ),
        target: new THREE.Vector3(
          0,
          THREE.MathUtils.lerp(0.66, 0.62, portraitT),
          THREE.MathUtils.lerp(0.64, 0.70, portraitT),
        ),
      };
    }
  }
}

/**
 * Create the calm camera rig with slow GSAP view transitions, subtle idle
 * breathing, narrow damped orbit drag, and portrait-phone-first framing.
 *
 * @param {THREE.PerspectiveCamera} camera
 * @param {HTMLElement} [domElement]
 */
export function createCameraRig(camera, domElement) {
  let activeView = 'idle';
  let orbitEnabled = false;
  let breathTime = 0;
  let isDragging = false;
  let lastX = 0;
  let lastY = 0;

  // Base pose (updated by goTo / resize).
  const basePos = new THREE.Vector3();
  const baseTarget = new THREE.Vector3();
  const currentTarget = new THREE.Vector3();

  // Orbit offset angles (clamped tightly).
  let targetAzimuth = 0;
  let targetPolar = 0;
  let currentAzimuth = 0;
  let currentPolar = 0;

  // Scratch vectors to avoid per-frame allocations.
  const spherical = new THREE.Spherical();
  const offset = new THREE.Vector3();
  const desiredPos = new THREE.Vector3();

  /** @type {gsap.core.Tween | null} */
  let activeTween = null;

  // Snap to initial idle view immediately.
  const initial = getViewPose('idle', camera);
  basePos.copy(initial.position);
  baseTarget.copy(initial.target);
  currentTarget.copy(initial.target);
  camera.position.copy(initial.position);
  camera.lookAt(currentTarget);

  function applyPose() {
    offset.copy(basePos).sub(baseTarget);
    spherical.setFromVector3(offset);
    spherical.theta += currentAzimuth;
    spherical.phi = THREE.MathUtils.clamp(spherical.phi + currentPolar, 0.04, Math.PI * 0.48);

    desiredPos.setFromSpherical(spherical).add(baseTarget);

    // Subtle calm breathing only in idle, never when dragging or reduced-motion.
    if (activeView === 'idle' && !isDragging && !activeTween && !prefersReducedMotion()) {
      const bx = Math.sin(breathTime * 0.34) * 0.045;
      const by = Math.sin(breathTime * 0.23 + 0.8) * 0.028;
      const bz = Math.cos(breathTime * 0.19) * 0.022;
      desiredPos.x += bx;
      desiredPos.y += by;
      desiredPos.z += bz;
      currentTarget.copy(baseTarget);
      currentTarget.x += bx * 0.25;
      currentTarget.y += by * 0.2;
    } else {
      currentTarget.copy(baseTarget);
    }

    camera.position.copy(desiredPos);
    camera.lookAt(currentTarget);
  }

  /**
   * Transition smoothly to a named view.
   * @param {string} view
   * @param {{ duration?: number, instant?: boolean, pageW?: number, pageH?: number, fill?: number, ease?: string }} [opts]
   * @returns {Promise<void>}
   */
  function goTo(view, opts = {}) {
    activeView = view;
    if (activeTween) {
      activeTween.kill();
      activeTween = null;
    }

    // Smoothly reset orbit offset when moving to a new canonical view.
    targetAzimuth = 0;
    targetPolar = 0;

    const pose = getViewPose(view, camera, opts);
    const instant = Boolean(opts.instant) || prefersReducedMotion();
    const duration = instant ? 0 : (opts.duration ?? 1.4);

    if (duration <= 0) {
      basePos.copy(pose.position);
      baseTarget.copy(pose.target);
      currentAzimuth = 0;
      currentPolar = 0;
      applyPose();
      return Promise.resolve();
    }

    const startAz = currentAzimuth;
    const startPol = currentPolar;
    const state = {
      px: camera.position.x,
      py: camera.position.y,
      pz: camera.position.z,
      tx: currentTarget.x,
      ty: currentTarget.y,
      tz: currentTarget.z,
      az: startAz,
      pol: startPol,
    };

    return new Promise((resolve) => {
      activeTween = gsap.to(state, {
        px: pose.position.x,
        py: pose.position.y,
        pz: pose.position.z,
        tx: pose.target.x,
        ty: pose.target.y,
        tz: pose.target.z,
        az: 0,
        pol: 0,
        duration,
        ease: opts.ease ?? 'power2.inOut',
        onUpdate() {
          basePos.set(state.px, state.py, state.pz);
          baseTarget.set(state.tx, state.ty, state.tz);
          currentTarget.copy(baseTarget);
          currentAzimuth = 0;
          currentPolar = 0;
          camera.position.copy(basePos);
          camera.lookAt(currentTarget);
        },
        onComplete() {
          basePos.copy(pose.position);
          baseTarget.copy(pose.target);
          currentAzimuth = 0;
          currentPolar = 0;
          activeTween = null;
          applyPose();
          resolve();
        },
        onInterrupt() {
          activeTween = null;
          resolve();
        },
      });
    });
  }

  /** @param {boolean} enabled */
  function setOrbit(enabled) {
    orbitEnabled = Boolean(enabled);
    if (!orbitEnabled) {
      isDragging = false;
      targetAzimuth = 0;
      targetPolar = 0;
    }
  }

  /** @param {number} dt */
  function breathe(dt) {
    if (!dt) return;
    breathTime += dt;

    // Damped orbit smoothing.
    const damp = 1 - Math.exp(-dt * 8.0);
    currentAzimuth += (targetAzimuth - currentAzimuth) * damp;
    currentPolar += (targetPolar - currentPolar) * damp;

    if (!activeTween) applyPose();
  }

  function resize() {
    if (activeTween) return;
    const pose = getViewPose(activeView, camera);
    basePos.copy(pose.position);
    baseTarget.copy(pose.target);
    applyPose();
  }

  // Pointer drag handlers for narrow orbit (only active when setOrbit(true)).
  /** @param {PointerEvent} e */
  function onPointerDown(e) {
    if (!orbitEnabled || e.button !== 0) return;
    isDragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    domElement?.setPointerCapture?.(e.pointerId);
  }

  /** @param {PointerEvent} e */
  function onPointerMove(e) {
    if (!orbitEnabled || !isDragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;

    const sensitivity = 0.0032;
    targetAzimuth = THREE.MathUtils.clamp(
      targetAzimuth - dx * sensitivity,
      -MAX_AZIMUTH_DELTA,
      MAX_AZIMUTH_DELTA,
    );
    targetPolar = THREE.MathUtils.clamp(
      targetPolar - dy * sensitivity * 0.65,
      -MAX_POLAR_DELTA,
      MAX_POLAR_DELTA,
    );
  }

  /** @param {PointerEvent} e */
  function onPointerUp(e) {
    if (!isDragging) return;
    isDragging = false;
    domElement?.releasePointerCapture?.(e.pointerId);
  }

  if (domElement) {
    domElement.addEventListener('pointerdown', onPointerDown);
    domElement.addEventListener('pointermove', onPointerMove);
    domElement.addEventListener('pointerup', onPointerUp);
    domElement.addEventListener('pointercancel', onPointerUp);
  }

  function getIdleSheetTransform() {
    return {
      position: new THREE.Vector3(
        IDLE_SHEET_TRANSFORM.position.x,
        IDLE_SHEET_TRANSFORM.position.y,
        IDLE_SHEET_TRANSFORM.position.z,
      ),
      rotation: new THREE.Euler(
        IDLE_SHEET_TRANSFORM.rotation.x,
        IDLE_SHEET_TRANSFORM.rotation.y,
        IDLE_SHEET_TRANSFORM.rotation.z,
      ),
      size: { ...IDLE_SHEET_TRANSFORM.size },
    };
  }

  /**
   * @param {number} [pageW]
   * @param {number} [pageH]
   * @param {number} [fill]
   */
  function getOverheadPageTransform(pageW, pageH, fill) {
    return computeOverheadTransform(camera, pageW, pageH, fill);
  }

  function dispose() {
    if (activeTween) {
      activeTween.kill();
      activeTween = null;
    }
    if (domElement) {
      domElement.removeEventListener('pointerdown', onPointerDown);
      domElement.removeEventListener('pointermove', onPointerMove);
      domElement.removeEventListener('pointerup', onPointerUp);
      domElement.removeEventListener('pointercancel', onPointerUp);
    }
  }

  return {
    camera,
    goTo,
    setOrbit,
    breathe,
    resize,
    dispose,
    getIdleSheetTransform,
    getOverheadPageTransform,
  };
}
