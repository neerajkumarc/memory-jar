import * as THREE from 'three';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';

const HDR_URL = '/assets/hdri/lebombo_1k.hdr';

/** @type {Record<string, THREE.ToneMapping>} */
const TONE_MAPPINGS = {
  neutral: THREE.NeutralToneMapping,
  agx: THREE.AgXToneMapping,
  acesfilmic: THREE.ACESFilmicToneMapping,
};

/**
 * Resolve a friendly tone mapping name to its Three.js constant.
 * Defaults to NeutralToneMapping (keeps cream paper warm white, not grey).
 * @param {string} name
 * @returns {{ label: string, value: THREE.ToneMapping }}
 */
function resolveToneMapping(name) {
  const key = String(name || 'neutral').toLowerCase().replace(/[^a-z]/g, '');
  if (key.includes('aces')) return { label: 'ACESFilmic', value: TONE_MAPPINGS.acesfilmic };
  if (key.includes('agx')) return { label: 'AgX', value: TONE_MAPPINGS.agx };
  return { label: 'Neutral', value: TONE_MAPPINGS.neutral };
}

/**
 * Build late-afternoon study lighting with realistic GI bounce approximation:
 * - HDRI PMREM environment + softly blurred background (lebombo_1k.hdr)
 * - One warm directional key light from the LEFT window with soft PCF shadows
 * - HemisphereLight sky/warm-wood bounce (zero flat ambient light)
 * - Gentle opposite-wall directional bounce fill
 *
 * @param {THREE.Scene} scene
 * @param {THREE.WebGLRenderer} renderer
 */
export async function createLights(scene, renderer) {
  let activeToneMapping = 'Neutral';
  let activeExposure = 1.02;

  if (renderer) {
    renderer.toneMapping = THREE.NeutralToneMapping;
    renderer.toneMappingExposure = activeExposure;
  }

  /** @type {THREE.WebGLRenderTarget | null} */
  let envRT = null;
  let environment = null;

  if (renderer) {
    try {
      const loader = new HDRLoader();
      const hdrTexture = await loader.loadAsync(HDR_URL);
      hdrTexture.mapping = THREE.EquirectangularReflectionMapping;

      const pmrem = new THREE.PMREMGenerator(renderer);
      pmrem.compileEquirectangularShader();
      envRT = pmrem.fromEquirectangular(hdrTexture);
      environment = envRT.texture;

      scene.environment = environment;
      scene.background = environment;
      scene.backgroundBlurriness = 0.42;
      scene.backgroundIntensity = 0.68;
      scene.environmentIntensity = 0.85;

      // Rotate slightly so the warm window light sits cleanly on the left side.
      const envYaw = Math.PI * 0.25;
      scene.backgroundRotation = new THREE.Euler(0, envYaw, 0);
      scene.environmentRotation = new THREE.Euler(0, envYaw, 0);

      hdrTexture.dispose();
      pmrem.dispose();
    } catch (err) {
      console.warn('[lights] HDRI failed to load, using warm fallback backdrop', err);
      scene.background = new THREE.Color(0x2b231b);
    }
  } else {
    scene.background = new THREE.Color(0x2b231b);
  }

  // Primary warm late-afternoon window key from the left.
  const key = new THREE.DirectionalLight(0xffe1b8, 2.55);
  key.name = 'keyLight';
  key.position.set(-5.2, 5.4, 2.8);
  key.target.position.set(0, 0.4, 0.7);
  key.castShadow = true;
  const coarseMobile = typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches;
  const initialShadowSize = coarseMobile ? 512 : 1024;
  key.shadow.mapSize.set(initialShadowSize, initialShadowSize);
  key.shadow.camera.near = 0.5;
  key.shadow.camera.far = 16;
  key.shadow.camera.left = -4.2;
  key.shadow.camera.right = 4.2;
  key.shadow.camera.top = 4.2;
  key.shadow.camera.bottom = -4.2;
  key.shadow.bias = -0.00035;
  key.shadow.normalBias = 0.018;
  key.shadow.radius = 2.8;
  scene.add(key);
  scene.add(key.target);

  // Soft sky / warm-wood tabletop GI bounce (no flat ambient light).
  const hemi = new THREE.HemisphereLight(0xdde6f2, 0x8c5e3a, 0.42);
  hemi.name = 'giBounceHemi';
  scene.add(hemi);

  // Gentle opposite-wall directional bounce fill.
  const fill = new THREE.DirectionalLight(0xf2dcc2, 0.28);
  fill.name = 'bounceFill';
  fill.position.set(4.5, 2.6, 3.2);
  fill.target.position.set(0, 0.5, 0.4);
  fill.castShadow = false;
  scene.add(fill);
  scene.add(fill.target);

  /** @param {'low'|'med'|'high'} level */
  function setQuality(level) {
    const size = level === 'low' ? 512 : 1024;
    if (key.shadow.mapSize.x !== size || key.shadow.mapSize.y !== size) {
      key.shadow.mapSize.set(size, size);
      key.shadow.map?.dispose();
      key.shadow.map = null;
    }
  }

  /** @param {string} name */
  function setToneMapping(name) {
    const resolved = resolveToneMapping(name);
    activeToneMapping = resolved.label;
    if (renderer) renderer.toneMapping = resolved.value;
    return activeToneMapping;
  }

  /** @param {number} val */
  function setExposure(val) {
    const clamped = Math.max(0.25, Math.min(2.5, Number(val) || 1.0));
    activeExposure = clamped;
    if (renderer) renderer.toneMappingExposure = clamped;
    return activeExposure;
  }

  function getToneMapping() {
    return activeToneMapping;
  }

  function getExposure() {
    return activeExposure;
  }

  function dispose() {
    key.target.removeFromParent();
    key.removeFromParent();
    hemi.removeFromParent();
    fill.target.removeFromParent();
    fill.removeFromParent();
    if (scene.environment === environment) scene.environment = null;
    if (scene.background === environment) scene.background = null;
    envRT?.dispose();
    envRT = null;
    environment = null;
  }

  return {
    key,
    hemi,
    fill,
    environment,
    setQuality,
    setToneMapping,
    setExposure,
    getToneMapping,
    getExposure,
    dispose,
  };
}

/**
 * Calibration demo for `?module=light`.
 * Shows a warm-white paper card alongside the jar and exposes tone mapping
 * controls (Neutral / AgX / ACESFilmic) via lil-gui.
 * @param {any} ctx
 */
export async function demo(ctx) {
  const { scene, lights, rig, root, renderer } = ctx;

  // Add a matte cream A5 test card so tone mapping differences are immediately clear.
  const cardGeo = new THREE.PlaneGeometry(1.48, 2.10);
  const cardMat = new THREE.MeshStandardMaterial({
    color: 0xf4ecdc,
    roughness: 0.92,
    metalness: 0.0,
    transparent: false,
  });
  const card = new THREE.Mesh(cardGeo, cardMat);
  card.name = 'lightTestPaperCard';
  card.rotation.x = -Math.PI / 2;
  card.position.set(0, 0.008, 1.85);
  card.receiveShadow = true;
  card.castShadow = false;
  scene.add(card);

  rig?.setOrbit?.(true);
  await rig?.goTo?.('idle', { instant: true });

  const badge = document.createElement('div');
  badge.className = 'debug-badge';
  badge.textContent = `?module=light · ${lights.getToneMapping()} · exp ${lights.getExposure().toFixed(2)}`;
  root?.appendChild(badge);

  const { default: GUI } = await import('lil-gui');
  const gui = new GUI({ title: 'Light & Tone Mapping' });
  const params = {
    toneMapping: lights.getToneMapping(),
    exposure: lights.getExposure(),
    keyIntensity: lights.key.intensity,
    hemiIntensity: lights.hemi?.intensity ?? 0.42,
    fillIntensity: lights.fill?.intensity ?? 0.28,
    envIntensity: scene.environmentIntensity ?? 0.85,
    bgBlurriness: scene.backgroundBlurriness ?? 0.42,
    bgIntensity: scene.backgroundIntensity ?? 0.68,
  };

  const updateBadge = () => {
    badge.textContent = `?module=light · ${params.toneMapping} · exp ${params.exposure.toFixed(2)}`;
  };

  gui.add(params, 'toneMapping', ['Neutral', 'AgX', 'ACESFilmic']).name('Tone mapping').onChange((v) => {
    lights.setToneMapping(v);
    updateBadge();
  });
  gui.add(params, 'exposure', 0.4, 2.0, 0.02).name('Exposure').onChange((v) => {
    lights.setExposure(v);
    updateBadge();
  });
  gui.add(params, 'keyIntensity', 0.2, 5.0, 0.05).name('Key intensity').onChange((v) => {
    lights.key.intensity = v;
  });
  if (lights.hemi) {
    gui.add(params, 'hemiIntensity', 0.0, 1.5, 0.02).name('GI hemi bounce').onChange((v) => {
      lights.hemi.intensity = v;
    });
  }
  if (lights.fill) {
    gui.add(params, 'fillIntensity', 0.0, 1.5, 0.02).name('Bounce fill').onChange((v) => {
      lights.fill.intensity = v;
    });
  }
  gui.add(params, 'envIntensity', 0.1, 2.0, 0.05).name('Env intensity').onChange((v) => {
    scene.environmentIntensity = v;
  });
  gui.add(params, 'bgBlurriness', 0.0, 1.0, 0.02).name('BG blur').onChange((v) => {
    scene.backgroundBlurriness = v;
  });
  gui.add(params, 'bgIntensity', 0.1, 1.5, 0.02).name('BG intensity').onChange((v) => {
    scene.backgroundIntensity = v;
  });

  if (renderer) {
    window.__memoryJarLight = { lights, params, gui, card };
  }

  return {
    dispose() {
      gui.destroy();
      badge.remove();
      card.removeFromParent();
      cardGeo.dispose();
      cardMat.dispose();
    },
  };
}
