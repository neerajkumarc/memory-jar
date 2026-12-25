import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

const WOOD_BASE = '/assets/wood/wood_table_worn';
const FLOOR_Y = -7.2; // 72 cm desk height (1 world unit = 10 cm)
const BACK_WALL_Z = -5.8;
const LEFT_WALL_X = -7.6;

/**
 * Deterministic seeded PRNG for stable procedural textures across reloads.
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
 * Configure tiled PBR texture with anisotropy.
 * @param {THREE.Texture} tex
 * @param {number} repeatX
 * @param {number} repeatY
 * @param {number} maxAnisotropy
 * @param {boolean} isSRGB
 */
function configureTiledTexture(tex, repeatX, repeatY, maxAnisotropy, isSRGB) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = Math.min(8, maxAnisotropy || 1);
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Bake procedural warm limewash / plaster textures (color, bump, roughness) once.
 * @param {number} maxAniso
 */
function createPlasterTextures(maxAniso) {
  const size = 512;
  const rand = mulberry32(4109);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  // Warm muted plaster base
  cCtx.fillStyle = '#cbbca6';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);
  // Roughness ~0.92 (235/255)
  rCtx.fillStyle = '#ebebeb';
  rCtx.fillRect(0, 0, size, size);

  // Soft overlapping limewash trowel clouds (wrapped seamlessly).
  for (let i = 0; i < 190; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 28 + rand() * 88;
    const ry = 20 + rand() * 72;
    const delta = rand() - 0.5;
    const cVal = delta > 0 ? 'rgba(232,220,202,' : 'rgba(164,146,124,';
    const cAlpha = 0.03 + Math.abs(delta) * 0.075;

    const bVal = delta > 0 ? 'rgba(155,155,155,' : 'rgba(102,102,102,';
    const bAlpha = 0.04 + Math.abs(delta) * 0.08;

    const rVal = delta > 0 ? 'rgba(246,246,246,' : 'rgba(220,220,220,';
    const rAlpha = 0.08 + Math.abs(delta) * 0.14;

    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        const cx = x + ox;
        const cy = y + oy;
        if (cx + rx < 0 || cx - rx > size || cy + ry < 0 || cy - ry > size) continue;

        const cg = cCtx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
        cg.addColorStop(0, `${cVal}${cAlpha})`);
        cg.addColorStop(1, `${cVal}0)`);
        cCtx.fillStyle = cg;
        cCtx.beginPath();
        cCtx.ellipse(cx, cy, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
        cCtx.fill();

        const bg = bCtx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
        bg.addColorStop(0, `${bVal}${bAlpha})`);
        bg.addColorStop(1, `${bVal}0)`);
        bCtx.fillStyle = bg;
        bCtx.beginPath();
        bCtx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        bCtx.fill();

        const rg = rCtx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(rx, ry));
        rg.addColorStop(0, `${rVal}${rAlpha})`);
        rg.addColorStop(1, `${rVal}0)`);
        rCtx.fillStyle = rg;
        rCtx.beginPath();
        rCtx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        rCtx.fill();
      }
    }
  }

  // Subtle fine mineral grit
  const imgC = cCtx.getImageData(0, 0, size, size);
  const imgB = bCtx.getImageData(0, 0, size, size);
  for (let i = 0; i < imgC.data.length; i += 4) {
    const n = (rand() - 0.5) * 9;
    imgC.data[i] = Math.min(255, Math.max(0, imgC.data[i] + n));
    imgC.data[i + 1] = Math.min(255, Math.max(0, imgC.data[i + 1] + n * 0.96));
    imgC.data[i + 2] = Math.min(255, Math.max(0, imgC.data[i + 2] + n * 0.9));

    const bn = (rand() - 0.5) * 16;
    const bv = Math.min(255, Math.max(0, imgB.data[i] + bn));
    imgB.data[i] = bv;
    imgB.data[i + 1] = bv;
    imgB.data[i + 2] = bv;
  }
  cCtx.putImageData(imgC, 0, 0);
  bCtx.putImageData(imgB, 0, 0);

  const colorMap = configureTiledTexture(new THREE.CanvasTexture(colorCanvas), 2.5, 1.5, maxAniso, true);
  const bumpMap = configureTiledTexture(new THREE.CanvasTexture(bumpCanvas), 2.5, 1.5, maxAniso, false);
  const roughnessMap = configureTiledTexture(new THREE.CanvasTexture(roughCanvas), 2.5, 1.5, maxAniso, false);

  return { colorMap, bumpMap, roughnessMap };
}

/**
 * Create warm oak floor plank textures (color, bump, roughness).
 * @param {number} maxAniso
 */
function createFloorTextures(maxAniso) {
  const size = 512;
  const rand = mulberry32(8217);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const bumpCanvas = document.createElement('canvas');
  bumpCanvas.width = size;
  bumpCanvas.height = size;
  const bCtx = bumpCanvas.getContext('2d');

  const planks = 6;
  const plankH = size / planks;

  bCtx.fillStyle = '#909090';
  bCtx.fillRect(0, 0, size, size);

  for (let p = 0; p < planks; p++) {
    const y0 = p * plankH;
    const shade = (rand() - 0.5) * 18;
    const r = Math.round(112 + shade);
    const g = Math.round(84 + shade * 0.8);
    const b = Math.round(58 + shade * 0.6);
    cCtx.fillStyle = `rgb(${r},${g},${b})`;
    cCtx.fillRect(0, y0, size, plankH);

    // Longitudinal grain streaks
    for (let s = 0; s < 32; s++) {
      const sy = y0 + rand() * plankH;
      const dark = rand() > 0.45;
      cCtx.fillStyle = dark ? 'rgba(55,36,22,0.12)' : 'rgba(162,126,88,0.09)';
      cCtx.fillRect(0, sy, size, 1 + rand() * 2.5);
    }

    // Horizontal plank seam
    cCtx.fillStyle = 'rgba(38,24,14,0.65)';
    cCtx.fillRect(0, y0, size, 2);
    bCtx.fillStyle = '#303030';
    bCtx.fillRect(0, y0, size, 2);

    // Staggered vertical joint
    const jointX = Math.floor(((p * 173 + rand() * 140) % (size - 40)) + 20);
    cCtx.fillStyle = 'rgba(38,24,14,0.45)';
    cCtx.fillRect(jointX, y0, 2, plankH);
    bCtx.fillStyle = '#404040';
    bCtx.fillRect(jointX, y0, 2, plankH);
  }

  const colorMap = configureTiledTexture(new THREE.CanvasTexture(colorCanvas), 4.0, 4.0, maxAniso, true);
  const bumpMap = configureTiledTexture(new THREE.CanvasTexture(bumpCanvas), 4.0, 4.0, maxAniso, false);
  return { colorMap, bumpMap };
}

/**
 * Create a warm frosted afternoon sky texture for the window panes.
 */
function createWindowSkyTexture() {
  const w = 256;
  const h = 384;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0.0, '#eaf1f8');
  grad.addColorStop(0.45, '#f9f2e4');
  grad.addColorStop(0.82, '#ffecd0');
  grad.addColorStop(1.0, '#f5d9b0');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Soft sunlit glow from upper-left afternoon angle
  const glow = ctx.createRadialGradient(w * 0.35, h * 0.62, 10, w * 0.35, h * 0.62, w * 0.9);
  glow.addColorStop(0, 'rgba(255,248,232,0.75)');
  glow.addColorStop(1, 'rgba(255,248,232,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Apply subtle baked corner / floor / desk-height AO gradient via vertex colors
 * so every wall stays 100% opaque (`transparent: false`).
 *
 * @param {THREE.BufferGeometry} geo
 * @param {(wx: number, wy: number, wz: number) => number} computeAO
 * @param {THREE.Matrix4} [worldOffset]
 */
function applyWallVertexAO(geo, computeAO, worldOffset) {
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const v = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    v.fromBufferAttribute(pos, i);
    if (worldOffset) v.applyMatrix4(worldOffset);
    const ao = THREE.MathUtils.clamp(computeAO(v.x, v.y, v.z), 0.58, 1.0);
    // Warm-tinted subtle shadow falloff (slightly warmer in crevices)
    colors[i * 3] = ao;
    colors[i * 3 + 1] = ao * (0.985 + 0.015 * ao);
    colors[i * 3 + 2] = ao * (0.96 + 0.04 * ao);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
}

/**
 * Smoothstep helper.
 * @param {number} edge0
 * @param {number} edge1
 * @param {number} x
 */
function smoothstep(edge0, edge1, x) {
  const t = THREE.MathUtils.clamp((x - edge0) / (edge1 - edge0), 0, 1);
  return t * t * (3 - 2 * t);
}

/**
 * Create a speckled ceramic stoneware texture for the potted plant.
 */
function createCeramicTextures() {
  const size = 256;
  const rand = mulberry32(9913);

  const colorCanvas = document.createElement('canvas');
  colorCanvas.width = size;
  colorCanvas.height = size;
  const cCtx = colorCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rCtx = roughCanvas.getContext('2d');

  const grad = cCtx.createLinearGradient(0, 0, 0, size);
  grad.addColorStop(0, '#c8b096');
  grad.addColorStop(0.7, '#b89a7e');
  grad.addColorStop(1, '#9c7f64');
  cCtx.fillStyle = grad;
  cCtx.fillRect(0, 0, size, size);

  rCtx.fillStyle = '#dadada'; // ~0.85 roughness
  rCtx.fillRect(0, 0, size, size);

  // Subtle horizontal wheel-thrown bands
  for (let y = 0; y < size; y += 3) {
    const a = 0.02 + rand() * 0.035;
    cCtx.fillStyle = rand() > 0.5 ? `rgba(255,244,228,${a})` : `rgba(85,62,42,${a})`;
    cCtx.fillRect(0, y, size, 1 + rand() * 2);
  }

  // Fine stoneware speckles
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 0.6 + rand() * 1.4;
    cCtx.fillStyle = rand() > 0.3 ? 'rgba(72,54,38,0.42)' : 'rgba(240,228,210,0.28)';
    cCtx.beginPath();
    cCtx.arc(x, y, rad, 0, Math.PI * 2);
    cCtx.fill();

    rCtx.fillStyle = 'rgba(205,205,205,0.45)';
    rCtx.beginPath();
    rCtx.arc(x, y, rad, 0, Math.PI * 2);
    rCtx.fill();
  }

  const colorMap = new THREE.CanvasTexture(colorCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.wrapS = THREE.RepeatWrapping;
  colorMap.needsUpdate = true;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.colorSpace = THREE.NoColorSpace;
  roughnessMap.wrapS = THREE.RepeatWrapping;
  roughnessMap.needsUpdate = true;

  return { colorMap, roughnessMap };
}

/**
 * Create a dark organic soil grain texture.
 */
function createSoilTextures() {
  const size = 128;
  const rand = mulberry32(3311);
  const cCanvas = document.createElement('canvas');
  cCanvas.width = size;
  cCanvas.height = size;
  const cCtx = cCanvas.getContext('2d');

  const bCanvas = document.createElement('canvas');
  bCanvas.width = size;
  bCanvas.height = size;
  const bCtx = bCanvas.getContext('2d');

  cCtx.fillStyle = '#33271e';
  cCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  for (let i = 0; i < 900; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rad = 0.8 + rand() * 2.2;
    const v = rand();
    cCtx.fillStyle = v > 0.85 ? '#614d3c' : v > 0.45 ? '#403126' : '#231a13';
    cCtx.beginPath();
    cCtx.arc(x, y, rad, 0, Math.PI * 2);
    cCtx.fill();

    const bv = Math.round(60 + v * 150);
    bCtx.fillStyle = `rgb(${bv},${bv},${bv})`;
    bCtx.beginPath();
    bCtx.arc(x, y, rad, 0, Math.PI * 2);
    bCtx.fill();
  }

  const colorMap = new THREE.CanvasTexture(cCanvas);
  colorMap.colorSpace = THREE.SRGBColorSpace;
  colorMap.needsUpdate = true;

  const bumpMap = new THREE.CanvasTexture(bCanvas);
  bumpMap.colorSpace = THREE.NoColorSpace;
  bumpMap.needsUpdate = true;

  return { colorMap, bumpMap };
}

/**
 * Create a sharpened cedar grain texture for the pencil cone.
 */
function createCedarTexture() {
  const size = 128;
  const rand = mulberry32(5501);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#caa276';
  ctx.fillRect(0, 0, size, size);
  for (let y = 0; y < size; y += 2) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(138,94,54,0.22)' : 'rgba(228,196,154,0.20)';
    ctx.fillRect(0, y, size, 1 + rand() * 1.5);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create a quiet minimal framed linen/paper print texture.
 */
function createMinimalPrintTexture() {
  const w = 256;
  const h = 320;
  const rand = mulberry32(7741);
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');

  // Cream linen-paper background
  ctx.fillStyle = '#efe7d9';
  ctx.fillRect(0, 0, w, h);

  // Subtle paper weave lines
  for (let y = 0; y < h; y += 2) {
    ctx.fillStyle = rand() > 0.5 ? 'rgba(160,145,122,0.035)' : 'rgba(255,250,242,0.04)';
    ctx.fillRect(0, y, w, 1);
  }

  // Soft warm ochre/sand inner wash
  ctx.fillStyle = '#e5d6be';
  ctx.fillRect(36, 44, w - 72, h - 88);

  // Quiet abstract horizon sun & stone arc
  const arcGrad = ctx.createLinearGradient(0, 90, 0, 235);
  arcGrad.addColorStop(0, '#c8ae8f');
  arcGrad.addColorStop(1, '#a98d6d');
  ctx.fillStyle = arcGrad;
  ctx.beginPath();
  ctx.arc(w * 0.5, h * 0.58, 56, Math.PI, 0, false);
  ctx.lineTo(w * 0.5 + 56, h * 0.72);
  ctx.lineTo(w * 0.5 - 56, h * 0.72);
  ctx.closePath();
  ctx.fill();

  // Gentle charcoal horizon stroke
  ctx.strokeStyle = 'rgba(68,60,52,0.52)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(52, h * 0.72);
  ctx.lineTo(w - 52, h * 0.72);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create a soft baked radial/elliptical contact shadow texture for tabletop props.
 */
function createContactShadowTexture() {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.06, size / 2, size / 2, size * 0.48);
  g.addColorStop(0.0, 'rgba(32, 20, 12, 0.58)');
  g.addColorStop(0.48, 'rgba(38, 24, 14, 0.28)');
  g.addColorStop(0.8, 'rgba(42, 28, 16, 0.07)');
  g.addColorStop(1.0, 'rgba(42, 28, 16, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Create an upgraded wooden hexagonal pencil resting on the table (prop 1 of max 2).
 * All solid materials are opaque (`transparent: false`).
 * @param {THREE.Texture} shadowTex
 */
function createPencilProp(shadowTex) {
  const pencil = new THREE.Group();
  pencil.name = 'propPencil';

  const barrelRadius = 0.042;
  const barrelLength = 1.38;

  // Hexagonal painted body (muted sage-slate)
  const bodyGeo = new THREE.CylinderGeometry(barrelRadius, barrelRadius, barrelLength, 6);
  bodyGeo.rotateZ(Math.PI / 2);
  const bodyMat = new THREE.MeshStandardMaterial({
    color: 0x5c6658,
    roughness: 0.58,
    metalness: 0.02,
    transparent: false,
  });
  const body = new THREE.Mesh(bodyGeo, bodyMat);
  body.castShadow = true;
  body.receiveShadow = true;
  pencil.add(body);

  // Sharpened cedar wood cone with wood grain texture
  const cedarTex = createCedarTexture();
  const coneLen = 0.25;
  const coneGeo = new THREE.ConeGeometry(barrelRadius, coneLen, 16);
  coneGeo.rotateZ(Math.PI / 2);
  coneGeo.translate(-(barrelLength / 2 + coneLen / 2), 0, 0);
  const coneMat = new THREE.MeshStandardMaterial({
    color: 0xe6c8a2,
    map: cedarTex,
    roughness: 0.82,
    metalness: 0.0,
    transparent: false,
  });
  const cone = new THREE.Mesh(coneGeo, coneMat);
  cone.castShadow = true;
  cone.receiveShadow = true;
  pencil.add(cone);

  // Graphite tip with crisp sheen
  const tipLen = 0.08;
  const tipGeo = new THREE.ConeGeometry(0.0135, tipLen, 12);
  tipGeo.rotateZ(Math.PI / 2);
  tipGeo.translate(-(barrelLength / 2 + coneLen - tipLen * 0.42), 0, 0);
  const tipMat = new THREE.MeshStandardMaterial({
    color: 0x262422,
    roughness: 0.30,
    metalness: 0.42,
    transparent: false,
  });
  const tip = new THREE.Mesh(tipGeo, tipMat);
  tip.castShadow = true;
  pencil.add(tip);

  // Brass ferrule + crimped collar rings
  const ferruleLen = 0.115;
  const ferruleGeo = new THREE.CylinderGeometry(barrelRadius * 1.03, barrelRadius * 1.03, ferruleLen, 20);
  ferruleGeo.rotateZ(Math.PI / 2);
  ferruleGeo.translate(barrelLength / 2 + ferruleLen / 2, 0, 0);
  const ferruleMat = new THREE.MeshStandardMaterial({
    color: 0xba985a,
    roughness: 0.28,
    metalness: 0.88,
    transparent: false,
  });
  const ferrule = new THREE.Mesh(ferruleGeo, ferruleMat);
  ferrule.castShadow = true;
  ferrule.receiveShadow = true;
  pencil.add(ferrule);

  const ringGeo = new THREE.TorusGeometry(barrelRadius * 1.05, 0.0045, 8, 20);
  ringGeo.rotateY(Math.PI / 2);
  for (const rx of [0.018, 0.056, 0.095]) {
    const ring = new THREE.Mesh(ringGeo, ferruleMat);
    ring.position.set(barrelLength / 2 + rx, 0, 0);
    pencil.add(ring);
  }

  // Muted cream-blush eraser
  const eraserLen = 0.098;
  const eraserGeo = new THREE.CylinderGeometry(barrelRadius * 0.94, barrelRadius * 0.94, eraserLen, 16);
  eraserGeo.rotateZ(Math.PI / 2);
  eraserGeo.translate(barrelLength / 2 + ferruleLen + eraserLen / 2 - 0.006, 0, 0);
  const eraserMat = new THREE.MeshStandardMaterial({
    color: 0xd9c2b2,
    roughness: 0.94,
    metalness: 0.0,
    transparent: false,
  });
  const eraser = new THREE.Mesh(eraserGeo, eraserMat);
  eraser.castShadow = true;
  eraser.receiveShadow = true;
  pencil.add(eraser);

  // Cleanly placed right of the A5 sheet (sheet right edge x = 0.74, jar r = 0.65).
  pencil.position.set(1.52, barrelRadius * 0.87, 1.55);
  pencil.rotation.y = 1.24;

  // Baked contact shadow on tabletop right under the pencil at y = 0.002.
  const shadowGeo = new THREE.PlaneGeometry(2.05, 0.34);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.name = 'pencilContactShadow';
  shadow.position.set(1.52, 0.002, 1.55);
  shadow.rotation.y = 1.24;

  return {
    pencil,
    shadow,
    textures: [cedarTex],
  };
}

/**
 * Create an upgraded matte speckled stoneware potted plant (prop 2 of max 2).
 * All solid materials are opaque (`transparent: false`).
 * @param {THREE.Texture} shadowTex
 */
function createPottedPlantProp(shadowTex) {
  const plant = new THREE.Group();
  plant.name = 'propPottedPlant';

  const ceramic = createCeramicTextures();
  const soilTex = createSoilTextures();

  // Softly lathed terracotta-stoneware pot
  const potProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.32, 0.0),
    new THREE.Vector2(0.36, 0.06),
    new THREE.Vector2(0.46, 0.56),
    new THREE.Vector2(0.49, 0.72),
    new THREE.Vector2(0.47, 0.78),
    new THREE.Vector2(0.41, 0.78),
    new THREE.Vector2(0.39, 0.64),
    new THREE.Vector2(0.0, 0.64),
  ];
  const potGeo = new THREE.LatheGeometry(potProfile, 32);
  const potMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: ceramic.colorMap,
    roughnessMap: ceramic.roughnessMap,
    roughness: 0.90,
    metalness: 0.0,
    transparent: false,
  });
  const pot = new THREE.Mesh(potGeo, potMat);
  pot.castShadow = true;
  pot.receiveShadow = true;
  plant.add(pot);

  // Dark textured potting soil disk
  const soilGeo = new THREE.CircleGeometry(0.405, 24);
  soilGeo.rotateX(-Math.PI / 2);
  const soilMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: soilTex.colorMap,
    bumpMap: soilTex.bumpMap,
    bumpScale: 0.015,
    roughness: 0.98,
    metalness: 0.0,
    transparent: false,
  });
  const soil = new THREE.Mesh(soilGeo, soilMat);
  soil.position.y = 0.65;
  soil.receiveShadow = true;
  plant.add(soil);

  // Softly arched botanical leaves with subtle natural curvature and varied matte olive/sage tones
  const leafShape = new THREE.Shape();
  leafShape.moveTo(0, 0);
  leafShape.bezierCurveTo(0.14, 0.16, 0.17, 0.48, 0, 0.72);
  leafShape.bezierCurveTo(-0.17, 0.48, -0.14, 0.16, 0, 0);

  const leafGeo = new THREE.ShapeGeometry(leafShape, 12);
  const pos = leafGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const x = pos.getX(i);
    const bend = y * y * 0.48 + Math.sin(y * 3.1) * 0.02;
    const cup = (x * x) * 1.15;
    pos.setZ(i, bend - cup);
  }
  leafGeo.computeVertexNormals();

  const leafMats = [
    new THREE.MeshStandardMaterial({
      color: 0x5c6e52,
      roughness: 0.76,
      metalness: 0.0,
      side: THREE.DoubleSide,
      transparent: false,
    }),
    new THREE.MeshStandardMaterial({
      color: 0x6f8163,
      roughness: 0.80,
      metalness: 0.0,
      side: THREE.DoubleSide,
      transparent: false,
    }),
    new THREE.MeshStandardMaterial({
      color: 0x4f6148,
      roughness: 0.78,
      metalness: 0.0,
      side: THREE.DoubleSide,
      transparent: false,
    }),
  ];

  const leafConfigs = [
    { angle: 0.15, tilt: 0.52, scale: 1.04, mat: 0 },
    { angle: 1.05, tilt: 0.64, scale: 0.90, mat: 1 },
    { angle: 1.98, tilt: 0.46, scale: 1.10, mat: 2 },
    { angle: 2.85, tilt: 0.68, scale: 0.86, mat: 1 },
    { angle: 3.72, tilt: 0.54, scale: 0.98, mat: 0 },
    { angle: 4.65, tilt: 0.62, scale: 0.92, mat: 2 },
    { angle: 5.45, tilt: 0.40, scale: 0.82, mat: 0 },
    { angle: 2.40, tilt: 0.28, scale: 0.74, mat: 1 },
    { angle: 0.62, tilt: 0.34, scale: 0.76, mat: 2 },
  ];

  for (const cfg of leafConfigs) {
    const leaf = new THREE.Mesh(leafGeo, leafMats[cfg.mat]);
    leaf.position.set(0, 0.63, 0);
    leaf.rotation.order = 'YXZ';
    leaf.rotation.y = cfg.angle;
    leaf.rotation.x = cfg.tilt;
    leaf.scale.setScalar(cfg.scale);
    leaf.castShadow = true;
    leaf.receiveShadow = true;
    plant.add(leaf);
  }

  // Tucked calmly back-right, clear of jar (r = 0.65) and sheet.
  plant.position.set(2.45, 0, -1.25);

  // Baked contact shadow on tabletop right beneath the pot base at y = 0.002.
  const shadowGeo = new THREE.PlaneGeometry(1.18, 1.12);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    opacity: 0.82,
    depthWrite: false,
  });
  const shadow = new THREE.Mesh(shadowGeo, shadowMat);
  shadow.name = 'plantContactShadow';
  shadow.position.set(2.54, 0.002, -1.20); // slightly offset toward key-light shadow side

  return {
    plant,
    shadow,
    textures: [ceramic.colorMap, ceramic.roughnessMap, soilTex.colorMap, soilTex.bumpMap],
  };
}

/**
 * Build the deep recessed mullioned window on the left wall (x = -7.6).
 * Returns wall surround pieces + frame/reveal/sill/mullions + opaque bright sky pane.
 *
 * @param {THREE.Material} wallMat
 * @param {THREE.MeshStandardMaterial} trimMat
 * @param {THREE.Texture} skyTex
 */
function createLeftWallWithWindow(wallMat, trimMat, skyTex) {
  const winGroup = new THREE.Group();
  winGroup.name = 'leftWallWindowAssembly';

  // Opening bounds in world Y and Z on x = LEFT_WALL_X (-7.6)
  const zMin = -1.3;
  const zMax = 2.9;
  const zCenter = (zMin + zMax) / 2; // 0.8
  const openW = zMax - zMin; // 4.2
  const yMin = 0.9;
  const yMax = 5.5;
  const yCenter = (yMin + yMax) / 2; // 3.2
  const openH = yMax - yMin; // 4.6

  const wallZStart = -5.8;
  const wallZEnd = 11.2;
  const wallYBottom = FLOOR_Y;
  const wallYTop = 10.2;

  const computeLeftAO = (wx, wy, wz) => {
    const cornerBack = smoothstep(wallZStart, wallZStart + 2.4, wz);
    const floorAO = smoothstep(FLOOR_Y, FLOOR_Y + 1.8, wy);
    const tableBand = Math.abs(wy + 0.15) < 1.1 ? 0.88 + 0.12 * smoothstep(0, 1.1, Math.abs(wy + 0.15)) : 1.0;
    return (0.76 + 0.24 * cornerBack) * (0.78 + 0.22 * floorAO) * tableBand;
  };

  /**
   * Add a plaster panel lying in the YZ plane at x = LEFT_WALL_X facing +X.
   */
  function addPanel(name, pzMin, pzMax, pyMin, pyMax) {
    const pw = pzMax - pzMin;
    const ph = pyMax - pyMin;
    const geo = new THREE.PlaneGeometry(pw, ph, Math.max(4, Math.round(pw * 1.5)), Math.max(4, Math.round(ph * 1.5)));
    geo.rotateY(Math.PI / 2);
    const m = new THREE.Matrix4().makeTranslation(LEFT_WALL_X, (pyMin + pyMax) / 2, (pzMin + pzMax) / 2);
    applyWallVertexAO(geo, computeLeftAO, m);
    const mesh = new THREE.Mesh(geo, wallMat);
    mesh.name = name;
    mesh.position.set(LEFT_WALL_X, (pyMin + pyMax) / 2, (pzMin + pzMax) / 2);
    mesh.receiveShadow = false;
    winGroup.add(mesh);
  }

  addPanel('leftWallBottom', wallZStart, wallZEnd, wallYBottom, yMin);
  addPanel('leftWallTop', wallZStart, wallZEnd, yMax, wallYTop);
  addPanel('leftWallBackSeg', wallZStart, zMin, yMin, yMax);
  addPanel('leftWallFrontSeg', zMax, wallZEnd, yMin, yMax);

  // Deep plaster reveal extending outward from x = -7.6 to -8.25
  const revealDepth = 0.65;
  const revealMat = new THREE.MeshStandardMaterial({
    color: 0xe3d6c4,
    roughness: 0.90,
    metalness: 0.0,
    envMapIntensity: 0.45,
    transparent: false,
  });

  const revealSideGeo = new THREE.BoxGeometry(revealDepth, openH, 0.08);
  const revealBack = new THREE.Mesh(revealSideGeo, revealMat);
  revealBack.position.set(LEFT_WALL_X - revealDepth / 2, yCenter, zMin - 0.04);
  const revealFront = new THREE.Mesh(revealSideGeo, revealMat);
  revealFront.position.set(LEFT_WALL_X - revealDepth / 2, yCenter, zMax + 0.04);
  winGroup.add(revealBack, revealFront);

  const revealHorizGeo = new THREE.BoxGeometry(revealDepth, 0.08, openW + 0.16);
  const revealTop = new THREE.Mesh(revealHorizGeo, revealMat);
  revealTop.position.set(LEFT_WALL_X - revealDepth / 2, yMax + 0.04, zCenter);
  const revealBot = new THREE.Mesh(revealHorizGeo, revealMat);
  revealBot.position.set(LEFT_WALL_X - revealDepth / 2, yMin - 0.04, zCenter);
  winGroup.add(revealTop, revealBot);

  // Protruding wooden window sill
  const sillGeo = new RoundedBoxGeometry(revealDepth + 0.52, 0.16, openW + 0.66, 2, 0.025);
  const sill = new THREE.Mesh(sillGeo, trimMat);
  sill.name = 'windowSill';
  sill.position.set(LEFT_WALL_X - revealDepth / 2 + 0.24, yMin - 0.06, zCenter);
  sill.receiveShadow = true;
  winGroup.add(sill);

  // Subtle outer casing / architrave around the inside opening
  const casingW = 0.22;
  const casingT = 0.10;
  const cTop = new THREE.Mesh(new THREE.BoxGeometry(casingT, casingW, openW + casingW * 2), trimMat);
  cTop.position.set(LEFT_WALL_X + casingT / 2, yMax + casingW / 2, zCenter);
  const cLeft = new THREE.Mesh(new THREE.BoxGeometry(casingT, openH, casingW), trimMat);
  cLeft.position.set(LEFT_WALL_X + casingT / 2, yCenter, zMin - casingW / 2);
  const cRight = new THREE.Mesh(new THREE.BoxGeometry(casingT, openH, casingW), trimMat);
  cRight.position.set(LEFT_WALL_X + casingT / 2, yCenter, zMax + casingW / 2);
  winGroup.add(cTop, cLeft, cRight);

  // Recessed sash frame + classic 2x3 mullions
  const sashX = LEFT_WALL_X - revealDepth + 0.16;
  const sashT = 0.11;
  const sashFrame = new THREE.Group();
  sashFrame.name = 'windowMullions';

  const sfTop = new THREE.Mesh(new THREE.BoxGeometry(sashT, 0.14, openW), trimMat);
  sfTop.position.set(sashX, yMax - 0.07, zCenter);
  const sfBot = new THREE.Mesh(new THREE.BoxGeometry(sashT, 0.14, openW), trimMat);
  sfBot.position.set(sashX, yMin + 0.07, zCenter);
  const sfBack = new THREE.Mesh(new THREE.BoxGeometry(sashT, openH, 0.14), trimMat);
  sfBack.position.set(sashX, yCenter, zMin + 0.07);
  const sfFront = new THREE.Mesh(new THREE.BoxGeometry(sashT, openH, 0.14), trimMat);
  sfFront.position.set(sashX, yCenter, zMax - 0.07);
  sashFrame.add(sfTop, sfBot, sfBack, sfFront);

  // Vertical center mullion
  const vMullion = new THREE.Mesh(new THREE.BoxGeometry(sashT * 0.85, openH, 0.09), trimMat);
  vMullion.position.set(sashX, yCenter, zCenter);
  sashFrame.add(vMullion);

  // Two horizontal mullions (dividing into 3 rows)
  for (const frac of [0.333, 0.667]) {
    const hMullion = new THREE.Mesh(new THREE.BoxGeometry(sashT * 0.85, 0.08, openW), trimMat);
    hMullion.position.set(sashX, yMin + openH * frac, zCenter);
    sashFrame.add(hMullion);
  }
  winGroup.add(sashFrame);

  // Opaque bright frosted afternoon sky pane behind the mullions
  const skyGeo = new THREE.PlaneGeometry(openW + 0.1, openH + 0.1);
  const skyMat = new THREE.MeshStandardMaterial({
    color: 0xfff6e8,
    map: skyTex,
    emissive: new THREE.Color(0xffe9c8),
    emissiveMap: skyTex,
    emissiveIntensity: 1.15,
    roughness: 0.9,
    metalness: 0.0,
    transparent: false,
  });
  const skyPane = new THREE.Mesh(skyGeo, skyMat);
  skyPane.name = 'windowLightPane';
  skyPane.rotation.y = Math.PI / 2;
  skyPane.position.set(LEFT_WALL_X - revealDepth + 0.02, yCenter, zCenter);
  winGroup.add(skyPane);

  return winGroup;
}

/**
 * Create a single quiet minimal framed linen/paper print on the far back wall
 * well clear of the jar silhouette for real parallax and depth.
 * @param {THREE.Texture} printTex
 */
function createFramedPrint(printTex) {
  const frameGroup = new THREE.Group();
  frameGroup.name = 'wallFramedPrint';

  const artW = 1.95;
  const artH = 2.45;
  const barW = 0.11;
  const barD = 0.10;

  const frameMat = new THREE.MeshStandardMaterial({
    color: 0x6b5139,
    roughness: 0.72,
    metalness: 0.0,
    transparent: false,
  });

  // Subtle opaque drop-shadow backing plate against the wall
  const backShadowGeo = new THREE.BoxGeometry(artW + barW * 2 + 0.08, artH + barW * 2 + 0.08, 0.02);
  const backShadowMat = new THREE.MeshStandardMaterial({
    color: 0x7b6a56,
    roughness: 0.96,
    metalness: 0.0,
    transparent: false,
  });
  const backShadow = new THREE.Mesh(backShadowGeo, backShadowMat);
  backShadow.position.set(0.05, -0.04, 0.01);
  frameGroup.add(backShadow);

  // Cream art print plane
  const artGeo = new THREE.PlaneGeometry(artW, artH);
  const artMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: printTex,
    roughness: 0.92,
    metalness: 0.0,
    transparent: false,
  });
  const art = new THREE.Mesh(artGeo, artMat);
  art.position.set(0, 0, barD * 0.45);
  frameGroup.add(art);

  // 4 frame bars
  const topBar = new THREE.Mesh(new THREE.BoxGeometry(artW + barW * 2, barW, barD), frameMat);
  topBar.position.set(0, artH / 2 + barW / 2, barD / 2);
  const botBar = new THREE.Mesh(new THREE.BoxGeometry(artW + barW * 2, barW, barD), frameMat);
  botBar.position.set(0, -(artH / 2 + barW / 2), barD / 2);
  const leftBar = new THREE.Mesh(new THREE.BoxGeometry(barW, artH, barD), frameMat);
  leftBar.position.set(-(artW / 2 + barW / 2), 0, barD / 2);
  const rightBar = new THREE.Mesh(new THREE.BoxGeometry(barW, artH, barD), frameMat);
  rightBar.position.set(artW / 2 + barW / 2, 0, barD / 2);
  frameGroup.add(topBar, botBar, leftBar, rightBar);

  // Far right on the back wall — completely clear of the jar silhouette
  frameGroup.position.set(3.85, 3.55, BACK_WALL_Z + 0.01);
  return frameGroup;
}

/**
 * Create the quiet late-afternoon architectural study room:
 * - Procedural warm limewash plaster walls with baked vertex corner AO (100% opaque)
 * - Deep recessed mullioned left window with sill, reveal, mullions & frosted sky pane
 * - Baseboard skirting at floor level (y = -7.2) and calm chair rail molding
 * - Real beveled desk slab (y = 0) with chamfered apron & 4 tapered legs to wood floor
 * - Upgraded potted plant & hexagonal pencil with baked contact shadows
 * - Minimal framed linen print on far back wall for parallax depth
 *
 * @param {THREE.Scene} scene
 * @param {THREE.WebGLRenderer} renderer
 */
export function createRoom(scene, renderer) {
  const group = new THREE.Group();
  group.name = 'studyRoom';

  const maxAniso = renderer?.capabilities?.getMaxAnisotropy?.() ?? 4;
  const loader = new THREE.TextureLoader();

  const woodDiff = configureTiledTexture(
    loader.load(`${WOOD_BASE}_diff_1k.jpg`), 2.6, 1.8, maxAniso, true,
  );
  const woodNor = configureTiledTexture(
    loader.load(`${WOOD_BASE}_nor_gl_1k.jpg`), 2.6, 1.8, maxAniso, false,
  );
  const woodRough = configureTiledTexture(
    loader.load(`${WOOD_BASE}_rough_1k.jpg`), 2.6, 1.8, maxAniso, false,
  );
  const woodAo = configureTiledTexture(
    loader.load(`${WOOD_BASE}_ao_1k.jpg`), 2.6, 1.8, maxAniso, false,
  );

  const plaster = createPlasterTextures(maxAniso);
  const floorTex = createFloorTextures(maxAniso);
  const skyTex = createWindowSkyTexture();
  const printTex = createMinimalPrintTexture();
  const shadowTex = createContactShadowTexture();

  const tableWidth = 14.0;
  const tableDepth = 9.6;
  const tableThickness = 0.36;
  const tableCenterZ = 0.8;

  // Rounded wood slab; top surface strictly at y = 0.
  const tableGeo = new RoundedBoxGeometry(tableWidth, tableThickness, tableDepth, 3, 0.045);
  if (tableGeo.attributes.uv && !tableGeo.attributes.uv1) {
    tableGeo.setAttribute('uv1', tableGeo.attributes.uv.clone());
  }

  const tableMat = new THREE.MeshStandardMaterial({
    color: 0xf4eadc,
    map: woodDiff,
    normalMap: woodNor,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: woodRough,
    roughness: 0.90,
    metalness: 0.0,
    aoMap: woodAo,
    aoMapIntensity: 0.60,
    envMapIntensity: 0.75,
    transparent: false,
  });

  const table = new THREE.Mesh(tableGeo, tableMat);
  table.name = 'studyTable';
  table.position.set(0, -tableThickness / 2, tableCenterZ);
  table.receiveShadow = true;
  table.castShadow = true;
  group.add(table);

  // Subtle chamfered recessed wooden apron under the slab
  const apronMat = new THREE.MeshStandardMaterial({
    color: 0x4b3828,
    roughness: 0.90,
    metalness: 0.0,
    transparent: false,
  });
  const apronGeo = new RoundedBoxGeometry(tableWidth - 1.15, 0.56, tableDepth - 1.15, 2, 0.03);
  const apron = new THREE.Mesh(apronGeo, apronMat);
  apron.name = 'tableApron';
  apron.position.set(0, -tableThickness - 0.28, tableCenterZ);
  apron.receiveShadow = true;
  group.add(apron);

  // Four tapered wooden desk legs reaching down to floor y = -7.2
  const legHeight = Math.abs(FLOOR_Y) - tableThickness;
  const legGeo = new THREE.CylinderGeometry(0.19, 0.125, legHeight, 12);
  const footGeo = new THREE.CylinderGeometry(0.132, 0.128, 0.18, 12);
  const footMat = new THREE.MeshStandardMaterial({
    color: 0x8f754c,
    roughness: 0.42,
    metalness: 0.65,
    transparent: false,
  });
  const legX = tableWidth / 2 - 0.95;
  const legZFront = tableCenterZ + tableDepth / 2 - 0.95;
  const legZBack = tableCenterZ - tableDepth / 2 + 0.95;
  for (const [lx, lz] of [
    [-legX, legZFront],
    [legX, legZFront],
    [-legX, legZBack],
    [legX, legZBack],
  ]) {
    const leg = new THREE.Mesh(legGeo, apronMat);
    leg.position.set(lx, -tableThickness - legHeight / 2, lz);
    leg.receiveShadow = true;
    group.add(leg);

    const foot = new THREE.Mesh(footGeo, footMat);
    foot.position.set(lx, FLOOR_Y + 0.09, lz);
    group.add(foot);
  }

  // Warm wood-plank floor at y = -7.2
  const floorGeo = new THREE.PlaneGeometry(34, 28);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new THREE.MeshStandardMaterial({
    color: 0xccb89e,
    map: floorTex.colorMap,
    bumpMap: floorTex.bumpMap,
    bumpScale: 0.025,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.4,
    transparent: false,
  });
  const floor = new THREE.Mesh(floorGeo, floorMat);
  floor.name = 'studyFloor';
  floor.position.set(2.0, FLOOR_Y, 2.0);
  floor.receiveShadow = true;
  group.add(floor);

  // Shared tactile limewash plaster material (opaque, matte, vertex AO for corners)
  const wallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: plaster.colorMap,
    bumpMap: plaster.bumpMap,
    bumpScale: 0.018,
    roughnessMap: plaster.roughnessMap,
    roughness: 0.92,
    metalness: 0.0,
    envMapIntensity: 0.34,
    vertexColors: true,
    transparent: false,
  });

  // Back wall with baked left-corner AO, floor seam AO, and desk-wall seam AO
  const backW = 28;
  const backH = 17.4;
  const backCenterX = 6.4; // spans x = -7.6 to 20.4
  const backCenterY = FLOOR_Y + backH / 2;
  const backWallGeo = new THREE.PlaneGeometry(backW, backH, 28, 22);
  const backMatrix = new THREE.Matrix4().makeTranslation(backCenterX, backCenterY, BACK_WALL_Z);
  applyWallVertexAO(
    backWallGeo,
    (wx, wy) => {
      const cornerLeft = smoothstep(LEFT_WALL_X, LEFT_WALL_X + 2.8, wx);
      const floorAO = smoothstep(FLOOR_Y, FLOOR_Y + 2.0, wy);
      const tableShadow = Math.abs(wy + 0.1) < 1.35 && wx > -7.2 && wx < 7.2
        ? 0.83 + 0.17 * smoothstep(0, 1.35, Math.abs(wy + 0.1))
        : 1.0;
      return (0.74 + 0.26 * cornerLeft) * (0.78 + 0.22 * floorAO) * tableShadow;
    },
    backMatrix,
  );
  const backWall = new THREE.Mesh(backWallGeo, wallMat);
  backWall.name = 'backWall';
  backWall.position.set(backCenterX, backCenterY, BACK_WALL_Z);
  backWall.receiveShadow = false;
  group.add(backWall);

  // Calm painted wood trim material for window & moldings
  const trimMat = new THREE.MeshStandardMaterial({
    color: 0xd9cbb7,
    roughness: 0.78,
    metalness: 0.0,
    envMapIntensity: 0.40,
    transparent: false,
  });
  const moldingMat = new THREE.MeshStandardMaterial({
    color: 0xbcae9a,
    roughness: 0.86,
    metalness: 0.0,
    envMapIntensity: 0.34,
    transparent: false,
  });

  // Left wall with real recessed mullioned window cutout
  const leftAssembly = createLeftWallWithWindow(wallMat, trimMat, skyTex);
  group.add(leftAssembly);

  // Baseboard / skirting molding along back & left walls at floor level (y = -7.2)
  const baseH = 0.92;
  const backBase = new THREE.Mesh(new THREE.BoxGeometry(backW, baseH, 0.16), moldingMat);
  backBase.position.set(backCenterX, FLOOR_Y + baseH / 2, BACK_WALL_Z + 0.08);
  const leftBase = new THREE.Mesh(new THREE.BoxGeometry(0.16, baseH, 17.0), moldingMat);
  leftBase.position.set(LEFT_WALL_X + 0.08, FLOOR_Y + baseH / 2, 2.7);
  group.add(backBase, leftBase);

  // Subtle chair rail / dado molding around y = 1.95 to break up the flat plaster horizon
  const railY = 1.95;
  const railBack = new THREE.Mesh(new THREE.BoxGeometry(backW, 0.14, 0.09), moldingMat);
  railBack.position.set(backCenterX, railY, BACK_WALL_Z + 0.045);
  const railBackCap = new THREE.Mesh(new THREE.BoxGeometry(backW, 0.045, 0.125), trimMat);
  railBackCap.position.set(backCenterX, railY + 0.075, BACK_WALL_Z + 0.062);

  // Left wall rail stops neatly at window casing (z = -1.3..2.9)
  const railLeftRear = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 4.3), moldingMat);
  railLeftRear.position.set(LEFT_WALL_X + 0.045, railY, -3.65);
  const railLeftFront = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.14, 8.1), moldingMat);
  railLeftFront.position.set(LEFT_WALL_X + 0.045, railY, 7.15);
  group.add(railBack, railBackCap, railLeftRear, railLeftFront);

  // Minimal quiet framed linen print on far back wall (clear of jar silhouette)
  const wallPrint = createFramedPrint(printTex);
  group.add(wallPrint);

  // Two small calm desk props clear of jar (r = 0.65) and sheet (x: [-0.74, 0.74], z: [0.80, 2.90]).
  const pencilBuilt = createPencilProp(shadowTex);
  const plantBuilt = createPottedPlantProp(shadowTex);
  group.add(pencilBuilt.shadow, pencilBuilt.pencil);
  group.add(plantBuilt.shadow, plantBuilt.plant);

  scene.add(group);

  const extraTextures = [
    woodDiff, woodNor, woodRough, woodAo,
    plaster.colorMap, plaster.bumpMap, plaster.roughnessMap,
    floorTex.colorMap, floorTex.bumpMap,
    skyTex, printTex, shadowTex,
    ...pencilBuilt.textures,
    ...plantBuilt.textures,
  ];

  let elapsed = 0;

  /** @param {number} dt */
  function update(dt) {
    // Extremely gentle, almost imperceptible breeze on the plant leaves.
    if (!dt) return;
    elapsed += dt;
    plantBuilt.plant.rotation.z = Math.sin(elapsed * 0.55) * 0.008;
  }

  function dispose() {
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh) {
        obj.geometry?.dispose?.();
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) m?.dispose?.();
      }
    });
    for (const tex of extraTextures) tex?.dispose?.();
    group.removeFromParent();
  }

  return {
    group,
    table,
    update,
    dispose,
  };
}

/**
 * Isolated demo for `?module=room`.
 * @param {any} ctx
 */
export async function demo(ctx) {
  const { rig, root } = ctx;
  rig?.setOrbit?.(true);
  await rig?.goTo?.('idle', { instant: true });

  const badge = document.createElement('div');
  badge.className = 'debug-badge';
  badge.textContent = '?module=room · drag to orbit';
  root?.appendChild(badge);

  return {
    dispose() {
      badge.remove();
    },
  };
}
