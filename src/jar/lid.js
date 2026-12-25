import gsap from 'gsap';
import * as THREE from 'three';

/** STUB Phase 0 — Agent B replaces this file. */
export function createLid() {
  const group = new THREE.Group();
  const mesh = new THREE.Mesh(
    new THREE.CylinderGeometry(0.36, 0.36, 0.12, 64),
    new THREE.MeshStandardMaterial({ color: 0x9a7b4f, metalness: 0.85, roughness: 0.32 }),
  );
  mesh.position.y = 1.96;
  mesh.castShadow = true;
  group.add(mesh);
  return {
    group,
    open() { return gsap.to(group.position, { y: 0.6, duration: 0.6 }); },
    close() { return gsap.to(group.position, { y: 0, duration: 0.6 }); },
    dispose() { group.removeFromParent(); },
  };
}
