import * as THREE from 'three';
import { KTX2Loader } from 'three/addons/loaders/KTX2Loader.js';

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

  // Optional KTX2Loader ready for compressed Basis textures under /basis/
  const ktx2Loader = new KTX2Loader();
  ktx2Loader.setTranscoderPath('/basis/');
  ktx2Loader.detectSupport(renderer);

  /** @param {QualityLevel} level */
  function setQuality(level) {
    const dpr = window.devicePixelRatio || 1;
    if (level === 'low') {
      renderer.setPixelRatio(Math.min(dpr, 1.0));
      renderer.transmissionResolutionScale = 0.5;
    } else if (level === 'med') {
      renderer.setPixelRatio(Math.min(dpr, 1.25));
      renderer.transmissionResolutionScale = 0.58;
    } else {
      renderer.setPixelRatio(Math.min(dpr, capDpr));
      renderer.transmissionResolutionScale = isMobile ? 0.55 : 0.72;
    }
    renderer.setSize(window.innerWidth, window.innerHeight, false);
    renderer.shadowMap.needsUpdate = true;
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
    ktx2Loader.dispose();
    renderer.dispose();
  }

  return {
    renderer,
    maxAnisotropy,
    ktx2Loader,
    setQuality,
    setToneMapping,
    getToneMapping,
    requestShadowUpdate,
    resize,
    render,
    dispose,
  };
}
