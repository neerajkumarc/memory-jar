import * as THREE from 'three';

/**
 * Layered contact shadow texture mimicking:
 *   1) Broad soft table penumbra shifted slightly right (+X, away from the left window light at [-5.2, 5.4, 2.8])
 *   2) Tight dark ambient occlusion ring directly beneath the thick glass heel (r ≈ 0.61–0.66)
 *
 * With a 2.30 × 2.30 plane (half-extent = 1.15), world radii map linearly:
 *   r = 0.48 -> 0.417
 *   r = 0.61 -> 0.530
 *   r = 0.66 -> 0.574
 *
 * @returns {THREE.CanvasTexture}
 */
function createContactShadowTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;
  const r = size * 0.5;

  ctx.clearRect(0, 0, size, size);

  // Layer 1: Broad soft penumbra shifted slightly toward the shadow side (+X, away from left window)
  ctx.save();
  ctx.translate(cx + size * 0.055, cy - size * 0.015);
  ctx.scale(1.16, 0.94);
  const penumbra = ctx.createRadialGradient(0, 0, r * 0.12, 0, 0, r * 0.84);
  penumbra.addColorStop(0.0, 'rgba(26, 18, 12, 0.24)');
  penumbra.addColorStop(0.45, 'rgba(28, 19, 12, 0.20)');
  penumbra.addColorStop(0.75, 'rgba(30, 21, 14, 0.08)');
  penumbra.addColorStop(1.0, 'rgba(30, 21, 14, 0.0)');
  ctx.fillStyle = penumbra;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.84, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Layer 2: Tight dark occlusion directly under the thick glass heel (r ≈ 0.61–0.66)
  // Softly brighter center under the concave punt so light appears to filter through the base
  const heelGrad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
  heelGrad.addColorStop(0.0, 'rgba(34, 24, 15, 0.26)');
  heelGrad.addColorStop(0.32, 'rgba(28, 19, 12, 0.34)');
  heelGrad.addColorStop(0.46, 'rgba(20, 14, 9, 0.52)');
  heelGrad.addColorStop(0.53, 'rgba(14, 9, 6, 0.66)');  // r ≈ 0.61 inner heel AO peak
  heelGrad.addColorStop(0.575, 'rgba(18, 12, 8, 0.58)'); // r ≈ 0.66 outer heel edge
  heelGrad.addColorStop(0.64, 'rgba(26, 18, 12, 0.26)');
  heelGrad.addColorStop(0.78, 'rgba(32, 22, 14, 0.07)');
  heelGrad.addColorStop(1.0, 'rgba(32, 22, 14, 0.0)');
  ctx.fillStyle = heelGrad;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Warm focused golden afternoon caustic crescent/arc + subtle bright focal lobe
 * projected to the right of the jar (+X, +Z), matching the warm left-window
 * directional key light ([-5.2, 5.4, 2.8]). Kept deliberately understated so it
 * reads as light refracted through clear waterless soda-lime glass rather than
 * a glowing halo.
 *
 * @returns {THREE.CanvasTexture}
 */
function createCausticTexture() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;

  ctx.clearRect(0, 0, size, size);

  // Faint broad warm refracted wash with whisper of soda-lime green at outer fringe
  const pool = ctx.createRadialGradient(cx * 1.12, cy * 1.05, size * 0.03, cx * 1.08, cy * 1.04, size * 0.44);
  pool.addColorStop(0.0, 'rgba(255, 240, 206, 0.34)');
  pool.addColorStop(0.36, 'rgba(255, 232, 186, 0.18)');
  pool.addColorStop(0.72, 'rgba(218, 240, 230, 0.07)');
  pool.addColorStop(1.0, 'rgba(255, 236, 198, 0.0)');
  ctx.fillStyle = pool;
  ctx.fillRect(0, 0, size, size);

  // Subtle bright focal lobe where curved wall & base refract together
  ctx.save();
  ctx.translate(cx * 1.24, cy * 1.06);
  ctx.rotate(0.24);
  ctx.scale(1.18, 0.62);
  const lobeGrad = ctx.createRadialGradient(0, 0, size * 0.008, 0, 0, size * 0.18);
  lobeGrad.addColorStop(0.0, 'rgba(255, 248, 224, 0.48)');
  lobeGrad.addColorStop(0.4, 'rgba(255, 236, 192, 0.20)');
  lobeGrad.addColorStop(1.0, 'rgba(255, 236, 192, 0.0)');
  ctx.fillStyle = lobeGrad;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.18, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Golden afternoon crescent arc near outer glass shadow fringe
  ctx.save();
  ctx.lineCap = 'round';
  ctx.filter = 'blur(7px)';

  ctx.strokeStyle = 'rgba(255, 244, 212, 0.32)';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.arc(cx * 0.94, cy * 0.99, size * 0.27, -0.62, 0.82);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(255, 250, 232, 0.22)';
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.arc(cx * 1.04, cy * 1.02, size * 0.35, -0.44, 0.56);
  ctx.stroke();

  // Whisper of soda-lime glass dispersion along the outer crescent lip
  ctx.strokeStyle = 'rgba(216, 240, 230, 0.14)';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(cx * 1.07, cy * 1.03, size * 0.38, -0.34, 0.48);
  ctx.stroke();
  ctx.restore();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Creates the layered contact shadow decal and subtle warm caustic arc resting
 * just above the table surface (y = 0.002 and y = 0.003).
 */
export function createJarDecals() {
  const group = new THREE.Group();
  group.name = 'jar-decals';

  const shadowTex = createContactShadowTexture();
  const shadowGeo = new THREE.PlaneGeometry(2.3, 2.3);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.94,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.name = 'jar-contact-shadow';
  shadowMesh.position.y = 0.002;
  shadowMesh.renderOrder = 1;
  group.add(shadowMesh);

  const causticTex = createCausticTexture();
  const causticGeo = new THREE.PlaneGeometry(2.4, 2.4);
  causticGeo.rotateX(-Math.PI / 2);
  const causticMat = new THREE.MeshBasicMaterial({
    map: causticTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.46,
    blending: THREE.AdditiveBlending,
  });
  const causticMesh = new THREE.Mesh(causticGeo, causticMat);
  causticMesh.name = 'jar-caustic-patch';
  // Projected to the right of the jar (+X, +Z), matching warm left-window key light
  causticMesh.position.set(0.36, 0.003, 0.14);
  causticMesh.rotation.y = -0.22;
  causticMesh.renderOrder = 2;
  group.add(causticMesh);

  return {
    group,
    shadowMesh,
    causticMesh,
    shadowMaterial: shadowMat,
    causticMaterial: causticMat,
    dispose() {
      shadowGeo.dispose();
      shadowMat.dispose();
      shadowTex.dispose();
      causticGeo.dispose();
      causticMat.dispose();
      causticTex.dispose();
      group.removeFromParent();
    },
  };
}
