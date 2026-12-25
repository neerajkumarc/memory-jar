import * as THREE from 'three';

/**
 * STUB Phase 0 — Agent A replaces this file.
 * @param {HTMLCanvasElement} canvas
 */
export function createRenderer(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: false });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  return {
    renderer,
    render() { renderer.render(renderer._scene, renderer._camera); },
    resize() { renderer.setSize(window.innerWidth, window.innerHeight); },
    dispose() { renderer.dispose(); },
  };
}
