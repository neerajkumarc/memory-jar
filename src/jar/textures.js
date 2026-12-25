import * as THREE from 'three';

/**
 * Deterministic PRNG (Mulberry32) so procedural glass/brass maps stay identical
 * across reloads and screenshot diffs.
 * @param {number} seed
 */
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
 * 2D periodic value noise wrapped cleanly along X (seamless horizontally on lathe geometry).
 * @param {number} u  [0, 1)
 * @param {number} v  [0, 1)
 * @param {number} periodX
 * @param {number} periodY
 * @param {Float32Array} grid
 */
function periodicNoise(u, v, periodX, periodY, grid) {
  const x = u * periodX;
  const y = v * periodY;
  const x0 = Math.floor(x) % periodX;
  const y0 = Math.floor(y) % periodY;
  const x1 = (x0 + 1) % periodX;
  const y1 = (y0 + 1) % periodY;
  const fx = x - Math.floor(x);
  const fy = y - Math.floor(y);
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);

  const g00 = grid[y0 * periodX + x0];
  const g10 = grid[y0 * periodX + x1];
  const g01 = grid[y1 * periodX + x0];
  const g11 = grid[y1 * periodX + x1];

  const nx0 = g00 + (g10 - g00) * sx;
  const nx1 = g01 + (g11 - g01) * sx;
  return nx0 + (nx1 - nx0) * sy;
}

/**
 * @param {number} periodX
 * @param {number} periodY
 * @param {() => number} rand
 */
function makeGrid(periodX, periodY, rand) {
  const grid = new Float32Array(periodX * periodY);
  for (let i = 0; i < grid.length; i++) grid[i] = rand();
  return grid;
}

/**
 * Glass roughness map with clean ~0.032 base roughness, layered fingerprint
 * smudges & palm wipe marks near the grip zone, and delicate fine dust specks
 * scattered around the shoulder and base rim.
 *
 * Note: Three.js multiplies `material.roughness * roughnessMap.g`.
 * Base pixels are 58/255 (~0.2275). With `material.roughness = 0.14`,
 * clean glass stays crisp at ~0.032 effective roughness, palm wipe marks lift
 * softly to ~0.055–0.085, fingerprints reach ~0.09–0.125, and tiny dust specks
 * sparkle softly under window glints.
 *
 * Canvas Y mapping (flipY = true in Three.js):
 *   y = h * 0.90–1.00  -> v = 0.00–0.10 (outer base & heel rim)
 *   y = h * 0.56–0.82  -> v = 0.18–0.44 (outer mid-body & shoulder grip zone)
 *
 * @returns {THREE.CanvasTexture}
 */
export function createGlassRoughnessMap() {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Clean glass base (58/255 * 0.14 ≈ 0.0318 effective roughness)
  ctx.fillStyle = 'rgb(58, 58, 58)';
  ctx.fillRect(0, 0, w, h);

  const rand = mulberry32(4217);

  // Subtle horizontal polishing micro-variation (barely perceptible)
  for (let y = 0; y < h; y += 2) {
    const shade = 54 + Math.floor(rand() * 10);
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.14)`;
    ctx.fillRect(0, y, w, 2);
  }

  // Broad, delicate palm wipe marks curving gently around the middle/shoulder
  const wipeCount = 6;
  for (let i = 0; i < wipeCount; i++) {
    const cx = rand() * w;
    const cy = h * (0.58 + rand() * 0.22); // outer mid-body to shoulder
    const rx = 56 + rand() * 68;
    const ry = 18 + rand() * 24;
    const angle = (rand() - 0.5) * 0.36;
    const strength = 0.09 + rand() * 0.09;

    for (const offsetX of [-w, 0, w]) {
      if (cx + offsetX < -rx * 1.6 || cx + offsetX > w + rx * 1.6) continue;
      ctx.save();
      ctx.translate(cx + offsetX, cy);
      ctx.rotate(angle);
      ctx.scale(1, ry / rx);

      const grad = ctx.createRadialGradient(0, 0, rx * 0.12, 0, 0, rx);
      grad.addColorStop(0, `rgba(176, 176, 176, ${strength})`);
      grad.addColorStop(0.55, `rgba(148, 148, 148, ${strength * 0.58})`);
      grad.addColorStop(1, 'rgba(58, 58, 58, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();

      // Faint directional wipe streaks inside the palm patch
      ctx.strokeStyle = `rgba(192, 192, 192, ${strength * 0.45})`;
      ctx.lineWidth = 1.4;
      for (let s = -2; s <= 2; s++) {
        ctx.beginPath();
        ctx.ellipse(0, s * 7.5, rx * 0.72, rx * 0.16, 0, 0.15 * Math.PI, 0.85 * Math.PI);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Layered fingerprint smudges concentrated on the mid-body & shoulder grip zones
  const smudgeCount = 15;
  for (let i = 0; i < smudgeCount; i++) {
    const cx = rand() * w;
    // Concentrate around outer mid-body / shoulder where hands naturally grip
    const cy = h * (0.56 + rand() * 0.27);
    const rx = 14 + rand() * 22;
    const ry = 22 + rand() * 32;
    const angle = (rand() - 0.5) * 0.78;
    const strength = 0.13 + rand() * 0.19;

    // Draw wrapped across seam if near left/right edge
    for (const offsetX of [-w, 0, w]) {
      if (cx + offsetX < -rx * 2 || cx + offsetX > w + rx * 2) continue;
      ctx.save();
      ctx.translate(cx + offsetX, cy);
      ctx.rotate(angle);
      ctx.scale(1, ry / rx);

      // Soft cloudy oil halo
      const grad = ctx.createRadialGradient(0, 0, rx * 0.06, 0, 0, rx);
      grad.addColorStop(0, `rgba(218, 218, 218, ${strength})`);
      grad.addColorStop(0.5, `rgba(178, 178, 178, ${strength * 0.56})`);
      grad.addColorStop(1, 'rgba(58, 58, 58, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(0, 0, rx, 0, Math.PI * 2);
      ctx.fill();

      // Delicate concentric fingerprint whorl ridges
      ctx.strokeStyle = `rgba(238, 238, 238, ${strength * 0.44})`;
      ctx.lineWidth = 0.95;
      const ridgeStep = 2.6 + rand() * 0.9;
      for (let r = 3.2; r < rx * 0.84; r += ridgeStep) {
        const start = rand() * Math.PI * 0.55;
        ctx.beginPath();
        ctx.arc(0, 0, r, start, start + Math.PI * (1.15 + rand() * 0.6));
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  // Slight extra shelf wear softness near outer bottom resting ring (v ≈ 0.0–0.075)
  const baseGrad = ctx.createLinearGradient(0, h, 0, h * 0.91);
  baseGrad.addColorStop(0, 'rgba(132, 132, 132, 0.28)');
  baseGrad.addColorStop(0.55, 'rgba(102, 102, 102, 0.12)');
  baseGrad.addColorStop(1, 'rgba(58, 58, 58, 0)');
  ctx.fillStyle = baseGrad;
  ctx.fillRect(0, h * 0.91, w, h * 0.09);

  // Delicate fine dust specks scattered lightly around shoulder & base rim
  // so window glints catch subtle authentic surface imperfections
  const scatterDust = (count, vMin, vMax, minR, maxR, alphaMin, alphaMax) => {
    for (let i = 0; i < count; i++) {
      const x = rand() * w;
      const v = vMin + rand() * (vMax - vMin);
      const y = (1 - v) * h;
      const r = minR + rand() * (maxR - minR);
      const alpha = alphaMin + rand() * (alphaMax - alphaMin);
      const lum = 195 + Math.floor(rand() * 52);

      for (const offsetX of [-w, 0, w]) {
        if (x + offsetX < -r * 3 || x + offsetX > w + r * 3) continue;
        const grad = ctx.createRadialGradient(x + offsetX, y, 0, x + offsetX, y, r * 1.8);
        grad.addColorStop(0, `rgba(${lum}, ${lum}, ${lum}, ${alpha})`);
        grad.addColorStop(0.5, `rgba(${lum}, ${lum}, ${lum}, ${alpha * 0.45})`);
        grad.addColorStop(1, 'rgba(58, 58, 58, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(x + offsetX, y, r * 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  };

  // Shoulder dust settling (light, catches directional window key light)
  scatterDust(135, 0.27, 0.44, 0.45, 1.35, 0.22, 0.56);
  // Base rim dust near table contact heel
  scatterDust(95, 0.04, 0.14, 0.4, 1.25, 0.2, 0.52);
  // Very sparse stray motes on mid-body
  scatterDust(42, 0.15, 0.27, 0.35, 0.95, 0.14, 0.34);

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Very subtle hand-blown glass vertical waviness tangent-space normal map
 * with delicate two-part mold seam hints at u = 0.0 and u = 0.5.
 * Seamlessly periodic in U (wraps cleanly around the lathe circumference).
 *
 * @returns {THREE.CanvasTexture}
 */
export function createGlassNormalMap() {
  const w = 512;
  const h = 512;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;

  const rand = mulberry32(9001);
  const gLow = makeGrid(6, 6, rand);
  const gMid = makeGrid(12, 10, rand);
  const gHigh = makeGrid(24, 18, rand);

  const height = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const v = y / h;
    // Gently attenuate waviness right at the top/bottom poles
    const vFade = Math.sin(Math.min(1, Math.max(0, v)) * Math.PI);
    const amp = 0.32 + 0.68 * vFade;

    // Fade mold seam hints out at the poles and near the inner base center
    const seamFade = Math.pow(vFade, 0.6);

    for (let x = 0; x < w; x++) {
      const u = x / w;
      const n1 = periodicNoise(u, v, 6, 6, gLow);
      const n2 = periodicNoise(u, v, 12, 10, gMid);
      const n3 = periodicNoise(u, v, 24, 18, gHigh);

      // Gentle vertical glass-blow pull wave (elongated vertically along the body)
      const pullWave =
        Math.sin(u * Math.PI * 12 + n1 * 1.4) * 0.08 +
        Math.sin(v * Math.PI * 11 + n1 * 2.0) * 0.12;

      // Subtle two-part mold seam ridge hints at u = 0.0 and u = 0.5
      const dSeam0 = Math.min(u, 1 - u);
      const dSeam1 = Math.abs(u - 0.5);
      const seamDist = Math.min(dSeam0, dSeam1);
      // Narrow Gaussian profile (tiny amplitude so notes inside stay crisp)
      const moldSeam = Math.exp(-(seamDist * seamDist) / 0.000018) * 0.13 * seamFade;

      height[y * w + x] = (n1 * 0.52 + n2 * 0.28 + n3 * 0.12 + pullWave) * amp + moldSeam;
    }
  }

  const strength = 2.35;
  for (let y = 0; y < h; y++) {
    const ym = Math.max(0, y - 1);
    const yp = Math.min(h - 1, y + 1);
    for (let x = 0; x < w; x++) {
      const xm = (x - 1 + w) % w;
      const xp = (x + 1) % w;
      const dx = (height[y * w + xp] - height[y * w + xm]) * strength;
      const dy = (height[yp * w + x] - height[ym * w + x]) * strength;
      const dz = 1.0;
      const invLen = 1.0 / Math.sqrt(dx * dx + dy * dy + dz * dz);

      const idx = (y * w + x) * 4;
      data[idx] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255);
      data[idx + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255);
      data[idx + 2] = Math.round(((dz * invLen) * 0.5 + 0.5) * 255);
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Brushed radial roughness map for the brass lid top face.
 * Concentric lathe-turned micro-grooves produce a warm circular sheen,
 * with subtle patina roughening along the outer rim bevel.
 *
 * @returns {THREE.CanvasTexture}
 */
export function createBrassRadialRoughnessMap() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;

  const rand = mulberry32(31415);
  const radialProfile = new Float32Array(size);
  for (let r = 0; r < size; r++) {
    const t = r / (size * 0.5);
    const fine = Math.sin(r * 1.9) * 0.04 + Math.sin(r * 5.3) * 0.025;
    const grit = (rand() - 0.5) * 0.14;
    // Slight patina darkening/roughening near outer rim bevel
    const rim = Math.pow(Math.max(0, Math.min(1, t)), 2.4) * 0.14;
    radialProfile[r] = Math.min(1, Math.max(0, 0.54 + fine + grit + rim));
  }

  const cx = size * 0.5;
  const cy = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const rIdx = Math.min(size - 1, Math.floor(dist));
      // Subtle angular streak breakup so it reads as real brushed metal
      const angle = Math.atan2(dy, dx);
      const streak = Math.sin(angle * 3 + dist * 0.18) * 0.03 + Math.sin(angle * 7 - dist * 0.09) * 0.015;
      const val = Math.min(255, Math.max(0, Math.round((radialProfile[rIdx] + streak) * 255)));

      const idx = (y * size + x) * 4;
      data[idx] = val;
      data[idx + 1] = val;
      data[idx + 2] = val;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Subtle warm patina/tarnish albedo map for the brushed brass lid top disc,
 * gently darkening the outer rim bevel seam where oxidation naturally gathers.
 *
 * @returns {THREE.CanvasTexture}
 */
export function createBrassTopColorMap() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const rand = mulberry32(5512);

  const cx = size * 0.5;
  const cy = size * 0.5;
  const maxR = size * 0.5;

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const rn = Math.min(1, dist / maxR);
      const angle = Math.atan2(dy, dx);

      // Gentle radial tone variation + outer rim patina darkening
      const rimPatina = Math.pow(Math.max(0, (rn - 0.72) / 0.28), 1.8) * 0.24;
      const mottle =
        Math.sin(angle * 4 + rn * 5.0) * 0.025 +
        Math.cos(angle * 9 - rn * 7.2) * 0.015 +
        (rand() - 0.5) * 0.025;
      const tone = Math.min(1, Math.max(0.68, 0.96 - rimPatina + mottle));

      const idx = (y * size + x) * 4;
      // Slightly warmer amber shift in tarnished rim pixels
      data[idx] = Math.round(Math.min(255, tone * 255));
      data[idx + 1] = Math.round(Math.min(255, (tone - rimPatina * 0.14) * 246));
      data[idx + 2] = Math.round(Math.min(255, (tone - rimPatina * 0.26) * 224));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Brushed radial bump map for subtle turned concentric rings on lid top.
 * @returns {THREE.CanvasTexture}
 */
export function createBrassRadialBumpMap() {
  const size = 512;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(size, size);
  const data = img.data;
  const rand = mulberry32(27182);

  const ring = new Float32Array(size);
  for (let r = 0; r < size; r++) {
    ring[r] = 0.5 + (rand() - 0.5) * 0.32 + Math.sin(r * 2.4) * 0.1;
  }

  const cx = size * 0.5;
  const cy = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dist = Math.sqrt((x - cx) ** 2 + (y - cy) ** 2);
      const rIdx = Math.min(size - 1, Math.floor(dist));
      const v = Math.min(255, Math.max(0, Math.round(ring[rIdx] * 255)));
      const idx = (y * size + x) * 4;
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Seamless vertical straight-knurl bump map for the brass lid skirt edge.
 * @returns {THREE.CanvasTexture}
 */
export function createKnurlBumpMap() {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const ridges = 120; // integer count so seam wraps seamlessly

  for (let y = 0; y < h; y++) {
    const v = y / h;
    // Softly chamfer the top and bottom of the knurl band
    const fadeTop = Math.min(1, v / 0.16);
    const fadeBot = Math.min(1, (1 - v) / 0.16);
    const band = Math.min(fadeTop, fadeBot);
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const flute = Math.sin(u * ridges * Math.PI * 2);
      const crisp = Math.sign(flute) * Math.pow(Math.abs(flute), 0.72);
      const val = 0.5 + crisp * 0.45 * band;
      const byte = Math.min(255, Math.max(0, Math.round(val * 255)));
      const idx = (y * w + x) * 4;
      data[idx] = byte;
      data[idx + 1] = byte;
      data[idx + 2] = byte;
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Warm patina/tarnish albedo map matching the 120-ridge knurled grip band.
 * Deepens the recessed valleys inside each knurl groove and softly darkens
 * the top/bottom edges so specular highlights catch the raised brass ridges.
 *
 * @returns {THREE.CanvasTexture}
 */
export function createBrassKnurlColorMap() {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const ridges = 120;
  const rand = mulberry32(6077);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    const fadeTop = Math.min(1, v / 0.18);
    const fadeBot = Math.min(1, (1 - v) / 0.18);
    const band = Math.min(fadeTop, fadeBot);
    const edgePatina = (1 - band) * 0.16;

    for (let x = 0; x < w; x++) {
      const u = x / w;
      const flute = Math.sin(u * ridges * Math.PI * 2);
      // 0 inside groove valley, 1 on raised ridge crest
      const crest = 0.5 + 0.5 * flute;
      const grooveAO = (1 - crest) * 0.34 * band;
      const grain = (rand() - 0.5) * 0.03;

      const tone = Math.min(1, Math.max(0.52, 0.99 - grooveAO - edgePatina + grain));
      const tarnish = grooveAO + edgePatina;

      const idx = (y * w + x) * 4;
      data[idx] = Math.round(Math.min(255, tone * 255));
      data[idx + 1] = Math.round(Math.min(255, (tone - tarnish * 0.16) * 242));
      data[idx + 2] = Math.round(Math.min(255, (tone - tarnish * 0.32) * 212));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Horizontal brushed roughness map for the brass lid skirt.
 * @returns {THREE.CanvasTexture}
 */
export function createBrassSkirtRoughnessMap() {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const rand = mulberry32(8192);

  ctx.fillStyle = 'rgb(144, 144, 144)';
  ctx.fillRect(0, 0, w, h);

  for (let y = 0; y < h; y++) {
    const shade = 120 + Math.floor(rand() * 48);
    ctx.fillStyle = `rgba(${shade}, ${shade}, ${shade}, 0.45)`;
    ctx.fillRect(0, y, w, 1);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Subtle warm patina darkening map for the lid shell bevel & rolled bottom bead.
 * @returns {THREE.CanvasTexture}
 */
export function createBrassSkirtColorMap() {
  const w = 512;
  const h = 128;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  const img = ctx.createImageData(w, h);
  const data = img.data;
  const rand = mulberry32(7331);

  for (let y = 0; y < h; y++) {
    const v = y / h;
    // Soft patina near the upper top rim bevel & lower rolled bead crease
    const topRimDark = Math.exp(-Math.pow((v - 0.86) / 0.11, 2)) * 0.2;
    const beadCreaseDark = Math.exp(-Math.pow((v - 0.36) / 0.08, 2)) * 0.16;
    const bandNoise = (rand() - 0.5) * 0.025;

    for (let x = 0; x < w; x++) {
      const u = x / w;
      const wave = Math.sin(u * Math.PI * 6 + v * 4.0) * 0.018;
      const tarnish = topRimDark + beadCreaseDark;
      const tone = Math.min(1, Math.max(0.66, 0.98 - tarnish + bandNoise + wave));

      const idx = (y * w + x) * 4;
      data[idx] = Math.round(Math.min(255, tone * 255));
      data[idx + 1] = Math.round(Math.min(255, (tone - tarnish * 0.12) * 244));
      data[idx + 2] = Math.round(Math.min(255, (tone - tarnish * 0.24) * 218));
      data[idx + 3] = 255;
    }
  }

  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
