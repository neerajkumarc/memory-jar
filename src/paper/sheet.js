import * as THREE from 'three';

/** STUB Phase 0 — Agent C replaces this file. */
export function createSheet(canvas) {
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const group = new THREE.Group();
  const front = new THREE.Mesh(
    new THREE.PlaneGeometry(1.48, 2.10, 90, 120),
    new THREE.MeshStandardMaterial({ map: texture, roughness: 0.92, side: THREE.FrontSide, transparent: false }),
  );
  front.castShadow = true;
  front.receiveShadow = true;
  group.add(front);
  return {
    mesh: group,
    width: 1.48,
    height: 2.10,
    setFold() {},
    dispose() { group.removeFromParent(); texture.dispose(); },
  };
}
