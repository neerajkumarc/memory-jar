import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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

/** Fine horizontal page-edge striations for stacked cream hardcover books */
function createBookPagesTexture(maxAniso) {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const rng = mulberry32(6619);

  ctx.fillStyle = '#e7dfd1';
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 2) {
    const shade = 202 + Math.floor(rng() * 38);
    ctx.fillStyle = `rgb(${shade},${shade - 8},${shade - 20})`;
    ctx.fillRect(0, y, w, 1);
  }
  // Subtle cream gutter shadow top and bottom
  const g = ctx.createLinearGradient(0, 0, 0, h);
  g.addColorStop(0, 'rgba(92,76,58,0.28)');
  g.addColorStop(0.12, 'rgba(0,0,0,0)');
  g.addColorStop(0.88, 'rgba(0,0,0,0)');
  g.addColorStop(1, 'rgba(92,76,58,0.24)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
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

  // Hexagonal yellow-ochre lacquer barrel matching Image 2
  const bodyGeo = new THREE.CylinderGeometry(r, r, bodyLen, 6);
  bodyGeo.rotateZ(Math.PI / 2);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0xd6a64d,
    roughness: 0.40,
    metalness: 0.04,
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
    color: 0xc9a85d,
    roughness: 0.28,
    metalness: 0.90,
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
    color: 0xdb969c,
    roughness: 0.92,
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
 */
export function createEnvironment(scene, renderer, loadingManager) {
  const group = new THREE.Group();
  group.name = 'windowsillEnvironment';

  const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() ?? 4;
  const loader = new THREE.TextureLoader(loadingManager);
  const uWindTime = { value: 0 };

  const shadowTex = createContactShadowTex();
  const plaster = createPlasterTextures(maxAniso);

  // Light oak PBR maps (CC0 Poly Haven oak_veneer_01, rotated horizontally along X)
  const oakDiff = cfgTex(loader.load('/assets/wood/light_oak_diff_1k.jpg'), 2.2, 4.6, maxAniso, true, Math.PI / 2);
  const oakNor = cfgTex(loader.load('/assets/wood/light_oak_nor_gl_1k.jpg'), 2.2, 4.6, maxAniso, false, Math.PI / 2);
  const oakRough = cfgTex(loader.load('/assets/wood/light_oak_rough_1k.jpg'), 2.2, 4.6, maxAniso, false, Math.PI / 2);
  const oakAo = cfgTex(loader.load('/assets/wood/light_oak_ao_1k.jpg'), 2.2, 4.6, maxAniso, false, Math.PI / 2);

  // Outdoor golden-hour window plate (2.5D parallax layer)
  const outdoorTex = loader.load('/assets/env/outdoor_golden_hour.jpg');
  outdoorTex.colorSpace = THREE.SRGBColorSpace;
  outdoorTex.anisotropy = maxAniso;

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
    color: 0xf4e3cc, // warm sunlit light oak satin tint
    map: oakDiff,
    normalMap: oakNor,
    normalScale: new THREE.Vector2(0.52, 0.52),
    roughnessMap: oakRough,
    roughness: 0.62,
    metalness: 0.0,
    aoMap: oakAo,
    aoMapIntensity: 0.55,
    clearcoat: 0.14,
    clearcoatRoughness: 0.42,
    envMapIntensity: 0.65,
  });
  const desk = new THREE.Mesh(deskGeo, deskMat);
  desk.name = 'lightOakDesk';
  desk.position.set(0, -deskT / 2, deskCenterZ);
  desk.receiveShadow = true;
  desk.castShadow = true;
  group.add(desk);

  // Under-desk oak apron / drawer face + thin vertical seam + matte black knob
  const drawerDiff = cfgTex(oakDiff.clone(), 2.0, 1.5, maxAniso, true, 0);
  drawerDiff.needsUpdate = true;
  const drawerMat = new THREE.MeshStandardMaterial({
    color: 0xdcc3a4,
    map: drawerDiff,
    normalMap: oakNor,
    normalScale: new THREE.Vector2(0.35, 0.35),
    roughness: 0.72,
    metalness: 0.0,
  });
  const apronZ = deskFrontZ - 0.14;
  const apron = new THREE.Mesh(new THREE.BoxGeometry(deskW, 2.2, 0.18), drawerMat);
  apron.name = 'deskApron';
  apron.position.set(0, -deskT - 1.1, apronZ);
  apron.receiveShadow = true;
  group.add(apron);

  // Recessed drawer face panel on right front (merged into 1 draw call)
  const seamMat = new THREE.MeshStandardMaterial({ color: 0x5c4632, roughness: 0.9 });
  const leftSeamGeo = new THREE.BoxGeometry(0.022, 1.85, 0.03);
  leftSeamGeo.translate(0.38, -deskT - 0.92, apronZ + 0.09);
  const topSeamGeo = new THREE.BoxGeometry(deskW, 0.024, 0.03);
  topSeamGeo.translate(0, -deskT - 0.015, apronZ + 0.09);
  const drawerSeams = new THREE.Mesh(mergeStaticGeos([leftSeamGeo, topSeamGeo]), seamMat);
  group.add(drawerSeams);

  // Small matte-black drawer knob/handle peeking at lower right
  const knobGeo = new RoundedBoxGeometry(0.11, 0.16, 0.09, 2, 0.02);
  const knobMat = new THREE.MeshStandardMaterial({ color: 0x201f1e, roughness: 0.42, metalness: 0.35 });
  const knob = new THREE.Mesh(knobGeo, knobMat);
  knob.name = 'drawerKnob';
  knob.position.set(0.82, -deskT - 0.44, apronZ + 0.13);
  knob.castShadow = true;
  group.add(knob);

  // ---- 2) Recessed White Window Frame + Right Cream Plaster Wall ----
  const wallZ = -1.78;
  const whiteFrameMat = new THREE.MeshStandardMaterial({
    color: 0xf1eee8,
    roughness: 0.62,
    metalness: 0.0,
    envMapIntensity: 0.55,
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
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.35,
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

  // Far warm blue-to-peach sky gradient plane
  const skyCanvas = document.createElement('canvas');
  skyCanvas.width = 64;
  skyCanvas.height = 256;
  const sCtx = skyCanvas.getContext('2d');
  const sg = sCtx.createLinearGradient(0, 0, 0, 256);
  sg.addColorStop(0.0, '#c8d6e6');
  sg.addColorStop(0.42, '#f0dfd1');
  sg.addColorStop(0.75, '#f6cca5');
  sg.addColorStop(1.0, '#e8b992');
  sCtx.fillStyle = sg;
  sCtx.fillRect(0, 0, 64, 256);
  const skyTex = new THREE.CanvasTexture(skyCanvas);
  skyTex.colorSpace = THREE.SRGBColorSpace;
  const skyPlane = new THREE.Mesh(
    new THREE.PlaneGeometry(24, 14),
    new THREE.MeshBasicMaterial({ map: skyTex }),
  );
  skyPlane.position.set(-2.5, 2.5, -7.2);
  outdoorGroup.add(skyPlane);

  // Main photographic plate (bare branches, soft rooftops, pale blue -> peach golden hour)
  const plateGeo = new THREE.PlaneGeometry(13.8, 7.75);
  const plateMat = new THREE.MeshBasicMaterial({
    map: outdoorTex,
    color: new THREE.Color(0xfff6ec),
  });
  const outdoorPlate = new THREE.Mesh(plateGeo, plateMat);
  outdoorPlate.name = 'outdoorGoldenHourPlate';
  outdoorPlate.position.set(-1.6, 1.95, -4.45);
  outdoorGroup.add(outdoorPlate);

  group.add(outdoorGroup);

  // ---- 4) Left Trailing Pothos Plant in Speckled White Ceramic Pot ----
  const pothosGroup = new THREE.Group();
  pothosGroup.name = 'pothosPlantLeft';

  const potTex = createSpeckledPotTextures(maxAniso);
  const potProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.42, 0.0),
    new THREE.Vector2(0.49, 0.08),
    new THREE.Vector2(0.58, 0.62),
    new THREE.Vector2(0.62, 1.05),
    new THREE.Vector2(0.63, 1.15),
    new THREE.Vector2(0.59, 1.18),
    new THREE.Vector2(0.54, 1.12),
    new THREE.Vector2(0.50, 0.92),
    new THREE.Vector2(0.0, 0.92),
  ];
  const potGeo = new THREE.LatheGeometry(potProfile, 48);
  const potMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: potTex.colorMap,
    roughnessMap: potTex.roughnessMap,
    roughness: 0.86,
    metalness: 0.0,
  });
  const pot = new THREE.Mesh(potGeo, potMat);
  pot.castShadow = true;
  pot.receiveShadow = true;
  pothosGroup.add(pot);

  // Dark textured potting soil disk
  const soil = new THREE.Mesh(
    new THREE.CircleGeometry(0.52, 32),
    new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 0.98 }),
  );
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 1.02;
  pothosGroup.add(soil);

  // Real CC0 Poly Haven potted_plant_02 foliage (photographic heart-shaped veined leaves!)
  // We keep our speckled white ceramic pot (hiding only the GLTF's terracotta pot).
  const gltfLoader = new GLTFLoader(loadingManager);
  const foliageRoot = new THREE.Group();
  foliageRoot.name = 'polyhavenPlantFoliage';
  pothosGroup.add(foliageRoot);

  const hangGroup = new THREE.Group();
  hangGroup.name = 'hangingLeavesRight';
  hangGroup.visible = (window.innerWidth / Math.max(1, window.innerHeight)) >= 0.85;
  group.add(hangGroup);

  /** @type {THREE.Object3D[]} */
  const animatedLeafGroups = [];

  gltfLoader.load(
    '/assets/models/potted_plant_02/potted_plant_02_1k.gltf',
    (gltf) => {
      let leavesMesh = null;
      gltf.scene.traverse((child) => {
        if (child.name === 'potted_plant_02_pot' || child.name === 'potted_plant_02_dirt') {
          child.visible = false;
        }
        if (child.name === 'potted_plant_02_leaves') {
          leavesMesh = child;
        }
        if (child.isMesh) {
          child.castShadow = true;
          child.receiveShadow = true;
          const mats = Array.isArray(child.material) ? child.material : [child.material];
          for (const m of mats) {
            if (!m) continue;
            if (m.name?.includes('leaves')) {
              m.side = THREE.DoubleSide;
              m.roughness = Math.max(0.42, m.roughness ?? 0.5);
              if (m.map) m.map.anisotropy = maxAniso;
              if (m.normalMap) m.normalMap.anisotropy = maxAniso;
              m.onBeforeCompile = (shader) => {
                shader.uniforms.uWindTime = uWindTime;
                shader.vertexShader = shader.vertexShader
                  .replace(
                    '#include <common>',
                    `#include <common>
                     uniform float uWindTime;`,
                  )
                  .replace(
                    '#include <begin_vertex>',
                    `#include <begin_vertex>
                     float hWeight = smoothstep(0.02, 0.48, position.y);
                     float phase = position.x * 5.2 + position.z * 4.8 + position.y * 2.5;
                     transformed.x += sin(uWindTime * 1.1 + phase) * 0.011 * hWeight;
                     transformed.z += cos(uWindTime * 0.9 + phase * 1.2) * 0.008 * hWeight;`,
                  );
              };
              m.customProgramCacheKey = () => 'ph-plant-wind-v1';
              m.needsUpdate = true;
            }
          }
        }
      });

      if (leavesMesh) {
        // Clone & seat real Poly Haven foliage cleanly above the speckled ceramic pot rim (zero clipping!)
        const mainPlant = leavesMesh.clone(true);
        mainPlant.position.set(0.06, 1.12, -0.02);
        mainPlant.rotation.set(0, Math.PI * 0.62, 0);
        mainPlant.scale.setScalar(2.35);
        foliageRoot.add(mainPlant);
        animatedLeafGroups.push(mainPlant);

        // Subtle second frond rotated opposite for lush fullness above the rim
        const sidePlant = leavesMesh.clone(true);
        sidePlant.position.set(-0.04, 1.10, 0.04);
        sidePlant.rotation.set(0.06, -Math.PI * 0.35, 0.04);
        sidePlant.scale.setScalar(1.85);
        foliageRoot.add(sidePlant);
        animatedLeafGroups.push(sidePlant);

        // Real leaf cluster accent hanging cleanly in upper-right corner
        const hangClone = leavesMesh.clone(true);
        hangClone.position.set(1.92, 2.96, -0.35);
        hangClone.rotation.set(Math.PI * 0.92, 0.45, -0.38);
        hangClone.scale.setScalar(1.72);
        hangGroup.add(hangClone);
        animatedLeafGroups.push(hangClone);
      }
      // Note: skip GLTF's offset dirt mesh (our pot's fitted soil disk already sits cleanly at y = 1.02).
    },
    undefined,
    (err) => {
      console.error('[environment] Failed to load potted_plant_02 GLTF:', err);
    },
  );

  pothosGroup.position.set(-1.68, 0, -0.32);
  group.add(pothosGroup);

  // Baked contact shadow under pot
  const potShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.55, 1.45),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.72, depthWrite: false }),
  );
  potShadow.rotation.x = -Math.PI / 2;
  potShadow.position.set(-1.58, 0.002, -0.26);
  group.add(potShadow);

  // ---- 5) Right: Two Cream Hardcover Books + Glowing Ceramic Lattice Lantern ----
  const booksGroup = new THREE.Group();
  booksGroup.name = 'stackedBooks';

  const pagesTex = createBookPagesTexture(maxAniso);
  const coverMatBottom = new THREE.MeshStandardMaterial({ color: 0xd9d1c4, roughness: 0.84 });
  const coverMatTop = new THREE.MeshStandardMaterial({ color: 0xe6dfd3, roughness: 0.80 });
  const pagesMat = new THREE.MeshStandardMaterial({ color: 0xd6cab6, map: pagesTex, roughness: 0.92 });

  const makeBook = (bw, bh, bd, coverMat) => {
    const b = new THREE.Group();
    const coverT = 0.024;
    const topGeo = new RoundedBoxGeometry(bw, coverT, bd, 2, 0.006);
    topGeo.translate(0, bh - coverT / 2, 0);
    const botGeo = new RoundedBoxGeometry(bw, coverT, bd, 2, 0.006);
    botGeo.translate(0, coverT / 2, 0);
    const spineGeo = new RoundedBoxGeometry(bw, bh, coverT * 1.4, 2, 0.008);
    spineGeo.translate(0, bh / 2, -bd / 2 + coverT * 0.6);
    const cover = new THREE.Mesh(mergeStaticGeos([botGeo, topGeo, spineGeo]), coverMat);
    cover.castShadow = true;
    cover.receiveShadow = true;
    // Slightly inset page block visible on front & sides
    const pages = new THREE.Mesh(new THREE.BoxGeometry(bw - 0.04, bh - coverT * 1.85, bd - 0.05), pagesMat);
    pages.position.set(0, bh / 2, 0.015);
    pages.receiveShadow = true;
    b.add(cover, pages);
    return b;
  };

  const bottomBook = makeBook(1.48, 0.21, 1.08, coverMatBottom);
  bottomBook.position.set(0, 0, 0);
  bottomBook.rotation.y = -0.18;
  booksGroup.add(bottomBook);

  const topBook = makeBook(1.30, 0.19, 0.98, coverMatTop);
  topBook.position.set(-0.04, 0.21, -0.02);
  topBook.rotation.y = -0.08;
  booksGroup.add(topBook);

  // Subtle contact AO shadow directly between bottom and top book
  const midBookShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 1.08),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.55, depthWrite: false }),
  );
  midBookShadow.rotation.x = -Math.PI / 2;
  midBookShadow.position.set(-0.02, 0.212, -0.01);
  booksGroup.add(midBookShadow);

  const booksPos = new THREE.Vector3(2.05, 0, -0.78);
  booksGroup.position.copy(booksPos);
  group.add(booksGroup);

  const booksShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(2.15, 1.65),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.78, depthWrite: false }),
  );
  booksShadow.rotation.x = -Math.PI / 2;
  booksShadow.position.set(booksPos.x + 0.08, 0.002, booksPos.z + 0.04);
  booksShadow.rotation.y = -0.15;
  group.add(booksShadow);

  // Glowing white ceramic lattice lantern sitting squarely on top book (y = 0.40)
  const lanternGroup = new THREE.Group();
  lanternGroup.name = 'ceramicLatticeLantern';

  const latticeTex = createLanternLatticeTextures(maxAniso);
  const lanternProfile = [
    new THREE.Vector2(0.28, 0.0),
    new THREE.Vector2(0.36, 0.08),
    new THREE.Vector2(0.45, 0.28),
    new THREE.Vector2(0.48, 0.50),
    new THREE.Vector2(0.44, 0.74),
    new THREE.Vector2(0.35, 0.92),
    new THREE.Vector2(0.25, 0.98),
  ];
  const lanternBodyGeo = new THREE.LatheGeometry(lanternProfile, 56);
  const lanternBodyMat = new THREE.MeshStandardMaterial({
    color: 0xd8d0c4,
    map: latticeTex,
    alphaTest: 0.5,
    roughness: 0.62,
    metalness: 0.0,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0xffd28a),
    emissiveIntensity: 0.03,
  });
  const lanternBody = new THREE.Mesh(lanternBodyGeo, lanternBodyMat);
  lanternBody.castShadow = true;
  lanternBody.receiveShadow = true;
  lanternGroup.add(lanternBody);

  // Solid ceramic foot ring & rolled top collar
  const solidCeramicMat = new THREE.MeshStandardMaterial({
    color: 0xe2dbd0,
    roughness: 0.58,
    metalness: 0.0,
  });
  const baseRingGeo = new THREE.CylinderGeometry(0.32, 0.30, 0.055, 36);
  baseRingGeo.translate(0, 0.025, 0);
  const topRingGeo = new THREE.TorusGeometry(0.245, 0.032, 12, 36);
  topRingGeo.rotateX(Math.PI / 2);
  topRingGeo.translate(0, 0.985, 0);
  const lanternRings = new THREE.Mesh(mergeStaticGeos([baseRingGeo, topRingGeo]), solidCeramicMat);
  lanternRings.castShadow = true;
  lanternGroup.add(lanternRings);

  // Warm glowing inner candle core (rich amber-gold HDR glow shining through pierced petal cutouts!)
  const glowCoreMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(2.6, 1.75, 0.72),
    toneMapped: true,
  });
  const glowCore = new THREE.Mesh(new THREE.SphereGeometry(0.27, 24, 18), glowCoreMat);
  glowCore.position.y = 0.46;
  lanternGroup.add(glowCore);

  // Soft amber inner diffuser cylinder backing every lattice hole with warm candle light
  const diffuserMat = new THREE.MeshBasicMaterial({
    color: new THREE.Color(1.38, 0.88, 0.34),
  });
  const diffuser = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.24, 0.62, 24), diffuserMat);
  diffuser.position.y = 0.42;
  lanternGroup.add(diffuser);

  const lanternWorldPos = new THREE.Vector3(booksPos.x + 0.05, 0.40, booksPos.z - 0.02);
  lanternGroup.position.copy(lanternWorldPos);
  group.add(lanternGroup);

  const lanternShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(0.95, 0.95),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: 0.45, depthWrite: false }),
  );
  lanternShadow.rotation.x = -Math.PI / 2;
  lanternShadow.position.set(lanternWorldPos.x, 0.402, lanternWorldPos.z);
  group.add(lanternShadow);

  // ---- 6) Sill Props: Extra Cream Paper Sheet & Yellow Pencil (active A5 sheet managed by animation.js) ----
  const extraPaperTex = createPastelNoteTexture('#f4ecdd', 404);
  const extraPaperGeo = createCurledNoteGeometry(0.68, 0.90, -1, 0.008);
  const extraPaperMat = new THREE.MeshStandardMaterial({
    map: extraPaperTex,
    roughness: 0.91,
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

  // Lantern core world center helper for Lighting SpotLight/PointLight alignment
  const lanternLightPos = new THREE.Vector3(lanternWorldPos.x, lanternWorldPos.y + 0.46, lanternWorldPos.z);

  // Parallax & wind update
  let elapsed = 0;
  function update(dt, pointerX = 0, pointerY = 0, flicker = 1.0, reducedMotion = false) {
    if (!reducedMotion && dt) {
      elapsed += dt;
      uWindTime.value = elapsed;
      // Subtle 2.5D parallax on outdoor golden-hour window plate
      outdoorPlate.position.x = -1.6 - pointerX * 0.22;
      outdoorPlate.position.y = 1.95 - pointerY * 0.14;
    }
    // Sync glowing core intensity to lantern flicker (fades cleanly to dark inside when turned off!)
    const lampOn = flicker > 0.01;
    glowCore.visible = lampOn;
    diffuser.visible = lampOn;
    if (lampOn) {
      glowCoreMat.color.setRGB(2.6 * flicker, 1.72 * flicker, 0.72 * flicker);
      diffuserMat.color.setRGB(1.38 * flicker, 0.88 * flicker, 0.34 * flicker);
    }
    lanternBodyMat.emissiveIntensity = 0.045 * flicker;
  }

  function dispose() {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose?.();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          m?.dispose?.();
          // Dispose textures attached to the material (e.g. the GLTF potted-plant leaf maps).
          // THREE's dispose() is idempotent, so shared textures are safe to touch twice.
          for (const texKey of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap', 'aoMap', 'alphaMap', 'displacementMap']) {
            const tex = m?.[texKey];
            if (tex && typeof tex.dispose === 'function') tex.dispose();
          }
        }
      }
    });
    [
      shadowTex, plaster.colorMap, plaster.roughnessMap,
      oakDiff, oakNor, oakRough, oakAo, drawerDiff,
      outdoorTex, skyTex,
      potTex.colorMap, potTex.roughnessMap,
      pagesTex, latticeTex, pencil.cedarTex, extraPaperTex,
    ].forEach((t) => t?.dispose?.());
    group.removeFromParent();
  }

  return {
    group,
    desk,
    pencil: pencil.group,
    sparePaper: extraPaper,
    lantern: lanternGroup,
    setSparePaperVisible(visible) {
      const v = Boolean(visible);
      extraPaper.visible = v;
      extraPaperShadow.visible = v;
    },
    setHangingPlantVisible(visible) {
      hangGroup.visible = Boolean(visible);
    },
    lanternLightPos,
    lidRestSpot: new THREE.Vector3(1.42, 0, 0.22),
    update,
    dispose,
  };
}
