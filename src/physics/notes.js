import * as THREE from 'three';

/** STUB Phase 0 — Agent D replaces this file. */
export function createNotes() {
  return {
    async restore() {},
    async drop() { return { p: [0, 0.3, 0], q: [0, 0, 0, 1] }; },
    lift() { return new THREE.Object3D(); },
    settle() {},
    hide() {},
    update() {},
    setVisible() {},
    dispose() {},
  };
}
