import * as THREE from 'three';
import { createLid } from './lid.js';

/** STUB Phase 0 — Agent B replaces this file. */
export function createJar() {
  const group = new THREE.Group();
  const glass = new THREE.Mesh(
    new THREE.CylinderGeometry(0.65, 0.65, 2.0, 64, 1, false),
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff, metalness: 0, roughness: 0.04, transmission: 1,
      ior: 1.5, thickness: 0.05, attenuationColor: new THREE.Color(0xdcefe8),
      attenuationDistance: 1.5, specularIntensity: 1, envMapIntensity: 1.2,
      transparent: false,
    }),
  );
  glass.position.y = 1.0;
  glass.castShadow = false;
  group.add(glass);

  const lid = createLid();
  group.add(lid.group);

  return {
    group,
    mouth: { position: new THREE.Vector3(0, 2.0, 0), radius: 0.31, y: 2.0 },
    openLid: () => lid.open(),
    closeLid: () => lid.close(),
    dispose() { group.removeFromParent(); },
  };
}
