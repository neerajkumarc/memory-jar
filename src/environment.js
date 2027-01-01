import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createLamp } from './env/lamps.js';
import { createPlant } from './env/plants.js';
import { createCupboard } from './env/cupboard.js';
import {
  LAMP_PRESETS,
  PLANT_PRESETS,
  WINDOW_PRESETS,
  ROOM_DEFAULTS,
  getWindowPreset,
  getLampPreset,
  getPlantPreset,
} from './core/roomPresets.js';

/** Merge positioned/rotated BufferGeometries sharing one material into a single draw call. */
function mergeStaticGeos(geos) {
  const normalized = geos.map((g) => {
    const out = g.index ? g.toNonIndexed() : g.clone();
    // Keep only position/normal/uv so mixed indexed/non-indexed/RoundedBoxGeometries merge cleanly
    for (const key of Object.keys(out.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') out.deleteAttribute(key);
    }
    g.dispose();
    return out;
  });
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  return merged;
}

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
 * Configure a PBR texture with tiling, anisotropy, and proper color space.
 * @param {THREE.Texture} tex
 * @param {number} rx
 * @param {number} ry
 * @param {number} maxAniso
 * @param {boolean} isSRGB
 * @param {number} [rotation]
 */
function cfgTex(tex, rx, ry, maxAniso, isSRGB, rotation = 0) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.center.set(0.5, 0.5);
  tex.rotation = rotation;
  tex.anisotropy = maxAniso;
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Soft baked radial contact shadow texture */
function createContactShadowTex() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.04, size / 2, size / 2, size * 0.49);
  g.addColorStop(0.0, 'rgba(34, 22, 12, 0.52)');
  g.addColorStop(0.42, 'rgba(42, 28, 16, 0.25)');
  g.addColorStop(0.75, 'rgba(48, 32, 18, 0.07)');
  g.addColorStop(1.0, 'rgba(48, 32, 18, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Softly sunlit warm cream plaster wall textures */
function createPlasterTextures(maxAniso) {
  const size = 512;
  const rng = mulberry32(4109);
  const col = document.createElement('canvas');
  col.width = size;
  col.height = size;
  const cCtx = col.getContext('2d');

  const rgh = document.createElement('canvas');
  rgh.width = size;
  rgh.height = size;
  const rCtx = rgh.getContext('2d');

  cCtx.fillStyle = '#e8dfd1';
  cCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#ededed';
  rCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 160; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 28 + rng() * 92;
    const ry = 24 + rng() * 78;
    const warm = rng() > 0.48;
    const g = cCtx.createRadialGradient(x, y, 0, x, y, Math.max(rx, ry));
    g.addColorStop(0, warm ? 'rgba(255,248,236,0.06)' : 'rgba(186,170,148,0.055)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    cCtx.fillStyle = g;
    cCtx.beginPath();
    cCtx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
    cCtx.fill();

    rCtx.fillStyle = warm ? 'rgba(244,244,244,0.12)' : 'rgba(220,220,220,0.14)';
    rCtx.beginPath();
    rCtx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    rCtx.fill();
  }

  const img = cCtx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rng() - 0.5) * 6;
    img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n));
  }
  cCtx.putImageData(img, 0, 0);

  return {
    colorMap: cfgTex(new THREE.CanvasTexture(col), 2, 1.5, maxAniso, true),
    roughnessMap: cfgTex(new THREE.CanvasTexture(rgh), 2, 1.5, maxAniso, false),
  };
}

/** Speckled matte-white stoneware ceramic texture for the pothos pot */
function createSpeckledPotTextures(maxAniso) {
  const size = 512;
  const rng = mulberry32(9913);
  const col = document.createElement('canvas');
  col.width = size;
  col.height = size;
  const cCtx = col.getContext('2d');

  const rgh = document.createElement('canvas');
  rgh.width = size;
  rgh.height = size;
  const rCtx = rgh.getContext('2d');

  const g = cCtx.createLinearGradient(0, 0, 0, size);
  g.addColorStop(0.0, '#eae3d6');
  g.addColorStop(0.65, '#dfd5c5');
  g.addColorStop(1.0, '#cfc3b0');
  cCtx.fillStyle = g;
  cCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#d4d4d4';
  rCtx.fillRect(0, 0, size, size);

  // Subtle horizontal wheel-thrown ceramic rings
  for (let y = 0; y < size; y += 3) {
    cCtx.fillStyle = rng() > 0.5 ? 'rgba(255,252,245,0.06)' : 'rgba(130,114,96,0.045)';
    cCtx.fillRect(0, y, size, 1 + rng() * 2);
  }

  // Natural iron speckles
  for (let i = 0; i < 1200; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.6 + rng() * 1.9;
    cCtx.fillStyle = rng() > 0.25 ? 'rgba(98,82,66,0.48)' : 'rgba(250,245,235,0.35)';
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();

    rCtx.fillStyle = 'rgba(195,195,195,0.5)';
    rCtx.beginPath();
    rCtx.arc(x, y, r, 0, Math.PI * 2);
    rCtx.fill();
  }

  const colorMap = cfgTex(new THREE.CanvasTexture(col), 1, 1, maxAniso, true);
  const roughnessMap = cfgTex(new THREE.CanvasTexture(rgh), 1, 1, maxAniso, false);
  return { colorMap, roughnessMap };
}

/** Rich veined golden-pothos leaf texture */
function createPothosLeafTextures(maxAniso, blurry = false) {
  const size = 256;
  const rng = mulberry32(blurry ? 5099 : 4077);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  if (blurry) ctx.filter = 'blur(5px)';

  const g = ctx.createLinearGradient(0, size, 0, 0);
  g.addColorStop(0.0, '#3e6228');
  g.addColorStop(0.45, '#5b8233');
  g.addColorStop(0.85, '#789c42');
  g.addColorStop(1.0, '#8ead4d');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  // Soft sunlit variegation splashes
  for (let i = 0; i < 24; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 12 + rng() * 34;
    const vg = ctx.createRadialGradient(x, y, 0, x, y, r);
    vg.addColorStop(0, rng() > 0.4 ? 'rgba(164, 192, 92, 0.24)' : 'rgba(62, 92, 34, 0.16)');
    vg.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = vg;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Central midrib vein & curved lateral veins
  ctx.strokeStyle = 'rgba(182, 206, 114, 0.55)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size);
  ctx.quadraticCurveTo(size * 0.51, size * 0.5, size * 0.5, size * 0.05);
  ctx.stroke();

  ctx.lineWidth = 1.6;
  ctx.strokeStyle = 'rgba(176, 198, 108, 0.36)';
  for (let i = 1; i <= 5; i++) {
    const y = size * (0.86 - i * 0.14);
    for (const dir of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(size * 0.5, y);
      ctx.quadraticCurveTo(size * 0.5 + dir * 48, y - 14, size * 0.5 + dir * 95, y - 42);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

/**
 * Create a pierced botanical/floral ceramic lattice alpha cutout texture for the lantern.
 * Solid cream ceramic bridges surround warm golden petal cutouts (`alphaTest: 0.45`).
 */
function createLanternLatticeTextures(maxAniso) {
  const w = 1024;
  const h = 512;
  const col = document.createElement('canvas');
  col.width = w;
  col.height = h;
  const cCtx = col.getContext('2d');

  // Cream stoneware ceramic base with full opacity
  cCtx.fillStyle = '#efe9df';
  cCtx.fillRect(0, 0, w, h);

  // Subtle speckle noise on ceramic surface
  const rng = mulberry32(2237);
  for (let i = 0; i < 1600; i++) {
    const x = rng() * w;
    const y = rng() * h;
    cCtx.fillStyle = rng() > 0.35 ? 'rgba(165,148,128,0.16)' : 'rgba(255,252,244,0.2)';
    cCtx.fillRect(x, y, 2, 2);
  }

  // Punch pierced scalloped petal holes (FULL alpha=1.0 destination-out -> true 0 alpha cutouts!)
  cCtx.globalCompositeOperation = 'destination-out';
  cCtx.fillStyle = 'rgba(0, 0, 0, 1.0)';
  const rows = 5;
  const cols = 12;
  const yStart = h * 0.10;
  const yEnd = h * 0.90;
  const rowH = (yEnd - yStart) / rows;
  const colW = w / cols;

  const drawCutouts = (scaleMult = 1.0) => {
    for (let r = 0; r < rows; r++) {
      const cy = yStart + (r + 0.5) * rowH;
      const rowScale = Math.sin(((r + 0.65) / (rows + 0.3)) * Math.PI);
      const offset = (r % 2) * (colW * 0.5);

      for (let c = -1; c <= cols; c++) {
        const cx = c * colW + offset + colW * 0.5;
        const petalR = Math.min(colW * 0.25, rowH * 0.31) * (0.72 + rowScale * 0.34) * scaleMult;
        for (const ang of [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5]) {
          cCtx.save();
          cCtx.translate(cx, cy);
          cCtx.rotate(ang + Math.PI * 0.25);
          cCtx.beginPath();
          cCtx.moveTo(0, -petalR * 0.16);
          cCtx.quadraticCurveTo(petalR * 0.74, -petalR * 0.56, 0, -petalR * 1.6);
          cCtx.quadraticCurveTo(-petalR * 0.74, -petalR * 0.56, 0, -petalR * 0.16);
          cCtx.fill();
          cCtx.restore();
        }
        cCtx.save();
        cCtx.translate(cx + colW * 0.5, cy);
        cCtx.beginPath();
        cCtx.ellipse(0, 0, colW * 0.13 * scaleMult, rowH * 0.18 * (0.65 + rowScale * 0.35) * scaleMult, 0, 0, Math.PI * 2);
        cCtx.fill();
        cCtx.restore();
      }
    }
  };

  // First draw warm slightly-darkened ceramic bevel ring around every cutout hole
  cCtx.globalCompositeOperation = 'source-atop';
  cCtx.fillStyle = 'rgba(165, 138, 108, 0.45)';
  drawCutouts(1.16);

  // Now punch crisp full alpha=0 holes straight through the ceramic!
  cCtx.globalCompositeOperation = 'destination-out';
  cCtx.fillStyle = 'rgba(0, 0, 0, 1.0)';
  drawCutouts(1.0);
  cCtx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(col);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Smooth high-resolution cream paper-edge texture (zero harsh horizontal banding!) */
function createBookPagesTexture(maxAniso) {
  const w = 512;
  const h = 256;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const rng = mulberry32(6619);

  // Warm soft antique cream paper base
  ctx.fillStyle = '#ece4d5';
  ctx.fillRect(0, 0, w, h);

  // Delicate feathered micro-sheet layers (subtle ±7 tint variation, never harsh dark stripes!)
  for (let y = 0; y < h; y++) {
    const wave = Math.sin(y * 0.42) * 3.5 + Math.sin(y * 1.15) * 2.0;
    const jit = (rng() - 0.5) * 6.5;
    const delta = Math.round(wave + jit);
    const r = Math.max(210, Math.min(248, 236 + delta));
    const g = Math.max(200, Math.min(240, 227 + delta));
    const b = Math.max(182, Math.min(226, 211 + delta));
    ctx.fillStyle = `rgb(${r},${g},${b})`;
    ctx.fillRect(0, y, w, 1);
  }

  // Subtle organic horizontal paper-deckle brightness shifts (adds depth across the width)
  for (let i = 0; i < 65; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const rw = 40 + rng() * 140;
    const rh = 3 + rng() * 10;
    const lighter = rng() > 0.45;
    ctx.fillStyle = lighter ? 'rgba(255, 250, 240, 0.14)' : 'rgba(148, 128, 102, 0.06)';
    ctx.fillRect(x, y, rw, rh);
  }

  // Soft realistic overhang shadow from top & bottom hardcover boards
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0.0, 'rgba(72, 56, 38, 0.34)');
  g.addColorStop(0.10, 'rgba(84, 66, 46, 0.10)');
  g.addColorStop(0.22, 'rgba(0, 0, 0, 0)');
  g.addColorStop(0.84, 'rgba(0, 0, 0, 0)');
  g.addColorStop(0.95, 'rgba(84, 66, 46, 0.10)');
  g.addColorStop(1.0, 'rgba(72, 56, 38, 0.24)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = maxAniso;
  return tex;
}

/** Tactile woven book-cloth linen texture + matching subtle bump/roughness */
function createBookClothTextures(baseHex, seed, maxAniso) {
  const size = 256;
  const rng = mulberry32(seed);
  const col = document.createElement('canvas');
  col.width = size;
  col.height = size;
  const cCtx = col.getContext('2d');

  const bump = document.createElement('canvas');
  bump.width = size;
  bump.height = size;
  const bCtx = bump.getContext('2d');

  cCtx.fillStyle = baseHex;
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Fine cross-woven bookbinder's linen threads
  for (let i = 0; i < size; i += 2) {
    const alpha = 0.045 + rng() * 0.045;
    cCtx.fillStyle = i % 4 === 0 ? `rgba(255, 250, 240, ${alpha})` : `rgba(88, 70, 50, ${alpha * 0.9})`;
    cCtx.fillRect(0, i, size, 1);
    cCtx.fillRect(i, 0, 1, size);

    const bv = i % 4 === 0 ? 152 : 108;
    bCtx.fillStyle = `rgba(${bv},${bv},${bv},0.35)`;
    bCtx.fillRect(0, i, size, 1);
    bCtx.fillRect(i, 0, 1, size);
  }

  // Subtle natural cloth tonal mottling
  for (let i = 0; i < 40; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 18 + rng() * 48;
    const mg = cCtx.createRadialGradient(x, y, 0, x, y, r);
    mg.addColorStop(0, rng() > 0.5 ? 'rgba(255,250,242,0.06)' : 'rgba(92,74,56,0.05)');
    mg.addColorStop(1, 'rgba(0,0,0,0)');
    cCtx.fillStyle = mg;
    cCtx.fillRect(0, 0, size, size);
  }

  const map = cfgTex(new THREE.CanvasTexture(col), 2.5, 2.5, maxAniso, true);
  const bumpMap = cfgTex(new THREE.CanvasTexture(bump), 2.5, 2.5, maxAniso, false);
  return { map, bumpMap };
}

/** Sharpened cedar wood grain texture for the yellow pencil */
function createCedarTexture() {
  const size = 128;
  const rng = mulberry32(5501);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#d4ad7d';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = rng() > 0.5 ? 'rgba(138,94,54,0.22)' : 'rgba(238,206,164,0.20)';
    ctx.fillRect(0, y, size, 1 + rng() * 1.5);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  return tex;
}

/** Soft pastel paper grain texture for sill notes */
function createPastelNoteTexture(hex, seed) {
  const size = 256;
  const rng = mulberry32(seed);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = hex;
  ctx.fillRect(0, 0, size, size);

  const img = ctx.getImageData(0, 0, size, size);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rng() - 0.5) * 10;
    img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n));
  }
  ctx.putImageData(img, 0, 0);

  // Subtle corner warmth / soft handling shadow
  const vg = ctx.createRadialGradient(size * 0.5, size * 0.5, size * 0.25, size * 0.5, size * 0.5, size * 0.72);
  vg.addColorStop(0, 'rgba(255,255,255,0.05)');
  vg.addColorStop(1, 'rgba(90,74,58,0.09)');
  ctx.fillStyle = vg;
  ctx.fillRect(0, 0, size, size);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Build a true curved heart-shaped pothos leaf BufferGeometry */
function createHeartLeafGeometry() {
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  // Left lobe curving gracefully out and down to a soft pointed tip
  shape.bezierCurveTo(-0.08, 0.08, -0.24, 0.06, -0.26, -0.10);
  shape.bezierCurveTo(-0.27, -0.26, -0.12, -0.44, 0, -0.58);
  // Right lobe mirroring back to the stem notch
  shape.bezierCurveTo(0.12, -0.44, 0.27, -0.26, 0.26, -0.10);
  shape.bezierCurveTo(0.24, 0.06, 0.08, 0.08, 0, 0);

  const geo = new THREE.ShapeGeometry(shape, 14);
  // Normalize UVs to [0,1] for the leaf vein map
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    // Smooth rounded cup across midrib (no sharp seam!) and gentle tip droop
    const cup = (x * x) * 1.15;
    const droop = -y * y * 0.28;
    const wave = Math.sin(x * 9) * Math.abs(y) * 0.015;
    pos.setZ(i, cup - droop * 0.52 + wave);
    uv.setXY(i, (x + 0.27) / 0.54, 1.0 - (y + 0.58) / 0.66);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Inject gentle vertex-shader wind sway into a leaf material using onBeforeCompile.
 * @param {THREE.MeshStandardMaterial} mat
 * @param {{ value: number }} uTime
 * @param {number} [amp]
 */
function attachLeafWindShader(mat, uTime, amp = 0.032) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uTime;
    shader.uniforms.uWindAmp = { value: amp };
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;
         uniform float uWindAmp;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 worldLeafPos = modelMatrix * vec4(transformed, 1.0);
         float tipWeight = clamp(abs(uv.y - 1.0), 0.0, 1.0);
         float swayPhase = worldLeafPos.x * 1.9 + worldLeafPos.y * 1.3 + worldLeafPos.z * 1.1;
         float gust = sin(uWindTime * 1.15 + swayPhase) * 0.65 + sin(uWindTime * 2.35 + swayPhase * 1.7) * 0.35;
         transformed.x += gust * uWindAmp * tipWeight;
         transformed.z += cos(uWindTime * 0.92 + swayPhase * 1.2) * uWindAmp * 0.75 * tipWeight;`,
      );
  };
  mat.customProgramCacheKey = () => `leaf-wind-${amp.toFixed(3)}`;
}

/** Build a soft rectangular note resting on the oak sill with subtle organic edge curl */
function createCurledNoteGeometry(w, d, curlCorner = 1, maxLift = 0.009) {
  const geo = new THREE.PlaneGeometry(w, d, 14, 14);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const nx = x / (w * 0.5);
    const nz = z / (d * 0.5);
    const lift = Math.max(0, nx * curlCorner + nz * 0.45) ** 2 * maxLift;
    pos.setY(i, lift);
  }
  geo.computeVertexNormals();
  return geo;
}

/** Build a flat Polaroid photo prop resting on the windowsill */
function createPolaroidProp(photoTex, shadowTex, pos, rotY, scale = 1.0) {
  const group = new THREE.Group();
  group.name = 'sillPolaroid';

  const frameW = 0.62 * scale;
  const frameD = 0.74 * scale;
  const frameH = 0.012;

  const borderGeo = new RoundedBoxGeometry(frameW, frameH, frameD, 2, 0.003);
  const borderMat = new THREE.MeshStandardMaterial({
    color: 0xf7f4ee,
    roughness: 0.78,
    metalness: 0.0,
  });
  const border = new THREE.Mesh(borderGeo, borderMat);
  border.position.y = frameH * 0.5;
  border.castShadow = true;
  border.receiveShadow = true;
  group.add(border);

  // Glossy photo inset (leaving wide classic Polaroid chin at +Z front)
  const picW = frameW * 0.87;
  const picD = frameW * 0.87;
  const picGeo = new THREE.PlaneGeometry(picW, picD);
  picGeo.rotateX(-Math.PI / 2);
  const picMat = new THREE.MeshPhysicalMaterial({
    map: photoTex,
    roughness: 0.44,
    metalness: 0.0,
    clearcoat: 0.12,
    clearcoatRoughness: 0.36,
  });
  const pic = new THREE.Mesh(picGeo, picMat);
  pic.position.set(0, frameH + 0.001, -frameD * 0.065);
  pic.receiveShadow = true;
  group.add(pic);

  // Soft baked contact shadow
  const shGeo = new THREE.PlaneGeometry(frameW * 1.24, frameD * 1.24);
  shGeo.rotateX(-Math.PI / 2);
  const shMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
  });
  const sh = new THREE.Mesh(shGeo, shMat);
  sh.position.set(0.03, 0.0015, 0.02);
  group.add(sh);

  group.position.set(pos.x, 0, pos.z);
  group.rotation.y = rotY;
  return group;
}

/** Build the yellow wooden pencil with brass ferrule, crimped rings & pink eraser */
function createYellowPencilProp(shadowTex) {
  const pencil = new THREE.Group();
  pencil.name = 'propYellowPencil';

  const r = 0.036;
  const bodyLen = 1.18;

  // Hexagonal honey-yellow lacquer barrel
  const bodyGeo = new THREE.CylinderGeometry(r, r, bodyLen, 6);
  bodyGeo.rotateZ(Math.PI / 2);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xcda04e,
    roughness: 0.34,
    metalness: 0.05,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  pencil.add(body);

  // Sharpened cedar cone
  const cedarTex = createCedarTexture();
  const coneLen = 0.24;
  const coneGeo = new THREE.ConeGeometry(r, coneLen, 16);
  coneGeo.rotateZ(Math.PI / 2);
  coneGeo.translate(-(bodyLen / 2 + coneLen / 2), 0, 0);
  const coneMat = new THREE.MeshStandardMaterial({
    color: 0xebd1ad,
    map: cedarTex,
    roughness: 0.80,
    metalness: 0.0,
  });
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.castShadow = true;
  cone.receiveShadow = true;
  pencil.add(cone);

  // Graphite tip
  const tipLen = 0.072;
  const tipGeo = new THREE.ConeGeometry(0.012, tipLen, 12);
  tipGeo.rotateZ(Math.PI / 2);
  tipGeo.translate(-(bodyLen / 2 + coneLen - tipLen * 0.42), 0, 0);
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0x262422,
    roughness: 0.34,
    metalness: 0.42,
  });
  const tip = new THREE.Mesh(tipGeo, tipMat);
  tip.castShadow = true;
  pencil.add(tip);

  // Brass ferrule + crimp bands
  const fLen = 0.11;
  const ferruleGeo = new THREE.CylinderGeometry(r * 1.03, r * 1.03, fLen, 20);
  ferruleGeo.rotateZ(Math.PI / 2);
  ferruleGeo.translate(bodyLen / 2 + fLen / 2, 0, 0);
  const ferruleMat = new THREE.MeshStandardMaterial({
    color: 0xbc9b56,
    roughness: 0.30,
    metalness: 0.88,
  });
  const ferruleParts = [ferruleGeo];
  const ringGeo = new THREE.TorusGeometry(r * 1.045, 0.004, 8, 20);
  ringGeo.rotateY(Math.PI / 2);
  for (const rx of [0.018, 0.055, 0.092]) {
    const rg = ringGeo.clone();
    rg.translate(bodyLen / 2 + rx, 0, 0);
    ferruleParts.push(rg);
  }
  ringGeo.dispose();
  const ferrule = new THREE.Mesh(mergeStaticGeos(ferruleParts), ferruleMat);
  ferrule.castShadow = true;
  pencil.add(ferrule);

  // Muted pink eraser
  const eLen = 0.095;
  const eraserGeo = new THREE.CylinderGeometry(r * 0.95, r * 0.95, eLen, 16);
  eraserGeo.rotateZ(Math.PI / 2);
  eraserGeo.translate(bodyLen / 2 + fLen + eLen / 2 - 0.006, 0, 0);
  const eraserMat = new THREE.MeshStandardMaterial({
    color: 0xc9888c,
    roughness: 0.94,
    metalness: 0.0,
  });
  const eraser = new THREE.Mesh(eraserGeo, eraserMat);
  eraser.castShadow = true;
  pencil.add(eraser);

  pencil.position.set(1.10, r * 0.88, 0.82);
  pencil.rotation.y = 0.48; // Angled forward-left toward jar front

  const shGeo = new THREE.PlaneGeometry(1.88, 0.28);
  shGeo.rotateX(-Math.PI / 2);
  const shMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.65,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shGeo, shMat);
  shadow.position.set(1.13, 0.0018, 0.85);
  shadow.rotation.y = 0.48;

  return { group: pencil, shadow, cedarTex };
}

/**
 * Create the complete living golden-hour windowsill environment matching Image 2:
 * - Light oak satin desk with grain, rounded front edge, drawer face & black knob
 * - White recessed window frame with dark gasket + 2.5D parallax golden-hour outdoor plate
 * - Sunlit cream plaster right wall receiving lantern lattice light
 * - Left trailing pothos plant in speckled white ceramic pot + blurred foreground leaf
 * - Right glowing white ceramic lattice lantern on two cream books + hanging leaves
 * - Sill props: polaroid, blank pale-blue & pink notes, yellow wooden pencil
 *
 * @param {THREE.Scene} scene
 * @param {THREE.WebGLRenderer} renderer
 * @param {THREE.LoadingManager} [loadingManager]
 * @param {{ windowTheme?: string, lampStyle?: string, plantStyle?: string }} [initialRoom]
 */
export function createEnvironment(scene, renderer, loadingManager, initialRoom = {}) {
  const group = new THREE.Group();
  group.name = 'windowsillEnvironment';

  const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() ?? 4;
  const loader = new THREE.TextureLoader(loadingManager);
  const swapLoader = new THREE.TextureLoader();
  const uWindTime = { value: 0 };

  const initialWindowPreset = getWindowPreset(initialRoom.windowTheme ?? ROOM_DEFAULTS.windowTheme);
  let currentWindowThemeId = initialWindowPreset.id;
  let windowThemeReqId = 0;
  let disposed = false;

  // Brief tactile settle applied to swapped lamp/plant (respects reduced motion)
  const SWAP_SETTLE_DURATION = 0.22;
  const SWAP_SETTLE_START_SCALE = 0.965;

  /** @type {Map<string, any>} */
  const lampCache = new Map();
  /** @type {Map<string, any>} */
  const plantCache = new Map();
  /** @type {{ group: THREE.Object3D, elapsed: number, duration: number } | null} */
  let lampTransition = null;
  /** @type {{ group: THREE.Object3D, elapsed: number, duration: number } | null} */
  let plantTransition = null;

  function envPrefersReducedMotion() {
    return typeof window.matchMedia === 'function'
      && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }

  function beginSwapSettle(target, kind) {
    if (!target) return;
    if (envPrefersReducedMotion()) {
      target.scale.setScalar(1);
      if (kind === 'lamp') lampTransition = null;
      else plantTransition = null;
      return;
    }
    target.scale.setScalar(SWAP_SETTLE_START_SCALE);
    const entry = { group: target, elapsed: 0, duration: SWAP_SETTLE_DURATION };
    if (kind === 'lamp') lampTransition = entry;
    else plantTransition = entry;
  }

  function stepSwapSettle(entry, dt, reducedMotion) {
    if (!entry) return null;
    if (reducedMotion) {
      entry.group.scale.setScalar(1);
      return null;
    }
    entry.elapsed += dt || 0;
    const u = Math.min(1, entry.elapsed / entry.duration);
    const eased = 1 - Math.pow(1 - u, 3);
    entry.group.scale.setScalar(SWAP_SETTLE_START_SCALE + (1 - SWAP_SETTLE_START_SCALE) * eased);
    if (u >= 1) {
      entry.group.scale.setScalar(1);
      return null;
    }
    return entry;
  }

  // Idle prewarm of alternative window textures & lamp/plant variants so taps swap instantly.
  const prewarmCamera = new THREE.PerspectiveCamera(32, 1, 0.08, 60);
  /** @type {Array<{ type: 'window'|'lamp'|'plant'|'compile-plant', id: string }>} */
  let prewarmTasks = [];
  let prewarmStarted = false;
  let prewarmScheduled = false;
  let prewarmTimer = 0;
  let prewarmIdleHandle = null;
  let prewarmIdleKind = null;

  function precompileRoot(root) {
    if (!root || disposed) return;
    try {
      // Compiles shaders against the live scene's lights without adding the variant to the scene
      renderer.compile(root, prewarmCamera, scene);
    } catch (err) {
      console.warn('[environment] Precompile failed:', err);
    }
    root.traverse((obj) => {
      if (!obj.isMesh && !obj.isInstancedMesh && !obj.isSprite && !obj.isPoints && !obj.isLine) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (!mat) continue;
        for (const key of Object.keys(mat)) {
          const value = mat[key];
          if (value && value.isTexture && value.image) {
            try {
              renderer.initTexture(value);
            } catch {
              // ignore upload errors; texture will upload on first visible render
            }
          }
        }
      }
    });
  }

  function executePrewarmTask(task) {
    if (task.type === 'window') {
      if (windowTexCache.has(task.id)) return;
      const preset = getWindowPreset(task.id);
      swapLoader.load(
        preset.image,
        (tex) => {
          if (disposed || windowTexCache.has(preset.id)) {
            tex.dispose();
            return;
          }
          tex.colorSpace = THREE.SRGBColorSpace;
          tex.anisotropy = maxAniso;
          windowTexCache.set(preset.id, tex);
          try {
            renderer.initTexture(tex);
          } catch {
            // ignore upload errors; texture will upload on first visible render
          }
        },
        undefined,
        () => {
          // Ignore prewarm load failure; tapping the card retries via setWindowTheme.
        },
      );
      return;
    }

    if (task.type === 'lamp') {
      let lamp = lampCache.get(task.id);
      if (!lamp) {
        lamp = createLamp(task.id, { maxAniso, shadowTex, booksTopY });
        lampCache.set(task.id, lamp);
      }
      precompileRoot(lamp.group);
      return;
    }

    if (task.type === 'plant') {
      let plant = plantCache.get(task.id);
      if (!plant) {
        plant = createPlant(task.id, {
          maxAniso,
          loadingManager: undefined,
          uWindTime,
          showHanging: hangingVisible,
        });
        plantCache.set(task.id, plant);
        if (typeof plant.readyPromise?.then === 'function') {
          plant.readyPromise
            .then(() => {
              if (disposed || plantCache.get(task.id) !== plant) return;
              prewarmTasks.push({ type: 'compile-plant', id: task.id });
              schedulePrewarmIdle(0);
            })
            .catch(() => {});
        }
      }
      precompileRoot(plant.group);
      if (plant.hangGroup) precompileRoot(plant.hangGroup);
      return;
    }

    if (task.type === 'compile-plant') {
      const plant = plantCache.get(task.id);
      if (!plant) return;
      precompileRoot(plant.group);
      if (plant.hangGroup) precompileRoot(plant.hangGroup);
    }
  }

  function requestPrewarmSlice() {
    if (disposed) {
      prewarmScheduled = false;
      return;
    }
    if (document.hidden) {
      prewarmTimer = window.setTimeout(() => {
        prewarmTimer = 0;
        requestPrewarmSlice();
      }, 1500);
      return;
    }
    if (typeof window.requestIdleCallback === 'function') {
      prewarmIdleKind = 'idle';
      prewarmIdleHandle = window.requestIdleCallback(runPrewarmSlice, { timeout: 1000 });
    } else {
      prewarmIdleKind = 'timeout';
      prewarmIdleHandle = window.setTimeout(() => runPrewarmSlice(), 90);
    }
  }

  function schedulePrewarmIdle(delay = 0) {
    if (disposed || prewarmScheduled || !prewarmTasks.length) return;
    prewarmScheduled = true;
    if (delay > 0) {
      prewarmTimer = window.setTimeout(() => {
        prewarmTimer = 0;
        requestPrewarmSlice();
      }, delay);
      return;
    }
    requestPrewarmSlice();
  }

  function runPrewarmSlice() {
    prewarmIdleHandle = null;
    prewarmIdleKind = null;
    prewarmScheduled = false;
    if (disposed) return;
    const task = prewarmTasks.shift();
    if (!task) return;
    try {
      executePrewarmTask(task);
    } catch (err) {
      console.warn('[environment] Prewarm task failed:', task.type, task.id, err);
    }
    if (prewarmTasks.length) schedulePrewarmIdle(140);
  }

  function cancelPrewarm() {
    prewarmTasks = [];
    if (prewarmTimer) {
      clearTimeout(prewarmTimer);
      prewarmTimer = 0;
    }
    if (prewarmIdleHandle !== null && prewarmIdleHandle !== undefined) {
      if (prewarmIdleKind === 'idle') window.cancelIdleCallback?.(prewarmIdleHandle);
      else clearTimeout(prewarmIdleHandle);
      prewarmIdleHandle = null;
    }
    prewarmIdleKind = null;
    prewarmScheduled = false;
  }

  /**
   * Begin progressive idle prewarming after boot.
   * @param {{ tier?: 'low'|'med'|'high' }} [options]
   */
  function startPrewarm({ tier } = {}) {
    if (prewarmStarted || disposed) return;
    prewarmStarted = true;
    const level = tier || document.documentElement?.dataset?.tier || 'high';
    const allowVariantPrewarm = level !== 'low';
    const tasks = [];
    for (const preset of WINDOW_PRESETS) {
      if (!windowTexCache.has(preset.id)) tasks.push({ type: 'window', id: preset.id });
    }
    if (allowVariantPrewarm) {
      for (const preset of LAMP_PRESETS) {
        if (!lampCache.has(preset.id)) tasks.push({ type: 'lamp', id: preset.id });
      }
      for (const preset of PLANT_PRESETS) {
        if (!plantCache.has(preset.id)) tasks.push({ type: 'plant', id: preset.id });
      }
    }
    if (!tasks.length) return;
    prewarmTasks = tasks;
    schedulePrewarmIdle(1400);
  }

  const shadowTex = createContactShadowTex();
  const plaster = createPlasterTextures(maxAniso);

  // Light oak PBR maps (CC0 Poly Haven oak_veneer_01, rotated horizontally along X)
  const oakDiff = cfgTex(loader.load('/assets/wood/light_oak_diff_1k.jpg'), 2.2, 4.6, maxAniso, true, Math.PI / 2);
  const oakNor = cfgTex(loader.load('/assets/wood/light_oak_nor_gl_1k.jpg'), 2.2, 4.6, maxAniso, false, Math.PI / 2);
  const oakRough = cfgTex(loader.load('/assets/wood/light_oak_rough_1k.jpg'), 2.2, 4.6, maxAniso, false, Math.PI / 2);
  const oakAo = cfgTex(loader.load('/assets/wood/light_oak_ao_1k.jpg'), 2.2, 4.6, maxAniso, false, Math.PI / 2);

  // Outdoor window plate texture cache (boot texture loads through LoadingManager)
  /** @type {Map<string, THREE.Texture>} */
  const windowTexCache = new Map();
  const initialOutdoorTex = loader.load(initialWindowPreset.image);
  initialOutdoorTex.colorSpace = THREE.SRGBColorSpace;
  initialOutdoorTex.anisotropy = maxAniso;
  windowTexCache.set(initialWindowPreset.id, initialOutdoorTex);

  // ---- 1) Light Oak Windowsill Desk (top strictly at y = 0) ----
  const deskW = 14.0;
  const deskD = 4.2;
  const deskT = 0.24;
  const deskFrontZ = 1.92;
  const deskCenterZ = deskFrontZ - deskD / 2; // -0.18

  const deskGeo = new RoundedBoxGeometry(deskW, deskT, deskD, 4, 0.032);
  if (deskGeo.attributes.uv && !deskGeo.attributes.uv1) {
    deskGeo.setAttribute('uv1', deskGeo.attributes.uv.clone());
  }
  const deskMat = new THREE.MeshPhysicalMaterial({
    color: 0xe8caa4, // rich warm honey-oak satin depth (no chalky wash or cool lavender reflection)
    map: oakDiff,
    normalMap: oakNor,
    normalScale: new THREE.Vector2(0.48, 0.48),
    roughnessMap: oakRough,
    roughness: 0.64,
    metalness: 0.0,
    aoMap: oakAo,
    aoMapIntensity: 0.78,
    clearcoat: 0.05,
    clearcoatRoughness: 0.52,
    envMapIntensity: 0.30,
  });
  const desk = new THREE.Mesh(deskGeo, deskMat);
  desk.name = 'lightOakDesk';
  desk.position.set(0, -deskT / 2, deskCenterZ);
  desk.receiveShadow = true;
  desk.castShadow = true;
  group.add(desk);

  // Under-desk oak apron split around the open cupboard bay (x in [-2.30, +2.30], y in [-2.60, -0.25])
  const drawerDiff = cfgTex(oakDiff.clone(), 2.0, 1.5, maxAniso, true, 0);
  drawerDiff.needsUpdate = true;
  const drawerMat = new THREE.MeshStandardMaterial({
    color: 0xd4bc9c,
    map: drawerDiff,
    normalMap: oakNor,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.68,
    metalness: 0.0,
  });
  const apronZ = deskFrontZ - 0.14;
  const bayHalfW = 2.30;
  const apronH = 2.36; // y = -0.24 down to -2.60
  const apronY = -deskT - apronH / 2;
  const wingW = (deskW - bayHalfW * 2) / 2; // 4.70 each wing
  const leftApron = new THREE.Mesh(new THREE.BoxGeometry(wingW, apronH, 0.18), drawerMat);
  leftApron.name = 'deskApronLeft';
  leftApron.position.set(-(bayHalfW + wingW / 2), apronY, apronZ);
  leftApron.receiveShadow = true;
  const rightApron = new THREE.Mesh(new THREE.BoxGeometry(wingW, apronH, 0.18), drawerMat);
  rightApron.name = 'deskApronRight';
  rightApron.position.set(bayHalfW + wingW / 2, apronY, apronZ);
  rightApron.receiveShadow = true;
  group.add(leftApron, rightApron);

  // Clean horizontal desk seams matching left and right apron wings (no geometry through cupboard bay)
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.9 });
  const leftSeamGeo = new THREE.BoxGeometry(wingW, 0.024, 0.03);
  leftSeamGeo.translate(-(bayHalfW + wingW / 2), -deskT - 0.015, apronZ + 0.09);
  const rightSeamGeo = new THREE.BoxGeometry(wingW, 0.024, 0.03);
  rightSeamGeo.translate(bayHalfW + wingW / 2, -deskT - 0.015, apronZ + 0.09);
  const drawerSeams = new THREE.Mesh(mergeStaticGeos([leftSeamGeo, rightSeamGeo]), seamMat);
  group.add(drawerSeams);

  // ---- 2) Recessed White Window Frame + Right Cream Plaster Wall ----
  const wallZ = -1.78;
  const whiteFrameMat = new THREE.MeshStandardMaterial({
    color: 0xf0ede6,
    roughness: 0.56,
    metalness: 0.0,
    envMapIntensity: 0.48,
  });
  const gasketMat = new THREE.MeshStandardMaterial({
    color: 0x2e2e30,
    roughness: 0.72,
    metalness: 0.1,
  });
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: plaster.colorMap,
    roughnessMap: plaster.roughnessMap,
    roughness: 0.94,
    metalness: 0.0,
    envMapIntensity: 0.28,
  });

  // Window opening bounds: left of x = +0.58 so portrait & landscape both frame it naturally
  const winRightX = 0.56;
  const winLeftX = -7.6;
  const winSillY = 0.28;
  const winTopY = 5.4;

  // White window frame pieces merged into 1 draw call (sill + jamb + sash + casements + mullion)
  const jambH = winTopY - winSillY + 0.8;
  const jambCenterY = (winTopY + winSillY) / 2;

  const sillGeo = new RoundedBoxGeometry(winRightX - winLeftX + 0.8, 0.34, 0.82, 2, 0.02);
  sillGeo.translate((winRightX + winLeftX) / 2, 0.15, wallZ + 0.15);
  const rightJambGeo = new THREE.BoxGeometry(0.46, jambH, 0.62);
  rightJambGeo.translate(winRightX + 0.23, jambCenterY, wallZ - 0.12);
  const rightSashGeo = new THREE.BoxGeometry(0.18, jambH, 0.24);
  rightSashGeo.translate(winRightX - 0.10, jambCenterY, wallZ - 0.32);
  const botCaseGeo = new THREE.BoxGeometry(winRightX - winLeftX, 0.24, 0.28);
  botCaseGeo.translate((winRightX + winLeftX) / 2, winSillY + 0.10, wallZ - 0.30);
  const topCaseGeo = new THREE.BoxGeometry(winRightX - winLeftX + 1.0, 0.55, 0.62);
  topCaseGeo.translate((winRightX + winLeftX) / 2, winTopY + 0.15, wallZ - 0.12);
  const farLeftMullionGeo = new THREE.BoxGeometry(0.22, jambH, 0.24);
  farLeftMullionGeo.translate(-2.95, jambCenterY, wallZ - 0.32);

  const windowFrame = new THREE.Mesh(
    mergeStaticGeos([sillGeo, rightJambGeo, rightSashGeo, botCaseGeo, topCaseGeo, farLeftMullionGeo]),
    whiteFrameMat,
  );
  windowFrame.name = 'windowFrameMerged';
  windowFrame.receiveShadow = true;
  group.add(windowFrame);

  const blackGasket = new THREE.Mesh(new THREE.BoxGeometry(0.085, jambH, 0.16), gasketMat);
  blackGasket.position.set(winRightX + 0.03, jambCenterY, wallZ - 0.30);
  group.add(blackGasket);

  // Right sunlit cream plaster wall column & deep right return wall merged into 1 draw call
  const rightWallW = 10.5;
  const rightWallGeo = new THREE.PlaneGeometry(rightWallW, 12.0);
  rightWallGeo.translate(winRightX + 0.45 + rightWallW / 2, 3.2, wallZ + 0.18);
  const jambReturnGeo = new THREE.PlaneGeometry(0.76, 12.0);
  jambReturnGeo.rotateY(-Math.PI / 2);
  jambReturnGeo.translate(winRightX + 0.46, 3.2, wallZ - 0.20);
  const rightWalls = new THREE.Mesh(mergeStaticGeos([rightWallGeo, jambReturnGeo]), wallMat);
  rightWalls.name = 'rightPlasterWall';
  rightWalls.receiveShadow = true;
  group.add(rightWalls);

  // ---- 3) 2.5D Layered Outdoor Golden-Hour Plate (for parallax) ----
  const outdoorGroup = new THREE.Group();
  outdoorGroup.name = 'outdoorParallaxLayers';

  // Far sky gradient plane (redrawn dynamically when switching window theme)
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 64;
  skyCanvas.height = 256;
  const sCtx = skyCanvas.getContext('2d');
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  function paintSky(stops) {
    const sg = sCtx.createLinearGradient(0, 0, 0, 256);
    sg.addColorStop(0.0, stops[0]);
    sg.addColorStop(0.42, stops[1]);
    sg.addColorStop(0.75, stops[2]);
    sg.addColorStop(1.0, stops[3]);
    sCtx.fillStyle = sg;
    sCtx.fillRect(0, 0, 64, 256);
    skyTex.needsUpdate = true;
  }
  paintSky(initialWindowPreset.skyStops);
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 14),
    new THREE.MeshBasicMaterial({ map: skyTex }),
  );
  skyPlane.position.set(-2.5, 2.5, -7.2);
  outdoorGroup.add(skyPlane);

  // Main photographic plate (2.5D parallax window view)
  const plateGeo = new THREE.PlaneGeometry(13.8, 7.75);
  const plateMat = new THREE.MeshBasicMaterial({
    map: initialOutdoorTex,
    color: new THREE.Color(initialWindowPreset.plateTint),
  });
  const outdoorPlate = new THREE.Mesh(plateGeo, plateMat);
  outdoorPlate.name = 'outdoorGoldenHourPlate';
  outdoorPlate.position.set(-1.6, 1.95, -4.45);
  outdoorGroup.add(outdoorPlate);

  group.add(outdoorGroup);

  function setWindowTheme(id) {
    const preset = getWindowPreset(id);
    currentWindowThemeId = preset.id;
    const reqId = ++windowThemeReqId;
    paintSky(preset.skyStops);
    plateMat.color.setHex(preset.plateTint);

    const cached = windowTexCache.get(preset.id);
    if (cached) {
      plateMat.map = cached;
      plateMat.needsUpdate = true;
      return preset;
    }

    swapLoader.load(
      preset.image,
      (tex) => {
        if (disposed) {
          tex.dispose();
          return;
        }
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.anisotropy = maxAniso;
        windowTexCache.set(preset.id, tex);
        if (reqId === windowThemeReqId) {
          plateMat.map = tex;
          plateMat.needsUpdate = true;
        }
      },
      undefined,
      (err) => {
        console.warn('[environment] Failed to load window theme texture:', preset.image, err);
      },
    );
    return preset;
  }

  // ---- 4) Left Windowsill Plant (swappable via src/env/plants.js) ----
  let hangingVisible = (window.innerWidth / Math.max(1, window.innerHeight)) >= 0.85;
  /** @type {any} */
  let currentPlant = null;

  // Baked contact shadow under plant pot (scaled dynamically to each plant's footprint)
  const potShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.72, depthWrite: false }),
  );
  potShadow.rotation.x = -Math.PI / 2;
  potShadow.position.set(-1.58, 0.002, -0.26);
  group.add(potShadow);

  function setPlantStyle(id, { force = false } = {}) {
    const plantId = getPlantPreset(id).id;
    if (!force && currentPlant && currentPlant.id === plantId) return currentPlant.id;
    if (currentPlant) {
      if (plantTransition) {
        plantTransition.group?.scale?.setScalar?.(1);
        plantTransition = null;
      }
      currentPlant.group?.scale?.setScalar?.(1);
      currentPlant.hangGroup?.removeFromParent?.();
      currentPlant.group?.removeFromParent?.();
      currentPlant = null;
    }
    let plant = plantCache.get(plantId);
    if (!plant) {
      plant = createPlant(plantId, {
        maxAniso,
        loadingManager,
        uWindTime,
        showHanging: hangingVisible,
      });
      plantCache.set(plantId, plant);
    }
    plant.group.position.set(-1.68, 0, -0.32);
    group.add(plant.group);
    if (plant.hangGroup) group.add(plant.hangGroup);
    plant.setHangingVisible?.(hangingVisible);
    const sx = plant.shadowScale?.x ?? 1.55;
    const sz = plant.shadowScale?.z ?? 1.45;
    potShadow.scale.set(sx, sz, 1);
    currentPlant = plant;
    if (force) {
      plantTransition = null;
      plant.group.scale.setScalar(1);
    } else {
      beginSwapSettle(plant.group, 'plant');
    }
    return plant.id;
  }
  setPlantStyle(initialRoom.plantStyle ?? ROOM_DEFAULTS.plantStyle, { force: true });

  // ---- 5) Right: Two Linen Hardcover Coffee-Table Books + Cozy Desk Lamp ----
  const booksGroup = new THREE.Group();
  booksGroup.name = 'stackedBooks';

  const pagesTex = createBookPagesTexture(maxAniso);
  const clothBottom = createBookClothTextures('#c8b9a3', 7011, maxAniso);
  const clothTop = createBookClothTextures('#ece5d8', 7022, maxAniso);

  const coverMatBottom = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: clothBottom.map,
    bumpMap: clothBottom.bumpMap,
    bumpScale: 0.006,
    roughness: 0.93,
    metalness: 0.0,
  });
  const coverMatTop = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: clothTop.map,
    bumpMap: clothTop.bumpMap,
    bumpScale: 0.006,
    roughness: 0.92,
    metalness: 0.0,
  });
  const pagesMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pagesTex,
    roughness: 0.96,
    metalness: 0.0,
  });
  const ribbonMat = new THREE.MeshStandardMaterial({
    color: 0x9aa494,
    roughness: 0.78,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });

  const makeBook = (bw, bh, bd, coverMat, addRibbon = false) => {
    const b = new THREE.Group();
    const coverT = 0.024;
    const topGeo = new RoundedBoxGeometry(bw, coverT, bd, 3, 0.007);
    topGeo.translate(0, bh - coverT / 2, 0);
    const botGeo = new RoundedBoxGeometry(bw, coverT, bd, 3, 0.007);
    botGeo.translate(0, coverT / 2, 0);
    const spineGeo = new RoundedBoxGeometry(bw, bh, coverT * 1.6, 3, 0.011);
    spineGeo.translate(0, bh / 2, -bd / 2 + coverT * 0.65);
    const cover = new THREE.Mesh(mergeStaticGeos([botGeo, topGeo, spineGeo]), coverMat);
    cover.castShadow = true;
    cover.receiveShadow = true;

    // Slightly inset smooth cream page block
    const pagesW = bw - 0.055;
    const pagesH = bh - coverT * 1.92;
    const pagesD = bd - 0.065;
    const pages = new THREE.Mesh(new RoundedBoxGeometry(pagesW, pagesH, pagesD, 2, 0.005), pagesMat);
    pages.position.set(0.004, bh / 2, 0.018);
    pages.castShadow = true;
    pages.receiveShadow = true;
    b.add(cover, pages);

    // Subtle woven sage-linen bookmark ribbon peeking gently out of the front edge
    if (addRibbon) {
      const rCurve = new THREE.CatmullRomCurve3([
        new THREE.Vector3(bw * 0.24, bh * 0.44, pagesD * 0.48),
        new THREE.Vector3(bw * 0.25, bh * 0.34, bd * 0.51),
        new THREE.Vector3(bw * 0.26, 0.08, bd * 0.545),
        new THREE.Vector3(bw * 0.27, 0.012, bd * 0.56),
      ]);
      const rGeo = new THREE.TubeGeometry(rCurve, 14, 0.014, 4, false);
      rGeo.scale(1.6, 1.0, 0.35);
      const ribbon = new THREE.Mesh(rGeo, ribbonMat);
      ribbon.castShadow = true;
      b.add(ribbon);
    }
    return b;
  };

  const bottomBook = makeBook(1.48, 0.21, 1.08, coverMatBottom, false);
  bottomBook.position.set(0, 0, 0);
  bottomBook.rotation.y = -0.18;
  booksGroup.add(bottomBook);

  const topBook = makeBook(1.30, 0.19, 0.98, coverMatTop, true);
  topBook.position.set(-0.04, 0.21, -0.02);
  topBook.rotation.y = -0.08;
  booksGroup.add(topBook);

  // Subtle contact AO shadow directly between bottom and top book
  const midBookShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 1.08),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.68, depthWrite: false }),
  );
  midBookShadow.rotation.x = -Math.PI / 2;
  midBookShadow.position.set(-0.02, 0.212, -0.01);
  booksGroup.add(midBookShadow);

  const booksPos = new THREE.Vector3(2.05, 0, -0.78);
  booksGroup.position.copy(booksPos);
  group.add(booksGroup);

  const booksShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.15, 1.65),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.84, depthWrite: false }),
  );
  booksShadow.rotation.x = -Math.PI / 2;
  booksShadow.position.set(booksPos.x + 0.08, 0.002, booksPos.z + 0.04);
  booksShadow.rotation.z = -0.15;
  group.add(booksShadow);

  // Dynamic cozy desk lamp sitting squarely on top book (y = 0.40)
  const booksTopY = 0.40;
  const lanternWorldPos = new THREE.Vector3(booksPos.x + 0.05, booksTopY, booksPos.z - 0.02);
  const lanternLightPos = new THREE.Vector3(lanternWorldPos.x, lanternWorldPos.y + 0.46, lanternWorldPos.z);

  const lanternShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.45, depthWrite: false }),
  );
  lanternShadow.rotation.x = -Math.PI / 2;
  lanternShadow.position.set(lanternWorldPos.x, booksTopY + 0.002, lanternWorldPos.z);
  group.add(lanternShadow);

  /** @type {any} */
  let currentLamp = null;

  function getLampConfig() {
    if (!currentLamp) return null;
    return {
      id: currentLamp.id,
      lightOffset: currentLamp.lightOffset,
      lightColor: currentLamp.lightColor,
      pointIntensity: currentLamp.pointIntensity,
      spotIntensity: currentLamp.spotIntensity,
      spotColor: currentLamp.spotColor,
      useLatticeMap: currentLamp.useLatticeMap,
      glowScale: currentLamp.glowScale,
      shadowScale: currentLamp.shadowScale,
      booksPos,
      booksTopY,
      worldLightPos: lanternLightPos.clone(),
    };
  }

  function setLampStyle(id, { force = false } = {}) {
    const lampId = getLampPreset(id).id;
    if (!force && currentLamp && currentLamp.id === lampId) return getLampConfig();
    if (currentLamp) {
      if (lampTransition) {
        lampTransition.group?.scale?.setScalar?.(1);
        lampTransition = null;
      }
      currentLamp.group?.scale?.setScalar?.(1);
      currentLamp.group?.removeFromParent?.();
      currentLamp = null;
    }
    let lamp = lampCache.get(lampId);
    if (!lamp) {
      lamp = createLamp(lampId, { maxAniso, shadowTex, booksTopY });
      lampCache.set(lampId, lamp);
    }
    lamp.group.position.copy(lanternWorldPos);
    group.add(lamp.group);
    const shScale = lamp.shadowScale ?? 0.95;
    lanternShadow.scale.set(shScale, shScale, 1);
    lanternLightPos.set(
      lanternWorldPos.x + (lamp.lightOffset?.x ?? 0),
      lanternWorldPos.y + (lamp.lightOffset?.y ?? 0.46),
      lanternWorldPos.z + (lamp.lightOffset?.z ?? 0),
    );
    currentLamp = lamp;
    if (force) {
      lampTransition = null;
      lamp.group.scale.setScalar(1);
    } else {
      beginSwapSettle(lamp.group, 'lamp');
    }
    return getLampConfig();
  }
  setLampStyle(initialRoom.lampStyle ?? ROOM_DEFAULTS.lampStyle, { force: true });

  // ---- 6) Sill Props: Extra Cream Paper Sheet & Yellow Pencil (active A5 sheet managed by animation.js) ----
  const extraPaperTex = createPastelNoteTexture('#f5ede0', 404);
  const extraPaperGeo = createCurledNoteGeometry(0.68, 0.90, -1, 0.008);
  const extraPaperMat = new THREE.MeshStandardMaterial({
    map: extraPaperTex,
    roughness: 0.92,
    metalness: 0.0,
    side: THREE.DoubleSide,
  });
  const extraPaper = new THREE.Mesh(extraPaperGeo, extraPaperMat);
  extraPaper.name = 'sillSparePaper';
  extraPaper.position.set(-1.06, 0.006, 1.02);
  extraPaper.rotation.y = 0.28;
  extraPaper.castShadow = true;
  extraPaper.receiveShadow = true;
  group.add(extraPaper);

  const extraPaperShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.84, 1.06),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.44, depthWrite: false }),
  );
  extraPaperShadow.rotation.set(-Math.PI / 2, 0, 0.28);
  extraPaperShadow.position.set(-1.03, 0.0015, 1.05);
  group.add(extraPaperShadow);

  // Yellow wooden pencil with brass ferrule & pink eraser (clickable to write!)
  // Positioned forward of lidRestSpot so the unscrewed lid rests on clear wood with zero clipping.
  const pencil = createYellowPencilProp(shadowTex);
  pencil.group.position.set(1.42, 0.036 * 0.88, 1.18);
  pencil.group.rotation.y = 0.25;
  pencil.shadow.position.set(1.45, 0.0018, 1.21);
  pencil.shadow.rotation.y = 0.25;
  group.add(pencil.shadow, pencil.group);

  scene.add(group);

  // Under-desk yearly archive cupboard with hinged doors & rolling turntable
  const cupboard = createCupboard(scene, renderer, {
    maxAniso,
    oakTextures: { diff: oakDiff, nor: oakNor, rough: oakRough },
  });

  // Parallax, lamp/plant animation & wind update
  let elapsed = 0;
  function update(dt, pointerX = 0, pointerY = 0, flicker = 1.0, reducedMotion = false) {
    if (!reducedMotion && dt) {
      elapsed += dt;
      uWindTime.value = elapsed;
      // Subtle 2.5D parallax on outdoor window plate
      outdoorPlate.position.x = -1.6 - pointerX * 0.22;
      outdoorPlate.position.y = 1.95 - pointerY * 0.14;
    }
    lampTransition = stepSwapSettle(lampTransition, dt, reducedMotion);
    plantTransition = stepSwapSettle(plantTransition, dt, reducedMotion);
    currentLamp?.update?.(dt, flicker, reducedMotion);
    currentPlant?.update?.(dt, reducedMotion);
    cupboard?.update?.(dt, reducedMotion);
  }

  function dispose() {
    disposed = true;
    cancelPrewarm();
    lampTransition = null;
    plantTransition = null;
    if (currentLamp) {
      currentLamp.group?.removeFromParent?.();
      currentLamp = null;
    }
    if (currentPlant) {
      currentPlant.hangGroup?.removeFromParent?.();
      currentPlant.group?.removeFromParent?.();
      currentPlant = null;
    }
    for (const lamp of lampCache.values()) {
      lamp.group?.removeFromParent?.();
      lamp.dispose?.();
    }
    lampCache.clear();
    for (const plant of plantCache.values()) {
      plant.hangGroup?.removeFromParent?.();
      plant.group?.removeFromParent?.();
      plant.dispose?.();
    }
    plantCache.clear();
    cupboard?.dispose?.();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose?.();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          m?.dispose?.();
        }
      }
    });
    for (const tex of windowTexCache.values()) tex?.dispose?.();
    windowTexCache.clear();
    [
      shadowTex, plaster.colorMap, plaster.roughnessMap,
      oakDiff, oakNor, oakRough, oakAo, drawerDiff,
      skyTex, pagesTex, clothBottom.map, clothBottom.bumpMap,
      clothTop.map, clothTop.bumpMap, pencil.cedarTex, extraPaperTex,
    ].forEach((t) => t?.dispose?.());
    group.removeFromParent();
  }

  return {
    group,
    desk,
    pencil: pencil.group,
    sparePaper: extraPaper,
    cupboard,
    get lantern() {
      return currentLamp?.group ?? null;
    },
    getWindowTheme: () => currentWindowThemeId,
    getLampStyle: () => currentLamp?.id ?? ROOM_DEFAULTS.lampStyle,
    getPlantStyle: () => currentPlant?.id ?? ROOM_DEFAULTS.plantStyle,
    getLampConfig,
    setWindowTheme,
    setLampStyle,
    setPlantStyle,
    startPrewarm,
    isTransitioning: () => Boolean(lampTransition || plantTransition),
    setSparePaperVisible(visible) {
      const v = Boolean(visible);
      extraPaper.visible = v;
      extraPaperShadow.visible = v;
    },
    setHangingPlantVisible(visible) {
      hangingVisible = Boolean(visible);
      currentPlant?.setHangingVisible?.(hangingVisible);
    },
    lanternLightPos,
    lidRestSpot: new THREE.Vector3(1.42, 0, 0.22),
    update,
    dispose,
  };
}
