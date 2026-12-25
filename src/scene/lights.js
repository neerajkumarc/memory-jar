import * as THREE from 'three';

/** STUB Phase 0 — Agent A replaces this file. */
export async function createLights(scene) {
  const key = new THREE.DirectionalLight(0xffdcb0, 2.2);
  key.position.set(-4, 6, 3);
  key.castShadow = true;
  scene.add(key);
  return { key, environment: null, dispose() { key.removeFromParent(); } };
}
