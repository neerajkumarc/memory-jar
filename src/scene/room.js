import * as THREE from 'three';

/** STUB Phase 0 — Agent A replaces this file. */
export function createRoom(scene) {
  const group = new THREE.Group();
  const table = new THREE.Mesh(
    new THREE.BoxGeometry(12, 0.2, 8),
    new THREE.MeshStandardMaterial({ color: 0x7b5a3c, roughness: 0.7, transparent: false }),
  );
  table.position.y = -0.1;
  table.receiveShadow = true;
  group.add(table);
  scene.add(group);
  return { group, table, update() {}, dispose() { group.removeFromParent(); } };
}
