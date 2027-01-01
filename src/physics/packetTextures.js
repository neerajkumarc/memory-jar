import * as THREE from 'three';

/** Deterministic Mulberry32 PRNG */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Simple value noise helper for organic fiber & paper mottling.
 */
function makeNoise(gridSize, rng) {
  const g = new Float32Array(gridSize * gridSize);
  for (let i = 0; i < g.length; i++) g[i] = rng();
  const sample = (u, v) => {
    const x = ((u % 1) + 1) % 1 * gridSize;
    const y = ((v % 1) + 1) % 1 * gridSize;
    const x0 = Math.floor(x) % gridSize;
    const y0 = Math.floor(y) % gridSize;
    const x1 = (x0 + 1) % gridSize;
    const y1 = (y0 + 1) % gridSize;
    const fx = x - Math.floor(x);
    const fy = y - Math.floor(y);
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = g[y0 * gridSize + x0];
    const b = g[y0 * gridSize + x1];
    const c = g[y1 * gridSize + x0];
    const d = g[y1 * gridSize + x1];
    return (a + (b - a) * sx) * (1 - sy) + (c + (d - c) * sx) * sy;
  };
  return (u, v) =>
    sample(u, v) * 0.55 +
    sample(u * 2.13, v * 2.07) * 0.3 +
    sample(u * 4.31, v * 4.19) * 0.15;
}

/**
 * Convert a float height field into a tangent-space normal map CanvasTexture.
 * @param {Float32Array} height
 * @param {number} size
 * @param {number} strength
 */
function heightToNormalTexture(height, size, strength = 2.6) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;

  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size;
    const yp = (y + 1) % size;
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size;
      const xp = (x + 1) % size;
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength;
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      nx *= inv;
      ny *= inv;
      nz *= inv;
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/** @type {null | ReturnType<typeof buildPacketMaps>} */
let cachedMaps = null;

function buildPacketMaps() {
  const size = 512;
  const rng = mulberry32(20261225);
  const fbm = makeNoise(16, rng);

  // Height field driving both normal map and fine shading
  const height = new Float32Array(size * size);

  const albedoCanvas = document.createElement('canvas');
  albedoCanvas.width = size;
  albedoCanvas.height = size;
  const actx = albedoCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext('2d');

  const aoCanvas = document.createElement('canvas');
  aoCanvas.width = size;
  aoCanvas.height = size;
  const octx = aoCanvas.getContext('2d');

  const aImg = actx.createImageData(size, size);
  const rImg = rctx.createImageData(size, size);
  const oImg = octx.createImageData(size, size);

  // UV convention for our folded packet mesh:
  //   Top/bottom faces use u in [0.06, 0.94], v in [0.06, 0.94]
  //   Open stacked side edges map tightly into v in [0.94, 1.0] (or side atlas strip)
  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = (y * size + x) * 4;
      const n = fbm(u * 2.5, v * 2.5);
      const grain = (rng() - 0.5) * 0.14;

      // Subtle paper rag base (luminous warm uncoated cotton, stays crisp inside clear glass)
      let baseR = 236 + (n - 0.5) * 16 + grain * 18;
      let baseG = 227 + (n - 0.5) * 15 + grain * 16;
      let baseB = 210 + (n - 0.5) * 14 + grain * 15;

      // True uncoated matte roughness: 0.72..0.92
      let rough = 0.84 + (n - 0.5) * 0.08 + grain * 0.12;
      let ao = 0.96 - Math.max(0, 0.5 - n) * 0.06;
      let h = n * 0.45 + grain * 0.25;

      // Fold-line crease wear & subtle valley darkening across central crease & third folds
      const dMidV = Math.abs(v - 0.5);
      const dMidU = Math.abs(u - 0.5);
      const creaseV = Math.exp(-(dMidV * dMidV) / (0.018 * 0.018));
      const creaseU = Math.exp(-(dMidU * dMidU) / (0.012 * 0.012));

      // Subtle valley crease AO + warm dirt accumulation
      const dirt = (creaseV * 0.55 + creaseU * 0.35);
      baseR -= dirt * 18;
      baseG -= dirt * 22;
      baseB -= dirt * 26;
      ao -= dirt * 0.26;
      h -= dirt * 0.35;

      // Slight fiber burnishing along fold ridges (barely lower roughness ~0.68)
      const ridgeV = Math.exp(-((dMidV - 0.022) ** 2) / (0.008 * 0.008));
      const ridgeU = Math.exp(-((dMidU - 0.018) ** 2) / (0.007 * 0.007));
      const ridge = Math.max(ridgeV, ridgeU);
      baseR += ridge * 7;
      baseG += ridge * 6;
      baseB += ridge * 5;
      rough -= ridge * 0.11;
      h += ridge * 0.14;

      // Subtle edge wear & AO near panel borders (creates crisp folded-note silhouette inside glass!)
      const edgeU = Math.min(u, 1 - u);
      const edgeV = Math.min(v, 1 - v);
      const edgeDist = Math.min(edgeU, edgeV);
      if (edgeDist < 0.07) {
        const et = 1 - edgeDist / 0.07;
        baseR -= et * 14;
        baseG -= et * 16;
        baseB -= et * 18;
        ao -= et * 0.28;
        rough += et * 0.05;
      }

      height[y * size + x] = h;

      aImg.data[idx] = Math.max(0, Math.min(255, Math.round(baseR)));
      aImg.data[idx + 1] = Math.max(0, Math.min(255, Math.round(baseG)));
      aImg.data[idx + 2] = Math.max(0, Math.min(255, Math.round(baseB)));
      aImg.data[idx + 3] = 255;

      const rv = Math.max(170, Math.min(240, Math.round(rough * 255)));
      rImg.data[idx] = rv;
      rImg.data[idx + 1] = rv;
      rImg.data[idx + 2] = rv;
      rImg.data[idx + 3] = 255;

      const ov = Math.max(85, Math.min(255, Math.round(ao * 255)));
      oImg.data[idx] = ov;
      oImg.data[idx + 1] = ov;
      oImg.data[idx + 2] = ov;
      oImg.data[idx + 3] = 255;
    }
  }

  actx.putImageData(aImg, 0, 0);
  rctx.putImageData(rImg, 0, 0);
  octx.putImageData(oImg, 0, 0);

  // Subtle cotton micro-fibers drawn onto albedo
  actx.save();
  for (let i = 0; i < 650; i++) {
    const fx = rng() * size;
    const fy = rng() * size;
    const len = 3 + rng() * 9;
    const ang = rng() * Math.PI * 2;
    const isLight = rng() > 0.55;
    actx.strokeStyle = isLight ? 'rgba(255,250,238,0.16)' : 'rgba(138,118,92,0.11)';
    actx.lineWidth = 0.6 + rng() * 0.5;
    actx.beginPath();
    actx.moveTo(fx, fy);
    actx.quadraticCurveTo(
      fx + Math.cos(ang + 0.35) * len * 0.5,
      fy + Math.sin(ang + 0.35) * len * 0.5,
      fx + Math.cos(ang) * len,
      fy + Math.sin(ang) * len,
    );
    actx.stroke();
  }

  // Faint absorbed handwritten ink show-through (multiplied gently so folded notes look written inside!)
  actx.globalCompositeOperation = 'multiply';
  actx.strokeStyle = 'rgba(72, 60, 48, 0.11)';
  actx.lineWidth = 1.6;
  actx.lineCap = 'round';
  for (let row = 0; row < 7; row++) {
    const ry = 88 + row * 48 + (rng() - 0.5) * 4;
    let rx = 74 + rng() * 14;
    const endX = 415 - rng() * 95;
    actx.beginPath();
    actx.moveTo(rx, ry);
    while (rx < endX) {
      const step = 12 + rng() * 20;
      const wobble = (rng() - 0.5) * 7;
      actx.quadraticCurveTo(rx + step * 0.5, ry + wobble, rx + step, ry + (rng() - 0.5) * 2.5);
      rx += step;
    }
    actx.stroke();
  }

  // Faint ruled lines peeking through the cotton rag
  actx.strokeStyle = 'rgba(128, 108, 86, 0.08)';
  actx.lineWidth = 1;
  for (let row = 0; row < 8; row++) {
    const ry = 92 + row * 48;
    actx.beginPath();
    actx.moveTo(64, ry);
    actx.lineTo(448, ry);
    actx.stroke();
  }
  actx.restore();

  // Layered open-edge striations at the very top/bottom edge strip (used by side wall UVs!)
  const edgeCanvas = document.createElement('canvas');
  edgeCanvas.width = 256;
  edgeCanvas.height = 128;
  const ectx = edgeCanvas.getContext('2d');
  ectx.fillStyle = '#d4c6ae';
  ectx.fillRect(0, 0, 256, 128);
  const layers = 6;
  for (let i = 0; i < layers; i++) {
    const y0 = (i / layers) * 128;
    const lh = 128 / layers;
    // Deep shadow crease between folded paper sheets
    const grad = ectx.createLinearGradient(0, y0, 0, y0 + lh);
    grad.addColorStop(0.0, '#7c6a56');
    grad.addColorStop(0.18, '#d9cbb3');
    grad.addColorStop(0.55, '#e8dcc6');
    grad.addColorStop(0.84, '#c7b69d');
    grad.addColorStop(1.0, '#6b5a47');
    ectx.fillStyle = grad;
    ectx.fillRect(0, y0, 256, lh);
  }

  const albedoMap = new THREE.CanvasTexture(albedoCanvas);
  albedoMap.colorSpace = THREE.SRGBColorSpace;
  albedoMap.anisotropy = 4;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.anisotropy = 4;

  const aoMap = new THREE.CanvasTexture(aoCanvas);
  aoMap.anisotropy = 4;

  const normalMap = heightToNormalTexture(height, size, 2.8);

  const edgeMap = new THREE.CanvasTexture(edgeCanvas);
  edgeMap.colorSpace = THREE.SRGBColorSpace;
  edgeMap.wrapS = THREE.RepeatWrapping;
  edgeMap.wrapT = THREE.ClampToEdgeWrapping;
  edgeMap.anisotropy = 4;

  return {
    albedoMap,
    roughnessMap,
    aoMap,
    normalMap,
    edgeMap,
    dispose() {
      albedoMap.dispose();
      roughnessMap.dispose();
      aoMap.dispose();
      normalMap.dispose();
      edgeMap.dispose();
    },
  };
}

/**
 * Get the shared, lazily baked PBR texture set for folded paper packets.
 */
export function getPacketMaps() {
  if (!cachedMaps) cachedMaps = buildPacketMaps();
  return cachedMaps;
}

/**
 * Dispose the shared packet PBR textures (call on app/world dispose).
 */
export function disposePacketMaps() {
  if (cachedMaps) {
    cachedMaps.dispose();
    cachedMaps = null;
  }
}
