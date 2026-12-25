import * as THREE from 'three';

/** STUB Phase 0 — Agent A replaces this file. */
export function createCameraRig(camera) {
  camera.position.set(0, 2.6, 5.0);
  camera.lookAt(0, 0.9, 0);
  return {
    camera,
    goTo() { return Promise.resolve(); },
    setOrbit() {},
    breathe() {},
    resize() {},
    dispose() {},
  };
}
