import * as THREE from 'three';

/**
 * Detect coarse-pointer or low-core devices so glass transmission stays smooth.
 * @returns {boolean}
 */
function isLowPowerDevice() {
  const coarse = typeof window.matchMedia === 'function'
    && window.matchMedia('(pointer: coarse)').matches;
  const lowCores = typeof navigator.hardwareConcurrency === 'number'
    && navigator.hardwareConcurrency > 0
    && navigator.hardwareConcurrency <= 4;
  return coarse || lowCores;
}

/**
 * @typedef {'low'|'med'|'high'} QualityLevel
 */

/**
 * Create the WebGLRenderer configured for physically based glass, warm wood,
 * soft shadows, and crisp sRGB output.
 *
 * @param {HTMLCanvasElement} canvas
 */
export function createRenderer(canvas) {
  const lowPower = isLowPowerDevice();
  // Cap DPR to 1.0–1.5 for crisp visuals with low GPU fill-rate cost.
  const basePixelRatio = Math.min(window.devicePixelRatio || 1, lowPower ? 1.25 : 1.5);

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !lowPower,
    alpha: false,
    powerPreference: lowPower ? 'default' : 'high-performance',
  });

  renderer.setPixelRatio(basePixelRatio);
  renderer.setSize(window.innerWidth, window.innerHeight, false);

  renderer.outputColorSpace = THREE.SRGBColorSpace;
  // NeutralToneMapping keeps warm-white paper (#f4ecdc) warm instead of shifting grey.
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = 1.02;

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  // Lower transmission buffer resolution to cut extra glass-pass fragment cost sharply.
  renderer.transmissionResolutionScale = lowPower ? 0.5 : 0.65;

  /** @param {QualityLevel} level */
  function setQuality(level) {
    const dpr = window.devicePixelRatio || 1;
    if (level === 'low') {
      renderer.setPixelRatio(Math.min(dpr, 1.0));
      renderer.transmissionResolutionScale = 0.5;
    } else if (level === 'med') {
      renderer.setPixelRatio(Math.min(dpr, 1.25));
      renderer.transmissionResolutionScale = 0.5;
    } else {
      renderer.setPixelRatio(Math.min(dpr, 1.5));
      renderer.transmissionResolutionScale = lowPower ? 0.5 : 0.65;
    }
    renderer.setSize(window.innerWidth, window.innerHeight, false);
  }

  /**
   * @param {number} [width]
   * @param {number} [height]
   */
  function resize(width = window.innerWidth, height = window.innerHeight) {
    renderer.setSize(width, height, false);
  }

  /**
   * @param {THREE.Scene} [scene]
   * @param {THREE.Camera} [camera]
   */
  function render(scene, camera) {
    if (scene && camera) renderer.render(scene, camera);
  }

  function dispose() {
    renderer.dispose();
  }

  return {
    renderer,
    render,
    resize,
    setQuality,
    dispose,
  };
}
