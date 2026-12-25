import * as THREE from 'three';

/** @typedef {'low'|'med'|'high'} QualityLevel */

/**
 * Create the WebGLRenderer tuned for photorealistic clear glass, brushed silver,
 * light satin oak, warm pastel paper, and golden-hour lighting.
 *
 * @param {HTMLCanvasElement} canvas
 */
export function createRenderer(canvas) {
  const isMobile = typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false, // EffectComposer renders to an offscreen target + SMAAPass
    alpha: false,
    powerPreference: 'default', // lets macOS/laptops stay on low-power integrated GPU instead of spinning up dGPU
  });

  const maxAnisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy?.() ?? 4);
  // Cap DPR at 1.5 desktop / 1.25 mobile (cuts Retina pixel fill by ~45-65% with negligible softness)
  const capDpr = isMobile ? 1.25 : 1.5;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, capDpr));
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // Default to NeutralToneMapping to keep pastel & oak hues true
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 0.88;

  // Bake shadows statically — only re-render when the lid opens/closes or a note drops!
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  // 0.72 transmission scale slashes double-pass fragment work by ~48% while keeping notes crisp!
  renderer.transmissionResolutionScale = isMobile ? 0.55 : 0.72;

  let activeLevel = isMobile ? 'med' : 'high';
  let dynamicScale = 1.0;

  function applyPixelRatio() {
    const dpr = window.devicePixelRatio || 1;
    const cap = activeLevel === 'low' ? 1.0 : (activeLevel === 'med' ? 1.5 : 2.0);
    renderer.setPixelRatio(Math.max(0.65, Math.min(dpr, cap) * dynamicScale));
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  /** @param {QualityLevel} level */
  function setQuality(level) {
    activeLevel = level;
    dynamicScale = 1.0;
    if (level === 'low') {
      renderer.transmissionResolutionScale = 0.5;
    } else if (level === 'med') {
      renderer.transmissionResolutionScale = 0.58;
    } else {
      renderer.transmissionResolutionScale = isMobile ? 0.55 : 0.72;
    }
    applyPixelRatio();
    renderer.shadowMap.needsUpdate = true;
  }

  /** @param {number} scale */
  function setDynamicScale(scale) {
    const clamped = Math.max(0.65, Math.min(1.0, scale));
    if (Math.abs(clamped - dynamicScale) < 0.02) return false;
    dynamicScale = clamped;
    applyPixelRatio();
    return true;
  }

  function requestShadowUpdate() {
    renderer.shadowMap.needsUpdate = true;
  }

  /** @param {'Neutral'|'ACESFilmic'|'AgX'} name */
  function setToneMapping(name) {
    const key = String(name || '').toLowerCase();
    if (key.includes('aces')) renderer.toneMapping = THREE.ACESFilmicToneMapping;
    else if (key.includes('agx')) renderer.toneMapping = THREE.AgXToneMapping;
    else renderer.toneMapping = THREE.NeutralToneMapping;
    return getToneMapping();
  }

  function getToneMapping() {
    if (renderer.toneMapping === THREE.ACESFilmicToneMapping) return 'ACESFilmic';
    if (renderer.toneMapping === THREE.AgXToneMapping) return 'AgX';
    return 'Neutral';
  }

  function resize(w = window.innerWidth, h = window.innerHeight) {
    renderer.setSize(w, h, false);
  }

  function render(scene, camera) {
    renderer.render(scene, camera);
  }

  function dispose() {
    renderer.dispose();
  }

  // Pre-compile all render programs for the given scene/camera (resolves once every
  // program has been compiled and shaders/textures uploaded). Call before revealing
  // the scene to avoid a first-frame "Take one out" stutter.
  async function compileAsync(sc, cam) {
    return renderer.compileAsync(sc, cam);
  }

  return {
    renderer,
    maxAnisotropy,
    compileAsync,
    setQuality,
    setDynamicScale,
    getDynamicScale: () => dynamicScale,
    setToneMapping,
    getToneMapping,
    requestShadowUpdate,
    resize,
    render,
    dispose,
  };
}
