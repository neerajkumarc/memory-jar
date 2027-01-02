import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { prefersReducedMotion } from './core/motion.js';

// PMREM cubemap resolution is identical between 1K & 2K HDRI, so 1K loads 4x faster & saves RAM!
const HDR_URL = '/assets/hdri/lebombo_1k.hdr';

/**
 * Create a pierced petal/leaf lattice projection texture for the lantern's SpotLight.map.
 * Casts warm scalloped golden petals onto the sunlit cream plaster wall behind the lantern.
 */
function createLanternLatticeMap() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, size, size);

  // Soft radial candle-amber envelope with delicate carved stoneware petal falloff
  ctx.save();
  ctx.translate(cx, cy);
  const drawPetalRing = (count, r, len, wid, rotOffset, alpha) => {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2 + rotOffset;
      ctx.save();
      ctx.rotate(a);
      ctx.translate(0, -r);
      const grad = ctx.createRadialGradient(0, 0, len * 0.08, 0, 0, len);
      grad.addColorStop(0, `rgba(255, 232, 190, ${alpha})`);
      grad.addColorStop(0.45, `rgba(255, 214, 152, ${alpha * 0.56})`);
      grad.addColorStop(1, 'rgba(255, 200, 128, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.ellipse(0, 0, wid, len, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  };

  drawPetalRing(6, size * 0.068, size * 0.072, size * 0.032, 0, 0.72);
  drawPetalRing(10, size * 0.175, size * 0.082, size * 0.034, 0.25, 0.58);
  drawPetalRing(12, size * 0.295, size * 0.078, size * 0.030, 0.1, 0.34);
  drawPetalRing(14, size * 0.40, size * 0.062, size * 0.024, 0.35, 0.14);

  ctx.restore();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Lightweight radial-gradient sprite texture for fake lantern glow when bloom is disabled (low tier) */
function createLanternGlowTexture() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size * 0.5;
  const g = ctx.createRadialGradient(cx, cx, 0, cx, cx, cx);
  g.addColorStop(0.0, 'rgba(255, 236, 198, 0.72)');
  g.addColorStop(0.28, 'rgba(255, 200, 128, 0.32)');
  g.addColorStop(0.62, 'rgba(255, 178, 96, 0.09)');
  g.addColorStop(1.0, 'rgba(255, 168, 86, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Simple deterministic 1D smooth value noise for gentle candle/lantern flicker.
 * @param {number} t
 */
function smoothFlicker(t) {
  return (
    Math.sin(t * 2.1) * 0.35 +
    Math.sin(t * 5.3 + 1.4) * 0.25 +
    Math.sin(t * 9.7 + 2.8) * 0.15 +
    Math.sin(t * 17.1 + 0.7) * 0.08
  );
}

/**
 * Build warm golden-hour window lighting:
 * - Warm indoor HDRI via HDRLoader + PMREMGenerator (essential for glass & brushed silver!)
 * - Key DirectionalLight (#FFB56B) low from the back-left through the window (2048 shadow map)
 * - Soft HemisphereLight sky/oak fill
 * - Window RectAreaLight glow (no shadows)
 * - Rim highlight light for the jar edges & silver screw lid
 * - Lantern warm PointLight + lattice SpotLight.map projected onto the plaster wall
 *
 * @param {THREE.Scene} scene
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.LoadingManager} [loadingManager]
 * @param {{ initialQuality?: 'low'|'med'|'high' } | 'low'|'med'|'high'} [opts]
 */
export async function createLighting(scene, renderer, loadingManager, opts = {}) {
  let activeQuality = typeof opts === 'string' ? opts : (opts?.initialQuality || 'high');
  const shadowSizeFor = (level) => (level === 'low' ? 512 : 1024);

  /** @type {THREE.WebGLRenderTarget | null} */
  let envRT = null;
  let environment = null;

  try {
    const loader = new HDRLoader(loadingManager);
    const hdrTex = await loader.loadAsync(HDR_URL);
    hdrTex.mapping = THREE.EquirectangularReflectionMapping;

    const pmrem = new THREE.PMREMGenerator(renderer);
    pmrem.compileEquirectangularShader();
    envRT = pmrem.fromEquirectangular(hdrTex);
    environment = envRT.texture;

    scene.environment = environment;
    scene.environmentIntensity = 0.54;
    scene.environmentRotation = new THREE.Euler(0, Math.PI * 0.62, 0);

    hdrTex.dispose();
    pmrem.dispose();
  } catch (err) {
    console.warn('[lighting] HDRI load failed, using warm fallback', err);
    scene.background = new THREE.Color(0xe4dcd1);
  }

  scene.background = new THREE.Color(0xdcd1c4);

  // 1) Key light: low golden-hour sun streaming from back-left through the window (allocated once for active tier)
  const keyLight = new THREE.DirectionalLight(0xffbe7a, 2.80);
  keyLight.name = 'goldenHourKey';
  keyLight.position.set(-4.8, 2.85, -2.6);
  keyLight.target.position.set(0.35, 0.35, 0.25);
  keyLight.castShadow = true;
  const initShadowSize = shadowSizeFor(activeQuality);
  keyLight.shadow.mapSize.set(initShadowSize, initShadowSize);
  keyLight.shadow.camera.near = 1.0;
  keyLight.shadow.camera.far = 14.0;
  keyLight.shadow.camera.left = -3.8;
  keyLight.shadow.camera.right = 4.2;
  keyLight.shadow.camera.top = 3.4;
  keyLight.shadow.camera.bottom = -2.2;
  keyLight.shadow.bias = -0.00035;
  keyLight.shadow.normalBias = 0.022;
  keyLight.shadow.radius = 2.4;
  scene.add(keyLight);
  scene.add(keyLight.target);

  // 2) Fill: crisp cool sky / deeper honey-oak bounce for grounded warm-vs-cool contrast
  const hemiLight = new THREE.HemisphereLight(0xc9dcf0, 0x8c6d4e, 0.36);
  hemiLight.name = 'skyOakFill';
  scene.add(hemiLight);

  // 3) Lightweight Directional window glow (replaces expensive per-pixel LTC RectAreaLight)
  const windowLight = new THREE.DirectionalLight(0xffe9cf, 0.46);
  windowLight.name = 'windowGlowFill';
  windowLight.position.set(-1.6, 2.35, -3.2);
  windowLight.target.position.set(0.15, 0.75, 1.0);
  windowLight.castShadow = false;
  scene.add(windowLight);
  scene.add(windowLight.target);

  // 4) Soft front-right fill bounce so notes inside the jar stay luminous & dimensional
  const frontFill = new THREE.DirectionalLight(0xfff4e6, 0.26);
  frontFill.name = 'frontBounceFill';
  frontFill.position.set(2.8, 2.1, 4.6);
  frontFill.target.position.set(0, 0.75, 0);
  frontFill.castShadow = false;
  scene.add(frontFill);
  scene.add(frontFill.target);

  // 5) Restrained rim highlight tracing the jar shoulders without blowing out the brushed silver lid
  const rimLight = new THREE.DirectionalLight(0xffe8c8, 0.38);
  rimLight.name = 'jarRimLight';
  rimLight.position.set(-2.4, 3.4, -3.6);
  rimLight.target.position.set(0, 1.25, 0);
  rimLight.castShadow = false;
  scene.add(rimLight);
  scene.add(rimLight.target);

  // 6) Lantern warm interior PointLight + subtle lattice SpotLight.map projected onto right plaster wall
  const lanternBasePos = new THREE.Vector3(2.38, 1.10, -0.78);
  const lanternPoint = new THREE.PointLight(0xffc072, 1.52, 4.2, 1.9);
  lanternPoint.name = 'lanternPointLight';
  lanternPoint.position.copy(lanternBasePos);
  lanternPoint.castShadow = false;
  scene.add(lanternPoint);

  const latticeMap = createLanternLatticeMap();
  const lanternSpot = new THREE.SpotLight(0xffcf8e, 2.75, 4.4, Math.PI * 0.38, 0.72, 1.7);
  lanternSpot.name = 'lanternLatticeSpot';
  lanternSpot.position.set(lanternBasePos.x + 0.02, lanternBasePos.y + 0.05, lanternBasePos.z + 0.02);
  lanternSpot.target.position.set(lanternBasePos.x + 0.35, lanternBasePos.y + 0.62, -2.55);
  lanternSpot.map = latticeMap;
  lanternSpot.castShadow = false; // lattice texture already projects crisp warm scallops at zero shadow cost!
  scene.add(lanternSpot);
  scene.add(lanternSpot.target);

  // Second softer side projection casting gentle warm candle wash onto the cream wall column
  const lanternSpotSide = new THREE.SpotLight(0xffc886, 1.32, 3.8, Math.PI * 0.34, 0.76, 1.7);
  lanternSpotSide.name = 'lanternLatticeSideSpot';
  lanternSpotSide.position.set(lanternBasePos.x - 0.04, lanternBasePos.y + 0.08, lanternBasePos.z);
  lanternSpotSide.target.position.set(lanternBasePos.x - 1.05, lanternBasePos.y + 0.45, -2.35);
  lanternSpotSide.map = latticeMap;
  lanternSpotSide.castShadow = false;
  scene.add(lanternSpotSide);
  scene.add(lanternSpotSide.target);

  let lanternPointBaseIntensity = lanternPoint.intensity;
  let lanternSpotBaseIntensity = lanternSpot.intensity;
  let lanternSideBaseIntensity = lanternSpotSide.intensity;
  const LATTICE_SIDE_RATIO = 1.32 / 2.75;

  // Fake additive halo sprite for low tier (replaces UnrealBloomPass at near-zero GPU cost)
  const glowTex = createLanternGlowTexture();
  const glowMat = new THREE.SpriteMaterial({
    map: glowTex,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    transparent: true,
    opacity: 0.58,
  });
  const lanternGlowSprite = new THREE.Sprite(glowMat);
  lanternGlowSprite.name = 'lanternGlowSprite';
  lanternGlowSprite.position.copy(lanternBasePos);
  lanternGlowSprite.scale.set(0.95, 0.95, 1);
  lanternGlowSprite.visible = activeQuality === 'low';
  scene.add(lanternGlowSprite);

  let flickerTime = 0;
  let lanternTargetOn = 1;
  let lanternLevel = 1;

  /**
   * Update gentle candle/lantern flicker & smooth on/off fade.
   * @param {number} dt
   * @param {boolean} [reducedMotion]
   * @returns {number} Normalized glow multiplier (0 when off, ~1.0 when on)
   */
  function update(dt, reducedMotion = false) {
    const step = dt ? Math.min(dt, 0.08) : 0.016;
    const damp = reducedMotion ? 1 : (1 - Math.exp(-step * 9.5));
    lanternLevel += (lanternTargetOn - lanternLevel) * damp;
    if (Math.abs(lanternTargetOn - lanternLevel) < 0.002) lanternLevel = lanternTargetOn;

    if (!reducedMotion && dt) flickerTime += dt;
    const f = lanternLevel <= 0.002
      ? 0
      : lanternLevel * (reducedMotion ? 1.0 : (1.0 + smoothFlicker(flickerTime) * 0.095));

    lanternPoint.intensity = lanternPointBaseIntensity * f;
    lanternSpot.intensity = lanternSpotBaseIntensity * f;
    lanternSpotSide.intensity = activeQuality === 'low'
      ? 0
      : lanternSideBaseIntensity * (f === 0 ? 0 : Math.max(0, f * (0.97 + (f - lanternLevel) * 0.25)));
    glowMat.opacity = Math.max(0, Math.min(1, 0.58 * f));
    return f;
  }

  function setLanternOn(on) {
    lanternTargetOn = on ? 1 : 0;
    if (prefersReducedMotion()) {
      lanternLevel = lanternTargetOn;
    }
  }
  function isLanternOn() {
    return lanternTargetOn > 0.5;
  }
  function isLanternTransitioning() {
    return Math.abs(lanternTargetOn - lanternLevel) > 0.008;
  }

  /** @param {THREE.Vector3} pos */
  function setLanternPosition(pos) {
    lanternBasePos.copy(pos);
    lanternPoint.position.copy(pos);
    lanternSpot.position.set(pos.x + 0.02, pos.y + 0.05, pos.z + 0.02);
    lanternSpot.target.position.set(pos.x + 0.18, pos.y + 0.55, pos.z - 1.55);
    lanternSpotSide.position.set(pos.x - 0.04, pos.y + 0.08, pos.z);
    lanternSpotSide.target.position.set(pos.x - 0.95, pos.y + 0.55, pos.z - 1.55);
    lanternGlowSprite.position.copy(pos);
  }

  /**
   * Apply a window lighting preset from src/core/roomPresets.js.
   * @param {any} preset
   */
  function applyWindowPreset(preset) {
    if (!preset) return;
    if (preset.bgHex !== undefined) {
      if (scene.background instanceof THREE.Color) {
        scene.background.setHex(preset.bgHex);
      } else {
        scene.background = new THREE.Color(preset.bgHex);
      }
    }
    if (typeof preset.envIntensity === 'number') {
      scene.environmentIntensity = preset.envIntensity;
    }
    if (preset.keyColor !== undefined) keyLight.color.setHex(preset.keyColor);
    if (typeof preset.keyIntensity === 'number') keyLight.intensity = preset.keyIntensity;
    if (preset.hemiSky !== undefined) hemiLight.color.setHex(preset.hemiSky);
    if (preset.hemiGround !== undefined) hemiLight.groundColor.setHex(preset.hemiGround);
    if (typeof preset.hemiIntensity === 'number') hemiLight.intensity = preset.hemiIntensity;
    if (preset.windowLightColor !== undefined) windowLight.color.setHex(preset.windowLightColor);
    if (typeof preset.windowLightIntensity === 'number') windowLight.intensity = preset.windowLightIntensity;
    if (preset.frontFillColor !== undefined) frontFill.color.setHex(preset.frontFillColor);
    if (typeof preset.frontFillIntensity === 'number') frontFill.intensity = preset.frontFillIntensity;
    if (preset.rimColor !== undefined) rimLight.color.setHex(preset.rimColor);
    if (typeof preset.rimIntensity === 'number') rimLight.intensity = preset.rimIntensity;
  }

  /**
   * Apply a lamp lighting config returned by src/env/lamps.js or environment.setLampStyle().
   * Removes lattice petal map when useLatticeMap === false so non-lattice lamps never project petals.
   * @param {{
   *   lightOffset?: THREE.Vector3 | { x: number, y: number, z: number },
   *   lightColor?: number,
   *   pointIntensity?: number,
   *   spotIntensity?: number,
   *   spotColor?: number,
   *   useLatticeMap?: boolean,
   *   glowScale?: number,
   *   booksPos?: THREE.Vector3 | { x: number, y: number, z: number },
   *   booksTopY?: number,
   *   worldLightPos?: THREE.Vector3 | { x: number, y: number, z: number },
   * }} cfg
   */
  function applyLampConfig(cfg) {
    if (!cfg) return;
    if (cfg.worldLightPos) {
      setLanternPosition(new THREE.Vector3(cfg.worldLightPos.x, cfg.worldLightPos.y, cfg.worldLightPos.z));
    } else if (cfg.booksPos && cfg.lightOffset) {
      const topY = typeof cfg.booksTopY === 'number' ? cfg.booksTopY : 0.40;
      setLanternPosition(new THREE.Vector3(
        cfg.booksPos.x + 0.05 + cfg.lightOffset.x,
        topY + cfg.lightOffset.y,
        cfg.booksPos.z - 0.02 + cfg.lightOffset.z,
      ));
    }

    if (cfg.lightColor !== undefined) {
      lanternPoint.color.setHex(cfg.lightColor);
      glowMat.color.setHex(cfg.lightColor);
    }
    if (typeof cfg.pointIntensity === 'number') {
      lanternPointBaseIntensity = cfg.pointIntensity;
    }

    // Keep latticeMap permanently bound so swapping to/from non-lattice lamps never recompiles shaders
    const useLattice = cfg.useLatticeMap === true;
    if (useLattice) {
      if (cfg.spotColor !== undefined) {
        lanternSpot.color.setHex(cfg.spotColor);
        lanternSpotSide.color.setHex(cfg.spotColor);
      }
      const spotInt = typeof cfg.spotIntensity === 'number' ? cfg.spotIntensity : 2.75;
      lanternSpotBaseIntensity = spotInt;
      lanternSideBaseIntensity = spotInt * LATTICE_SIDE_RATIO;
    } else {
      lanternSpotBaseIntensity = 0;
      lanternSideBaseIntensity = 0;
      lanternSpot.intensity = 0;
      lanternSpotSide.intensity = 0;
    }

    if (typeof cfg.glowScale === 'number') {
      lanternGlowSprite.scale.set(cfg.glowScale, cfg.glowScale, 1);
    }

    // Re-sync live intensities immediately using the current lantern on/off level
    const f = lanternLevel <= 0.002 ? 0 : lanternLevel;
    lanternPoint.intensity = lanternPointBaseIntensity * f;
    lanternSpot.intensity = lanternSpotBaseIntensity * f;
    lanternSpotSide.intensity = activeQuality === 'low' ? 0 : lanternSideBaseIntensity * f;
    glowMat.opacity = Math.max(0, Math.min(1, 0.58 * f));
  }

  /** @param {'low'|'med'|'high'} level */
  function setQuality(level) {
    activeQuality = level;
    const size = shadowSizeFor(level);
    if (keyLight.shadow.mapSize.x !== size) {
      keyLight.shadow.mapSize.set(size, size);
      keyLight.shadow.map?.dispose();
      keyLight.shadow.map = null;
    }
    lanternGlowSprite.visible = level === 'low';
    lanternSpotSide.intensity = level === 'low' ? 0 : lanternSideBaseIntensity * (lanternLevel <= 0.002 ? 0 : lanternLevel);
    lanternSpot.castShadow = false;
    renderer.shadowMap.needsUpdate = true;
  }

  function dispose() {
    keyLight.target.removeFromParent();
    keyLight.removeFromParent();
    hemiLight.removeFromParent();
    windowLight.target?.removeFromParent?.();
    windowLight.removeFromParent();
    frontFill.target.removeFromParent();
    frontFill.removeFromParent();
    rimLight.target.removeFromParent();
    rimLight.removeFromParent();
    lanternPoint.removeFromParent();
    lanternSpot.target.removeFromParent();
    lanternSpot.removeFromParent();
    lanternSpotSide.target.removeFromParent();
    lanternSpotSide.removeFromParent();
    lanternGlowSprite.removeFromParent();
    glowMat.dispose();
    glowTex.dispose();
    latticeMap.dispose();
    if (scene.environment === environment) scene.environment = null;
    envRT?.dispose();
    envRT = null;
    environment = null;
  }

  return {
    keyLight,
    hemiLight,
    windowLight,
    frontFill,
    rimLight,
    lanternPoint,
    lanternSpot,
    lanternSpotSide,
    environment,
    setLanternPosition,
    applyWindowPreset,
    applyLampConfig,
    setLanternOn,
    isLanternOn,
    isLanternTransitioning,
    setQuality,
    update,
    dispose,
  };
}
