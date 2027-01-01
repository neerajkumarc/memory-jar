import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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

/** Merge positioned/rotated BufferGeometries sharing one material into a single draw call. */
function mergeStaticGeos(geos) {
  const normalized = geos.map((g) => {
    const out = g.index ? g.toNonIndexed() : g.clone();
    for (const key of Object.keys(out.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        out.deleteAttribute(key);
      }
    }
    if (!out.getAttribute('normal')) {
      out.computeVertexNormals();
    }
    if (!out.getAttribute('uv')) {
      const count = out.getAttribute('position').count;
      out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
    }
    g.dispose();
    return out;
  });
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  if (!merged) {
    throw new Error('[lamps] Failed to merge static geometries');
  }
  return merged;
}

/** Create a lightweight resource tracker so dispose() releases every GPU asset once. */
function createResourceTracker() {
  const textures = new Set();
  const geometries = new Set();
  const materials = new Set();
  let disposed = false;

  return {
    tex(t) {
      if (t) textures.add(t);
      return t;
    },
    geo(g) {
      if (g) geometries.add(g);
      return g;
    },
    mat(m) {
      if (m) materials.add(m);
      return m;
    },
    disposeAll(rootGroup) {
      if (disposed) return;
      disposed = true;
      if (rootGroup) {
        rootGroup.traverse((obj) => {
          if (obj.geometry) geometries.add(obj.geometry);
          if (obj.material) {
            if (Array.isArray(obj.material)) {
              for (const m of obj.material) materials.add(m);
            } else {
              materials.add(obj.material);
            }
          }
        });
      }
      for (const g of geometries) g.dispose();
      for (const m of materials) m.dispose();
      for (const t of textures) t.dispose();
      geometries.clear();
      materials.clear();
      textures.clear();
    },
  };
}

/** Create a reusable brushed-brass subtle roughness texture */
function createBrushedMetalTex(maxAniso) {
  const w = 128;
  const h = 128;
  const rng = mulberry32(9021);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#484848';
  ctx.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y++) {
    const v = 56 + Math.floor(rng() * 34);
    ctx.fillStyle = `rgb(${v},${v},${v})`;
    ctx.fillRect(0, y, w, 1);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.anisotropy = maxAniso;
  return tex;
}

// ============================================================================
// 1. Ceramic Lattice Lantern (exact recreation of existing hero lantern)
// ============================================================================

function createLanternLatticeTextures(maxAniso) {
  const w = 1024;
  const h = 512;
  const col = document.createElement('canvas');
  col.width = w;
  col.height = h;
  const cCtx = col.getContext('2d');

  cCtx.fillStyle = '#efe9df';
  cCtx.fillRect(0, 0, w, h);

  const rng = mulberry32(2237);
  for (let i = 0; i < 1600; i++) {
    const x = rng() * w;
    const y = rng() * h;
    cCtx.fillStyle = rng() > 0.35 ? 'rgba(165,148,128,0.16)' : 'rgba(255,252,244,0.2)';
    cCtx.fillRect(x, y, 2, 2);
  }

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
        cCtx.ellipse(
          0,
          0,
          colW * 0.13 * scaleMult,
          rowH * 0.18 * (0.65 + rowScale * 0.35) * scaleMult,
          0,
          0,
          Math.PI * 2,
        );
        cCtx.fill();
        cCtx.restore();
      }
    }
  };

  cCtx.globalCompositeOperation = 'source-atop';
  cCtx.fillStyle = 'rgba(165, 138, 108, 0.45)';
  drawCutouts(1.16);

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

function buildLatticeLamp(maxAniso) {
  const res = createResourceTracker();
  const group = new THREE.Group();
  group.name = 'ceramicLatticeLantern';

  const latticeTex = res.tex(createLanternLatticeTextures(maxAniso));
  const lanternProfile = [
    new THREE.Vector2(0.28, 0.0),
    new THREE.Vector2(0.36, 0.08),
    new THREE.Vector2(0.45, 0.28),
    new THREE.Vector2(0.48, 0.50),
    new THREE.Vector2(0.44, 0.74),
    new THREE.Vector2(0.35, 0.92),
    new THREE.Vector2(0.25, 0.98),
  ];
  const lanternBodyGeo = res.geo(new THREE.LatheGeometry(lanternProfile, 56));
  const lanternBodyMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0xd8d0c4,
      map: latticeTex,
      alphaTest: 0.5,
      roughness: 0.68,
      metalness: 0.0,
      side: THREE.DoubleSide,
      emissive: new THREE.Color(0xffcf8e),
      emissiveIntensity: 0.068,
    }),
  );
  const lanternBody = new THREE.Mesh(lanternBodyGeo, lanternBodyMat);
  lanternBody.castShadow = true;
  lanternBody.receiveShadow = true;
  group.add(lanternBody);

  const solidCeramicMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0xe2dbd0,
      roughness: 0.58,
      metalness: 0.0,
    }),
  );
  // Foot ring height 0.055 centered at 0.0275 => bottom sits strictly at y = 0
  const baseRingGeo = new THREE.CylinderGeometry(0.32, 0.30, 0.055, 36);
  baseRingGeo.translate(0, 0.0275, 0);
  const topRingGeo = new THREE.TorusGeometry(0.245, 0.032, 12, 36);
  topRingGeo.rotateX(Math.PI / 2);
  topRingGeo.translate(0, 0.985, 0);
  const lanternRings = new THREE.Mesh(res.geo(mergeStaticGeos([baseRingGeo, topRingGeo])), solidCeramicMat);
  lanternRings.castShadow = true;
  lanternRings.receiveShadow = true;
  group.add(lanternRings);

  const glowCoreMat = res.mat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.45, 1.82, 0.98),
      toneMapped: true,
    }),
  );
  const glowCore = new THREE.Mesh(res.geo(new THREE.SphereGeometry(0.27, 24, 18)), glowCoreMat);
  glowCore.position.y = 0.46;
  group.add(glowCore);

  const diffuserMat = res.mat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.36, 0.96, 0.46),
    }),
  );
  const diffuser = new THREE.Mesh(res.geo(new THREE.CylinderGeometry(0.23, 0.24, 0.62, 24)), diffuserMat);
  diffuser.position.y = 0.42;
  group.add(diffuser);

  return {
    id: 'lattice',
    group,
    lightOffset: new THREE.Vector3(0, 0.46, 0),
    lightColor: 0xffc072,
    pointIntensity: 1.52,
    spotIntensity: 2.75,
    spotColor: 0xffcf8e,
    useLatticeMap: true,
    glowScale: 0.98,
    shadowScale: 0.95,
    update(_dt, flicker = 1.0) {
      const lampOn = flicker > 0.01;
      glowCore.visible = lampOn;
      diffuser.visible = lampOn;
      if (lampOn) {
        glowCoreMat.color.setRGB(2.45 * flicker, 1.82 * flicker, 0.98 * flicker);
        diffuserMat.color.setRGB(1.36 * flicker, 0.96 * flicker, 0.46 * flicker);
        lanternBodyMat.emissiveIntensity = 0.068 * flicker;
      } else {
        lanternBodyMat.emissiveIntensity = 0;
      }
    },
    dispose() {
      res.disposeAll(group);
    },
  };
}

// ============================================================================
// 2. Pleated Cream-Ivory / Butter-Amber Mushroom Table Lamp
// ============================================================================

function createMushroomPleatTextures(maxAniso, pleatCount = 36) {
  const w = 1024;
  const h = 256;

  // Color map: warm cream-ivory linen with delicate pleat trough shading
  const col = document.createElement('canvas');
  col.width = w;
  col.height = h;
  const cCtx = col.getContext('2d');

  // Subtle vertical warmth gradient (slightly richer cream near bottom rim)
  const bg = cCtx.createLinearGradient(0, 0, 0, h);
  bg.addColorStop(0.0, '#f3e5cc');
  bg.addColorStop(0.55, '#f6ead4');
  bg.addColorStop(1.0, '#f9f1e2');
  cCtx.fillStyle = bg;
  cCtx.fillRect(0, 0, w, h);

  // Emissive map: glowing backlit amber-peach warmth brighter toward lower skirt
  const em = document.createElement('canvas');
  em.width = w;
  em.height = h;
  const eCtx = em.getContext('2d');
  const eb = eCtx.createLinearGradient(0, 0, 0, h);
  eb.addColorStop(0.0, '#ffe3b3');
  eb.addColorStop(0.45, '#ffcf96');
  eb.addColorStop(0.85, '#ffb86e');
  eb.addColorStop(1.0, '#d98f4a');
  eCtx.fillStyle = eb;
  eCtx.fillRect(0, 0, w, h);

  const stripeW = w / pleatCount;
  for (let i = 0; i < pleatCount; i++) {
    const x0 = i * stripeW;
    // Soft crisp pleat ridge & valley shading
    const pg = cCtx.createLinearGradient(x0, 0, x0 + stripeW, 0);
    pg.addColorStop(0.0, 'rgba(138, 108, 76, 0.20)');
    pg.addColorStop(0.48, 'rgba(255, 250, 240, 0.14)');
    pg.addColorStop(0.52, 'rgba(255, 250, 240, 0.10)');
    pg.addColorStop(1.0, 'rgba(138, 108, 76, 0.20)');
    cCtx.fillStyle = pg;
    cCtx.fillRect(x0, 0, stripeW, h);

    // Stronger light transmission through thin pleat slopes, softer crease line
    const eg = eCtx.createLinearGradient(x0, 0, x0 + stripeW, 0);
    eg.addColorStop(0.0, 'rgba(130, 70, 24, 0.42)');
    eg.addColorStop(0.46, 'rgba(255, 232, 188, 0.22)');
    eg.addColorStop(0.54, 'rgba(255, 232, 188, 0.22)');
    eg.addColorStop(1.0, 'rgba(130, 70, 24, 0.42)');
    eCtx.fillStyle = eg;
    eCtx.fillRect(x0, 0, stripeW, h);
  }

  // Delicate linen thread speckle
  const rng = mulberry32(3107);
  for (let i = 0; i < 1800; i++) {
    const x = rng() * w;
    const y = rng() * h;
    cCtx.fillStyle = rng() > 0.5 ? 'rgba(255,250,238,0.16)' : 'rgba(170,145,112,0.10)';
    cCtx.fillRect(x, y, 3, 1);
  }

  // Thin warm cream-tan top & bottom fabric binding trim
  cCtx.fillStyle = 'rgba(190, 162, 124, 0.55)';
  cCtx.fillRect(0, 0, w, 5);
  cCtx.fillRect(0, h - 6, w, 6);

  const colorTex = new THREE.CanvasTexture(col);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.ClampToEdgeWrapping;
  colorTex.anisotropy = maxAniso;

  const emissiveTex = new THREE.CanvasTexture(em);
  emissiveTex.colorSpace = THREE.SRGBColorSpace;
  emissiveTex.wrapS = THREE.RepeatWrapping;
  emissiveTex.wrapT = THREE.ClampToEdgeWrapping;
  emissiveTex.anisotropy = maxAniso;

  return { colorTex, emissiveTex };
}

function createMushroomUndersideGlowTex() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size * 0.5;
  const g = ctx.createRadialGradient(cx, cx, size * 0.04, cx, cx, cx);
  g.addColorStop(0.0, '#fff7e0');
  g.addColorStop(0.32, '#ffdba0');
  g.addColorStop(0.72, '#ffbe73');
  g.addColorStop(1.0, '#e0964c');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function createPleatedDomeGeometry(pleatCount = 36, radialSegs = 144, ringSegs = 22) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let j = 0; j <= ringSegs; j++) {
    const v = j / ringSegs; // 0 = lower rim, 1 = top apex collar
    // Wide low mushroom dome profile (~0.62 height-to-width feel)
    let baseR;
    let baseY;
    if (v < 0.16) {
      const t = v / 0.16;
      baseR = 0.48 + Math.sin(t * Math.PI * 0.5) * 0.012;
      baseY = 0.495 + t * 0.065;
    } else {
      const t = (v - 0.16) / 0.84;
      // Smooth rounded mushroom shoulder curving gracefully inward to collar
      const ang = t * Math.PI * 0.5;
      baseR = 0.056 + Math.pow(Math.cos(ang), 0.84) * 0.436;
      baseY = 0.56 + Math.pow(Math.sin(ang), 0.78) * 0.305;
    }

    // Pleat amplitude strong at wide skirt, softly tapering at collar
    const amp = (1 - Math.pow(v, 1.35)) * 0.022;

    for (let i = 0; i <= radialSegs; i++) {
      const u = i / radialSegs;
      const theta = u * Math.PI * 2;
      // Rounded-triangle accordion pleat waveform
      const wave = Math.asin(Math.sin(theta * pleatCount)) / (Math.PI * 0.5);
      const r = baseR + wave * amp;
      const y = baseY - Math.abs(wave) * amp * 0.18;
      positions.push(Math.cos(theta) * r, y, Math.sin(theta) * r);
      uvs.push(u, v);
    }
  }

  const rowStride = radialSegs + 1;
  for (let j = 0; j < ringSegs; j++) {
    for (let i = 0; i < radialSegs; i++) {
      const a = j * rowStride + i;
      const b = a + 1;
      const c = a + rowStride;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function createFlutedStonewareBaseGeometry() {
  const profile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.165, 0.0),
    new THREE.Vector2(0.172, 0.02),
    new THREE.Vector2(0.205, 0.085),
    new THREE.Vector2(0.222, 0.165),
    new THREE.Vector2(0.205, 0.25),
    new THREE.Vector2(0.155, 0.325),
    new THREE.Vector2(0.102, 0.375),
    new THREE.Vector2(0.088, 0.405),
    new THREE.Vector2(0.055, 0.415),
  ];
  const geo = new THREE.LatheGeometry(profile, 96);
  const pos = geo.getAttribute('position');
  const flutes = 24;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.04 && y > 0.025 && y < 0.375) {
      const mask = Math.sin(((y - 0.025) / 0.35) * Math.PI);
      const theta = Math.atan2(z, x);
      const scale = 1 + 0.032 * Math.sin(theta * flutes) * mask;
      pos.setX(i, x * scale);
      pos.setZ(i, z * scale);
    }
  }
  geo.computeVertexNormals();
  return geo;
}

function buildMushroomLamp(maxAniso) {
  const res = createResourceTracker();
  const group = new THREE.Group();
  group.name = 'pleatedMushroomLamp';

  const brassRoughTex = res.tex(createBrushedMetalTex(maxAniso));
  const brassMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0xc9a25e,
      metalness: 0.88,
      roughness: 0.28,
      roughnessMap: brassRoughTex,
    }),
  );

  // Softly fluted glossy stoneware ceramic base seated strictly at y = 0
  const baseMat = res.mat(
    new THREE.MeshPhysicalMaterial({
      color: 0xede4d3,
      roughness: 0.26,
      metalness: 0.0,
      clearcoat: 0.42,
      clearcoatRoughness: 0.24,
    }),
  );
  const baseGeo = res.geo(createFlutedStonewareBaseGeometry());
  const baseMesh = new THREE.Mesh(baseGeo, baseMat);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // Merged brushed-brass hardware: foot rim, neck collar, inner stem, shade top cap, finial, pull chain
  const brassParts = [];
  const footRing = new THREE.CylinderGeometry(0.172, 0.168, 0.022, 48);
  footRing.translate(0, 0.011, 0);
  brassParts.push(footRing);

  const neckCollar = new THREE.CylinderGeometry(0.095, 0.104, 0.034, 36);
  neckCollar.translate(0, 0.415, 0);
  brassParts.push(neckCollar);

  const neckLip = new THREE.TorusGeometry(0.096, 0.01, 10, 36);
  neckLip.rotateX(Math.PI / 2);
  neckLip.translate(0, 0.432, 0);
  brassParts.push(neckLip);

  const stem = new THREE.CylinderGeometry(0.022, 0.026, 0.28, 18);
  stem.translate(0, 0.565, 0);
  brassParts.push(stem);

  const topWasher = new THREE.CylinderGeometry(0.068, 0.078, 0.026, 36);
  topWasher.translate(0, 0.87, 0);
  brassParts.push(topWasher);

  const finialStem = new THREE.CylinderGeometry(0.014, 0.018, 0.032, 16);
  finialStem.translate(0, 0.895, 0);
  brassParts.push(finialStem);

  const finialKnob = new THREE.SphereGeometry(0.028, 20, 16);
  finialKnob.scale(1, 0.82, 1);
  finialKnob.translate(0, 0.922, 0);
  brassParts.push(finialKnob);

  // Cute delicate pull-chain dangling subtly below shade right side
  const chainGeo = new THREE.CylinderGeometry(0.004, 0.004, 0.125, 8);
  chainGeo.translate(0.16, 0.46, 0.12);
  brassParts.push(chainGeo);
  const pullBead = new THREE.SphereGeometry(0.013, 12, 10);
  pullBead.scale(0.85, 1.35, 0.85);
  pullBead.translate(0.16, 0.39, 0.12);
  brassParts.push(pullBead);

  const brassMesh = new THREE.Mesh(res.geo(mergeStaticGeos(brassParts)), brassMat);
  brassMesh.castShadow = true;
  brassMesh.receiveShadow = true;
  group.add(brassMesh);

  // Pleated mushroom dome shade
  const { colorTex: pleatColorTex, emissiveTex: pleatEmissiveTex } = createMushroomPleatTextures(maxAniso, 36);
  res.tex(pleatColorTex);
  res.tex(pleatEmissiveTex);

  const shadeMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: pleatColorTex,
      emissive: new THREE.Color(0xffc988),
      emissiveMap: pleatEmissiveTex,
      emissiveIntensity: 0.62,
      roughness: 0.74,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const shadeGeo = res.geo(createPleatedDomeGeometry(36, 144, 22));
  const shadeMesh = new THREE.Mesh(shadeGeo, shadeMat);
  shadeMesh.castShadow = true;
  shadeMesh.receiveShadow = true;
  group.add(shadeMesh);

  // Translucent warm radial glow diffuser tucked underneath the dome
  const underTex = res.tex(createMushroomUndersideGlowTex());
  const underMat = res.mat(
    new THREE.MeshBasicMaterial({
      map: underTex,
      color: new THREE.Color(1.42, 1.04, 0.64),
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.92,
    }),
  );
  const underGeo = res.geo(new THREE.CircleGeometry(0.455, 48));
  underGeo.rotateX(Math.PI / 2);
  const underMesh = new THREE.Mesh(underGeo, underMat);
  underMesh.position.y = 0.525;
  group.add(underMesh);

  // Tiny warm pearl bulb peeking beneath the shade
  const bulbMat = res.mat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.2, 1.65, 0.92),
      toneMapped: true,
    }),
  );
  const bulbUnlitMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0xf1e8dc,
      roughness: 0.35,
      metalness: 0.0,
    }),
  );
  const bulbMesh = new THREE.Mesh(res.geo(new THREE.SphereGeometry(0.068, 18, 14)), bulbMat);
  bulbMesh.position.y = 0.505;
  group.add(bulbMesh);

  return {
    id: 'mushroom',
    group,
    lightOffset: new THREE.Vector3(0, 0.46, 0),
    lightColor: 0xffbf7a,
    pointIntensity: 1.48,
    spotIntensity: 0,
    spotColor: 0xffbf7a,
    useLatticeMap: false,
    glowScale: 1.08,
    shadowScale: 0.92,
    update(_dt, flicker = 1.0) {
      const lampOn = flicker > 0.01;
      underMesh.visible = lampOn;
      bulbMesh.material = lampOn ? bulbMat : bulbUnlitMat;
      if (lampOn) {
        shadeMat.emissiveIntensity = 0.62 * flicker;
        underMat.color.setRGB(1.18 * flicker, 0.88 * flicker, 0.56 * flicker);
        bulbMat.color.setRGB(1.85 * flicker, 1.42 * flicker, 0.88 * flicker);
      } else {
        shadeMat.emissiveIntensity = 0;
      }
    },
    dispose() {
      res.disposeAll(group);
    },
  };
}

// ============================================================================
// 3. Minimalist Japanese Washi Rice-Paper Akari Lantern (Noguchi 1A-inspired)
// ============================================================================

function akariRadiusAtT(t) {
  // Smooth ovoid beehive silhouette (full slightly below midpoint)
  const bulge = Math.sin(Math.pow(t, 0.86) * Math.PI);
  return 0.148 + bulge * 0.232;
}

function createAkariWashiTextures(maxAniso, spiralTurns = 12) {
  const w = 1024;
  const h = 512;
  const rng = mulberry32(4409);

  const col = document.createElement('canvas');
  col.width = w;
  col.height = h;
  const cCtx = col.getContext('2d');

  const em = document.createElement('canvas');
  em.width = w;
  em.height = h;
  const eCtx = em.getContext('2d');

  const bump = document.createElement('canvas');
  bump.width = w;
  bump.height = h;
  const bCtx = bump.getContext('2d');

  // Warm mulberry washi paper base
  cCtx.fillStyle = '#f4ecdc';
  cCtx.fillRect(0, 0, w, h);

  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, w, h);

  // Soft vertical warm diffuser core glow inside the ovoid paper
  const eg = eCtx.createLinearGradient(0, 0, 0, h);
  eg.addColorStop(0.0, '#cc904c');
  eg.addColorStop(0.18, '#ffd28c');
  eg.addColorStop(0.50, '#ffefd0');
  eg.addColorStop(0.82, '#ffd086');
  eg.addColorStop(1.0, '#c68a46');
  eCtx.fillStyle = eg;
  eCtx.fillRect(0, 0, w, h);

  // Subtle paper cloudiness / handmade crinkle tonal patches
  for (let i = 0; i < 190; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const rad = 16 + rng() * 54;
    const light = rng() > 0.45;
    const pg = cCtx.createRadialGradient(x, y, 0, x, y, rad);
    pg.addColorStop(0, light ? 'rgba(255,252,244,0.16)' : 'rgba(196,178,150,0.12)');
    pg.addColorStop(1, 'rgba(255,252,244,0)');
    cCtx.fillStyle = pg;
    cCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);

    const bg = bCtx.createRadialGradient(x, y, 0, x, y, rad * 0.7);
    bg.addColorStop(0, light ? 'rgba(180,180,180,0.2)' : 'rgba(80,80,80,0.2)');
    bg.addColorStop(1, 'rgba(128,128,128,0)');
    bCtx.fillStyle = bg;
    bCtx.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }

  // Organic delicate mulberry paper fibers
  cCtx.lineCap = 'round';
  for (let i = 0; i < 650; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const len = 8 + rng() * 28;
    const ang = rng() * Math.PI * 2;
    const cpx = x + Math.cos(ang + 0.5) * len * 0.5;
    const cpy = y + Math.sin(ang + 0.5) * len * 0.5;
    const ex = x + Math.cos(ang) * len;
    const ey = y + Math.sin(ang) * len;
    cCtx.strokeStyle = rng() > 0.35 ? 'rgba(205, 190, 166, 0.22)' : 'rgba(255, 253, 246, 0.30)';
    cCtx.lineWidth = 0.6 + rng() * 1.1;
    cCtx.beginPath();
    cCtx.moveTo(x, y);
    cCtx.quadraticCurveTo(cpx, cpy, ex, ey);
    cCtx.stroke();
  }

  // Delicate dark shadow backing under the horizontal bamboo spiral lines
  const rowStep = h / spiralTurns;
  cCtx.strokeStyle = 'rgba(72, 58, 44, 0.28)';
  cCtx.lineWidth = 2.6;
  eCtx.strokeStyle = 'rgba(74, 46, 20, 0.68)';
  eCtx.lineWidth = 4.2;
  for (let i = 0; i < spiralTurns; i++) {
    const y0 = i * rowStep + rowStep * 0.5;
    const y1 = y0 + rowStep;
    cCtx.beginPath();
    cCtx.moveTo(0, y0);
    cCtx.lineTo(w, y1);
    cCtx.stroke();

    eCtx.beginPath();
    eCtx.moveTo(0, y0);
    eCtx.lineTo(w, y1);
    eCtx.stroke();
  }

  const colorTex = new THREE.CanvasTexture(col);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.ClampToEdgeWrapping;
  colorTex.anisotropy = maxAniso;

  const emissiveTex = new THREE.CanvasTexture(em);
  emissiveTex.colorSpace = THREE.SRGBColorSpace;
  emissiveTex.wrapS = THREE.RepeatWrapping;
  emissiveTex.wrapT = THREE.ClampToEdgeWrapping;
  emissiveTex.anisotropy = maxAniso;

  const bumpTex = new THREE.CanvasTexture(bump);
  bumpTex.colorSpace = THREE.NoColorSpace;
  bumpTex.wrapS = THREE.RepeatWrapping;
  bumpTex.wrapT = THREE.ClampToEdgeWrapping;
  bumpTex.anisotropy = maxAniso;

  return { colorTex, emissiveTex, bumpTex };
}

function buildAkariLamp(maxAniso) {
  const res = createResourceTracker();
  const group = new THREE.Group();
  group.name = 'akariWashiLantern';

  const yBot = 0.245;
  const yTop = 1.095;
  const globeH = yTop - yBot;
  const spiralTurns = 12;

  // Ovoid washi rice-paper globe
  const profile = [];
  const pSteps = 44;
  for (let i = 0; i <= pSteps; i++) {
    const t = i / pSteps;
    profile.push(new THREE.Vector2(akariRadiusAtT(t), yBot + t * globeH));
  }
  const { colorTex, emissiveTex, bumpTex } = createAkariWashiTextures(maxAniso, spiralTurns);
  res.tex(colorTex);
  res.tex(emissiveTex);
  res.tex(bumpTex);

  const paperMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: colorTex,
      bumpMap: bumpTex,
      bumpScale: 0.008,
      emissive: new THREE.Color(0xffd28f),
      emissiveMap: emissiveTex,
      emissiveIntensity: 0.68,
      roughness: 0.88,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const globeMesh = new THREE.Mesh(res.geo(new THREE.LatheGeometry(profile, 56)), paperMat);
  globeMesh.castShadow = true;
  globeMesh.receiveShadow = true;
  group.add(globeMesh);

  // Continuous 3D bamboo spiral rib wrapping snugly around the ovoid globe + collars
  const bambooMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0x4b3b2d,
      roughness: 0.68,
      metalness: 0.04,
    }),
  );
  const bambooParts = [];
  const spiralPts = [];
  const totalPts = 260;
  for (let i = 0; i <= totalPts; i++) {
    const t = i / totalPts;
    const theta = t * Math.PI * 2 * spiralTurns;
    const r = akariRadiusAtT(t) + 0.0035;
    const y = yBot + t * globeH;
    spiralPts.push(new THREE.Vector3(Math.cos(theta) * r, y, Math.sin(theta) * r));
  }
  const spiralCurve = new THREE.CatmullRomCurve3(spiralPts);
  bambooParts.push(new THREE.TubeGeometry(spiralCurve, 300, 0.0046, 6, false));

  // Slim dark bamboo top & bottom collars
  const botCollar = new THREE.TorusGeometry(akariRadiusAtT(0) + 0.003, 0.014, 10, 44);
  botCollar.rotateX(Math.PI / 2);
  botCollar.translate(0, yBot + 0.004, 0);
  bambooParts.push(botCollar);

  const botInner = new THREE.CylinderGeometry(akariRadiusAtT(0) + 0.004, akariRadiusAtT(0) + 0.004, 0.024, 40, 1, true);
  botInner.translate(0, yBot + 0.012, 0);
  bambooParts.push(botInner);

  const topCollar = new THREE.TorusGeometry(akariRadiusAtT(1) + 0.002, 0.013, 10, 44);
  topCollar.rotateX(Math.PI / 2);
  topCollar.translate(0, yTop - 0.002, 0);
  bambooParts.push(topCollar);

  const bambooMesh = new THREE.Mesh(res.geo(mergeStaticGeos(bambooParts)), bambooMat);
  bambooMesh.castShadow = true;
  bambooMesh.receiveShadow = true;
  group.add(bambooMesh);

  // 3 slender matte-black bent wire tripod legs with tiny ball feet seated strictly at y = 0
  const wireMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0x232120,
      metalness: 0.72,
      roughness: 0.42,
    }),
  );
  const wireParts = [];
  const footRadius = 0.022;
  const collarR = akariRadiusAtT(0);
  const baseRotationOffset = 0.36;

  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2 + baseRotationOffset;
    const cos = Math.cos(ang);
    const sin = Math.sin(ang);

    const legCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(cos * 0.315, footRadius, sin * 0.315),
      new THREE.Vector3(cos * 0.275, 0.11, sin * 0.275),
      new THREE.Vector3(cos * 0.195, 0.215, sin * 0.195),
      new THREE.Vector3(cos * (collarR + 0.012), yBot + 0.005, sin * (collarR + 0.012)),
      new THREE.Vector3(cos * 0.06, yBot + 0.015, sin * 0.06),
    ]);
    wireParts.push(new THREE.TubeGeometry(legCurve, 28, 0.0085, 8, false));

    // Ball foot strictly seated on y = 0 (center = radius = 0.022)
    const foot = new THREE.SphereGeometry(footRadius, 14, 12);
    foot.translate(cos * 0.315, footRadius, sin * 0.315);
    wireParts.push(foot);
  }

  // Subtle central lower wire support ring & bulb socket post
  const supportRing = new THREE.TorusGeometry(0.118, 0.006, 8, 28);
  supportRing.rotateX(Math.PI / 2);
  supportRing.translate(0, yBot - 0.015, 0);
  wireParts.push(supportRing);

  const socketStem = new THREE.CylinderGeometry(0.016, 0.02, 0.18, 12);
  socketStem.translate(0, yBot + 0.10, 0);
  wireParts.push(socketStem);

  const wireMesh = new THREE.Mesh(res.geo(mergeStaticGeos(wireParts)), wireMat);
  wireMesh.castShadow = true;
  wireMesh.receiveShadow = true;
  group.add(wireMesh);

  // Subtle warm inner candle/bulb glow visible if peering into the open top collar
  const bulbMat = res.mat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.4, 1.88, 1.12),
      toneMapped: true,
    }),
  );
  const bulb = new THREE.Mesh(res.geo(new THREE.SphereGeometry(0.11, 18, 14)), bulbMat);
  bulb.position.y = 0.56;
  group.add(bulb);

  return {
    id: 'akari',
    group,
    lightOffset: new THREE.Vector3(0, 0.62, 0),
    lightColor: 0xffcf8b,
    pointIntensity: 1.25,
    spotIntensity: 0,
    spotColor: 0xffcf8b,
    useLatticeMap: false,
    glowScale: 1.05,
    shadowScale: 0.80,
    update(_dt, flicker = 1.0) {
      const lampOn = flicker > 0.01;
      bulb.visible = lampOn;
      if (lampOn) {
        paperMat.emissiveIntensity = 0.68 * flicker;
        bulbMat.color.setRGB(1.95 * flicker, 1.54 * flicker, 0.96 * flicker);
      } else {
        paperMat.emissiveIntensity = 0;
      }
    },
    dispose() {
      res.disposeAll(group);
    },
  };
}

// ============================================================================
// 4. Fairy-Light Glass Bell Cloche (walnut base + coiled copper LED fireflies)
// ============================================================================

function createWalnutTurnedTexture(maxAniso) {
  const size = 512;
  const rng = mulberry32(7331);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = '#6b4c35';
  ctx.fillRect(0, 0, size, size);

  const cx = size * 0.5;
  const cy = size * 0.5;
  for (let i = 0; i < 65; i++) {
    const r = (i / 65) * size * 0.54;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(48, 30, 18, 0.24)' : 'rgba(148, 108, 72, 0.16)';
    ctx.lineWidth = 1.4 + rng() * 3.0;
    ctx.beginPath();
    ctx.ellipse(cx + (rng() - 0.5) * 8, cy + (rng() - 0.5) * 8, r, r * (0.94 + rng() * 0.06), 0, 0, Math.PI * 2);
    ctx.stroke();
  }

  for (let i = 0; i < 240; i++) {
    const y = rng() * size;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(42, 26, 16, 0.12)' : 'rgba(155, 114, 78, 0.10)';
    ctx.fillRect(0, y, size, 1 + rng() * 2);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function buildClocheLamp(maxAniso) {
  const res = createResourceTracker();
  const group = new THREE.Group();
  group.name = 'fairyLightCloche';

  // 1) Turned warm walnut circular base with raised outer lip (seated strictly at y = 0)
  const walnutTex = res.tex(createWalnutTurnedTexture(maxAniso));
  const walnutMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: walnutTex,
      roughness: 0.44,
      metalness: 0.04,
    }),
  );
  const baseProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.395, 0.0),
    new THREE.Vector2(0.415, 0.022),
    new THREE.Vector2(0.422, 0.055),
    new THREE.Vector2(0.402, 0.088),
    new THREE.Vector2(0.418, 0.118),
    new THREE.Vector2(0.408, 0.138),
    new THREE.Vector2(0.372, 0.138),
    new THREE.Vector2(0.362, 0.112),
    new THREE.Vector2(0.0, 0.112),
  ];
  const baseMesh = new THREE.Mesh(res.geo(new THREE.LatheGeometry(baseProfile, 56)), walnutMat);
  baseMesh.castShadow = true;
  baseMesh.receiveShadow = true;
  group.add(baseMesh);

  // Subtle brushed brass groove ring cradling the glass dome lip
  const brassMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0xc9a25e,
      metalness: 0.86,
      roughness: 0.28,
    }),
  );
  const rimRing = new THREE.Mesh(res.geo(new THREE.TorusGeometry(0.356, 0.008, 10, 48)), brassMat);
  rimRing.rotation.x = Math.PI / 2;
  rimRing.position.y = 0.116;
  group.add(rimRing);

  // 2) Coiled delicate copper-brass wire garland inside the bell
  const copperMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0xb87d4b,
      metalness: 0.88,
      roughness: 0.28,
    }),
  );
  const rng = mulberry32(8219);
  const coilPts = [];
  const coilSteps = 96;
  for (let i = 0; i <= coilSteps; i++) {
    const t = i / coilSteps;
    const ang = t * Math.PI * 2 * 5.2;
    const r = (0.24 * (1 - t * 0.56) + Math.sin(t * 21.0) * 0.045) * (0.84 + 0.16 * Math.cos(t * 11.0));
    const y = 0.145 + t * 0.57 + Math.sin(t * 17.0) * 0.025;
    coilPts.push(new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
  }
  const coilCurve = new THREE.CatmullRomCurve3(coilPts);
  const wireParts = [new THREE.TubeGeometry(coilCurve, 220, 0.0052, 6, false)];

  // Delicate secondary criss-cross wire loop so the mound looks playfully full
  const subPts = [];
  for (let i = 0; i <= 36; i++) {
    const t = i / 36;
    const ang = -t * Math.PI * 2 * 2.4 + 1.1;
    const r = 0.16 * (1 - t * 0.45) + Math.sin(t * 14.0) * 0.04;
    const y = 0.155 + t * 0.44;
    subPts.push(new THREE.Vector3(Math.cos(ang) * r, y, Math.sin(ang) * r));
  }
  const subCurve = new THREE.CatmullRomCurve3(subPts);
  wireParts.push(new THREE.TubeGeometry(subCurve, 90, 0.0044, 6, false));

  const wireMesh = new THREE.Mesh(res.geo(mergeStaticGeos(wireParts)), copperMat);
  wireMesh.castShadow = true;
  group.add(wireMesh);

  // 3) 26 independently twinkling warm golden micro-LED firefly bulbs + soft halos (2 draw calls total!)
  const bulbCount = 26;
  const bulbGeo = res.geo(new THREE.SphereGeometry(0.022, 10, 8));
  const bulbMat = res.mat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      toneMapped: true,
    }),
  );
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, bulbCount);
  bulbInst.instanceMatrix.setUsage(THREE.StaticDrawUsage);

  const haloGeo = res.geo(new THREE.SphereGeometry(0.058, 10, 8));
  const haloMat = res.mat(
    new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.42,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const haloInst = new THREE.InstancedMesh(haloGeo, haloMat, bulbCount);
  haloInst.instanceMatrix.setUsage(THREE.StaticDrawUsage);

  const dummy = new THREE.Object3D();
  const bulbsMeta = [];
  const palette = [
    new THREE.Color(2.4, 1.85, 0.92), // champagne gold
    new THREE.Color(2.3, 1.56, 0.62), // warm honey amber
    new THREE.Color(2.15, 1.32, 0.46), // soft candlelight
  ];

  for (let i = 0; i < bulbCount; i++) {
    const t = 0.04 + (i / (bulbCount - 1)) * 0.91;
    const p = coilCurve.getPoint(t);
    const jitterR = 0.028;
    const pos = p.clone().add(
      new THREE.Vector3(
        (rng() - 0.5) * jitterR,
        (rng() - 0.5) * jitterR,
        (rng() - 0.5) * jitterR,
      ),
    );
    const scale = 0.78 + rng() * 0.48;
    dummy.position.copy(pos);
    dummy.scale.setScalar(scale);
    dummy.updateMatrix();
    bulbInst.setMatrixAt(i, dummy.matrix);

    dummy.scale.setScalar(scale * (0.95 + rng() * 0.35));
    dummy.updateMatrix();
    haloInst.setMatrixAt(i, dummy.matrix);

    const baseColor = palette[Math.floor(rng() * palette.length)];
    bulbsMeta.push({
      baseColor,
      phase: rng() * Math.PI * 2,
      speed: 1.5 + rng() * 2.4,
      amp: 0.28 + rng() * 0.22,
    });
    bulbInst.setColorAt(i, baseColor);
    haloInst.setColorAt(i, baseColor);
  }
  bulbInst.instanceMatrix.needsUpdate = true;
  haloInst.instanceMatrix.needsUpdate = true;
  if (bulbInst.instanceColor) bulbInst.instanceColor.needsUpdate = true;
  if (haloInst.instanceColor) haloInst.instanceColor.needsUpdate = true;
  group.add(haloInst);
  group.add(bulbInst);

  // Soft unifying warm hearth glow core inside the coil
  const innerGlowMat = res.mat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(1.0, 0.68, 0.28),
      transparent: true,
      opacity: 0.14,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const innerGlow = new THREE.Mesh(res.geo(new THREE.SphereGeometry(0.24, 18, 14)), innerGlowMat);
  innerGlow.position.y = 0.38;
  group.add(innerGlow);

  // 4) Clear glossy glass bell dome with tiny top glass finial knob
  // Uses transparent clearcoat glass (no transmission pass) so every twinkling bulb & halo reads crystal clear!
  const bellProfile = [
    new THREE.Vector2(0.352, 0.112),
    new THREE.Vector2(0.355, 0.155),
    new THREE.Vector2(0.355, 0.56),
    new THREE.Vector2(0.342, 0.64),
    new THREE.Vector2(0.312, 0.72),
    new THREE.Vector2(0.258, 0.795),
    new THREE.Vector2(0.184, 0.855),
    new THREE.Vector2(0.095, 0.892),
    new THREE.Vector2(0.032, 0.902),
    new THREE.Vector2(0.024, 0.922),
    new THREE.Vector2(0.056, 0.962),
    new THREE.Vector2(0.058, 0.992),
    new THREE.Vector2(0.038, 1.028),
    new THREE.Vector2(0.0, 1.042),
  ];
  const glassMat = res.mat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.16,
      roughness: 0.05,
      metalness: 0.0,
      ior: 1.5,
      reflectivity: 0.92,
      clearcoat: 1.0,
      clearcoatRoughness: 0.04,
      envMapIntensity: 1.15,
      depthWrite: false,
      side: THREE.FrontSide,
    }),
  );
  const bellMesh = new THREE.Mesh(res.geo(new THREE.LatheGeometry(bellProfile, 56)), glassMat);
  bellMesh.renderOrder = 3;
  group.add(bellMesh);

  // Faint refractive rim lip where glass dome meets the walnut base
  const glassLipMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0xf4f0e8,
      transparent: true,
      opacity: 0.34,
      roughness: 0.08,
      metalness: 0.05,
      depthWrite: false,
    }),
  );
  const glassLip = new THREE.Mesh(res.geo(new THREE.TorusGeometry(0.352, 0.0085, 10, 48)), glassLipMat);
  glassLip.rotation.x = Math.PI / 2;
  glassLip.position.y = 0.125;
  group.add(glassLip);

  let twinkleTime = 0;
  const tmpColor = new THREE.Color();

  return {
    id: 'cloche',
    group,
    lightOffset: new THREE.Vector3(0, 0.44, 0),
    lightColor: 0xffca7a,
    pointIntensity: 1.15,
    spotIntensity: 0,
    spotColor: 0xffca7a,
    useLatticeMap: false,
    glowScale: 0.92,
    shadowScale: 0.86,
    update(dt, flicker = 1.0, reducedMotion = false) {
      const lampOn = flicker > 0.01;
      bulbInst.visible = lampOn;
      haloInst.visible = lampOn;
      innerGlow.visible = lampOn;
      if (!lampOn) return;

      if (!reducedMotion && dt) {
        twinkleTime += dt;
      }
      innerGlowMat.opacity = 0.14 * flicker;
      haloMat.opacity = 0.44 * Math.min(1.2, flicker);

      for (let i = 0; i < bulbCount; i++) {
        const meta = bulbsMeta[i];
        const pulse = reducedMotion
          ? 1.0
          : 0.92 + Math.sin(twinkleTime * meta.speed + meta.phase) * meta.amp + Math.sin(twinkleTime * meta.speed * 0.47 + meta.phase * 1.7) * 0.12;
        const m = Math.max(0.25, pulse) * flicker;
        tmpColor.copy(meta.baseColor).multiplyScalar(m);
        bulbInst.setColorAt(i, tmpColor);

        tmpColor.multiplyScalar(0.68);
        haloInst.setColorAt(i, tmpColor);
      }
      if (bulbInst.instanceColor) bulbInst.instanceColor.needsUpdate = true;
      if (haloInst.instanceColor) haloInst.instanceColor.needsUpdate = true;
    },
    dispose() {
      res.disposeAll(group);
    },
  };
}

// ============================================================================
// 5. Vintage Lily-of-the-Valley / Blossom Desk Lamp
// ============================================================================

function createSageCeramicTex(maxAniso) {
  const size = 256;
  const rng = mulberry32(5113);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#8b9c87';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 600; i++) {
    const x = rng() * size;
    const y = rng() * size;
    ctx.fillStyle = rng() > 0.45 ? 'rgba(232,240,228,0.12)' : 'rgba(62,76,58,0.16)';
    ctx.fillRect(x, y, 2, 2);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = maxAniso;
  return tex;
}

function createBlossomShadeTextures(maxAniso) {
  const w = 512;
  const h = 256;

  // Color map: creamy ivory transitioning to soft blush-rose at scalloped ruffled petal tips
  const col = document.createElement('canvas');
  col.width = w;
  col.height = h;
  const cCtx = col.getContext('2d');
  const cg = cCtx.createLinearGradient(0, 0, 0, h);
  cg.addColorStop(0.0, '#faf0eb');
  cg.addColorStop(0.45, '#f9e7df');
  cg.addColorStop(0.82, '#f6d5c9');
  cg.addColorStop(1.0, '#ecc0b4');
  cCtx.fillStyle = cg;
  cCtx.fillRect(0, 0, w, h);

  // Subtle translucent petal ribs (6 lobes)
  for (let i = 0; i < 6; i++) {
    const cx = ((i + 0.5) / 6) * w;
    const g = cCtx.createLinearGradient(cx - 20, 0, cx + 20, 0);
    g.addColorStop(0, 'rgba(195,148,136,0.0)');
    g.addColorStop(0.5, 'rgba(255,250,246,0.34)');
    g.addColorStop(1, 'rgba(195,148,136,0.0)');
    cCtx.fillStyle = g;
    cCtx.fillRect(cx - 20, 0, 40, h);

    // Subtle groove between petals
    const vx = (i / 6) * w;
    cCtx.fillStyle = 'rgba(182, 134, 122, 0.22)';
    cCtx.fillRect(vx - 1.5, 0, 3, h);
  }

  // Emissive map: glowing peach-ivory heart radiating through blush tips
  const em = document.createElement('canvas');
  em.width = w;
  em.height = h;
  const eCtx = em.getContext('2d');
  const eg = eCtx.createLinearGradient(0, 0, 0, h);
  eg.addColorStop(0.0, '#ffd4a0');
  eg.addColorStop(0.48, '#ffe6c4');
  eg.addColorStop(0.85, '#f5b89e');
  eg.addColorStop(1.0, '#dc9884');
  eCtx.fillStyle = eg;
  eCtx.fillRect(0, 0, w, h);

  const colorTex = new THREE.CanvasTexture(col);
  colorTex.colorSpace = THREE.SRGBColorSpace;
  colorTex.wrapS = THREE.RepeatWrapping;
  colorTex.wrapT = THREE.ClampToEdgeWrapping;
  colorTex.anisotropy = maxAniso;

  const emissiveTex = new THREE.CanvasTexture(em);
  emissiveTex.colorSpace = THREE.SRGBColorSpace;
  emissiveTex.wrapS = THREE.RepeatWrapping;
  emissiveTex.wrapT = THREE.ClampToEdgeWrapping;
  emissiveTex.anisotropy = maxAniso;

  return { colorTex, emissiveTex };
}

function createScallopedSaucerGeometry(lobes = 10, radialSegs = 96, ringSegs = 14) {
  const positions = [];
  const uvs = [];
  const indices = [];
  // Build closed underside + top rim saucer strictly seated at y = 0
  const maxR = 0.285;
  const profile = [];
  for (let j = 0; j <= ringSegs; j++) {
    const t = j / ringSegs;
    let r;
    let y;
    if (t < 0.32) {
      const s = t / 0.32;
      r = 0.0 + s * 0.215;
      y = 0.0;
    } else if (t < 0.62) {
      const s = (t - 0.32) / 0.30;
      r = 0.215 + s * 0.07;
      y = Math.pow(s, 1.55) * 0.095;
    } else if (t < 0.72) {
      const s = (t - 0.62) / 0.10;
      r = 0.285 - s * 0.022;
      y = 0.095 + Math.sin(s * Math.PI) * 0.012;
    } else {
      const s = (t - 0.72) / 0.28;
      r = 0.263 * (1 - s);
      y = 0.095 * (1 - s) + 0.055 * s + Math.sin(s * Math.PI * 0.5) * 0.042;
    }
    profile.push({ r, y, scallopWeight: Math.max(0, (r - 0.16) / (maxR - 0.16)) });
  }

  for (let j = 0; j <= ringSegs; j++) {
    const p = profile[j];
    for (let i = 0; i <= radialSegs; i++) {
      const u = i / radialSegs;
      const theta = u * Math.PI * 2;
      const wave = Math.cos(theta * lobes);
      const r = p.r * (1 + 0.075 * wave * p.scallopWeight);
      const y = p.y + (j >= ringSegs * 0.48 && j <= ringSegs * 0.8 ? 0.008 * wave * p.scallopWeight : 0);
      positions.push(Math.cos(theta) * r, y, Math.sin(theta) * r);
      uvs.push(Math.cos(theta) * r * 1.8 + 0.5, Math.sin(theta) * r * 1.8 + 0.5);
    }
  }

  const stride = radialSegs + 1;
  for (let j = 0; j < ringSegs; j++) {
    for (let i = 0; i < radialSegs; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Build a drooping 6-petal fluted bell-flower glass shade oriented along local -Y from origin */
function createBellFlowerGeometry(petals = 6, radialSegs = 96, ringSegs = 22) {
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let j = 0; j <= ringSegs; j++) {
    const v = j / ringSegs; // 0 = calyx neck (top, y=0), 1 = scalloped ruffled petal tip (bottom, y=-0.30)
    // Graceful lily-of-the-valley bell curve flaring out softly into ruffled petals
    const baseR = 0.036 + Math.pow(v, 0.72) * 0.145 + Math.pow(v, 3.2) * 0.088;
    const baseY = -v * 0.285;
    const fluteAmp = Math.pow(v, 1.35) * 0.042;

    for (let i = 0; i <= radialSegs; i++) {
      const u = i / radialSegs;
      const theta = u * Math.PI * 2;
      const lobe = Math.abs(Math.sin(theta * petals * 0.5));
      const r = baseR + lobe * fluteAmp;
      // Scalloped petal tips drop lower at each petal center and tuck up at creases
      const y = baseY - (lobe - 0.5) * Math.pow(v, 2.2) * 0.052;
      positions.push(Math.cos(theta) * r, y, Math.sin(theta) * r);
      uvs.push(u, v);
    }
  }

  const stride = radialSegs + 1;
  for (let j = 0; j < ringSegs; j++) {
    for (let i = 0; i < radialSegs; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

/** Build a gently arched lance-shaped botanical leaf */
function createCurledLeafGeometry(length = 0.34, width = 0.082) {
  const segsU = 12;
  const segsV = 4;
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let j = 0; j <= segsU; j++) {
    const t = j / segsU;
    const profW = Math.sin(t * Math.PI) * width * (1 - t * 0.18);
    const spineY = t * length * 0.88 - Math.pow(t, 2.4) * length * 0.24;
    const spineZ = Math.pow(t, 1.55) * length * 0.42;

    for (let i = 0; i <= segsV; i++) {
      const s = i / segsV; // 0..1 across width
      const wOff = (s - 0.5) * profW;
      const cupY = Math.abs(s - 0.5) * 0.022 * Math.sin(t * Math.PI);
      positions.push(wOff, spineY + cupY, spineZ);
      uvs.push(s, t);
    }
  }

  const stride = segsV + 1;
  for (let j = 0; j < segsU; j++) {
    for (let i = 0; i < segsV; i++) {
      const a = j * stride + i;
      const b = a + 1;
      const c = a + stride;
      const d = c + 1;
      indices.push(a, c, b);
      indices.push(b, c, d);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

function buildFlowerLamp(maxAniso) {
  const res = createResourceTracker();
  const group = new THREE.Group();
  group.name = 'lilyFlowerLamp';

  const baseCenterX = 0.09;
  const baseCenterZ = -0.05;

  // 1) Scalloped sage-green glazed ceramic saucer base seated strictly at y = 0
  const sageTex = res.tex(createSageCeramicTex(maxAniso));
  const saucerMat = res.mat(
    new THREE.MeshPhysicalMaterial({
      color: 0xffffff,
      map: sageTex,
      roughness: 0.34,
      metalness: 0.0,
      clearcoat: 0.32,
      clearcoatRoughness: 0.28,
      envMapIntensity: 0.65,
    }),
  );
  const saucerGeo = res.geo(createScallopedSaucerGeometry(10, 96, 22));
  saucerGeo.translate(baseCenterX, 0, baseCenterZ);
  const saucerMesh = new THREE.Mesh(saucerGeo, saucerMat);
  saucerMesh.castShadow = true;
  saucerMesh.receiveShadow = true;
  group.add(saucerMesh);

  // 2) Graceful arched antique-brass gooseneck stem + tiny secondary bud sprig + calyx cups
  const brassRoughTex = res.tex(createBrushedMetalTex(maxAniso));
  const brassMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0xc9a25e,
      metalness: 0.86,
      roughness: 0.28,
      roughnessMap: brassRoughTex,
    }),
  );
  const brassParts = [];

  // Base brass socket collar
  const socketCollar = new THREE.CylinderGeometry(0.042, 0.068, 0.072, 28);
  socketCollar.translate(baseCenterX, 0.125, baseCenterZ);
  brassParts.push(socketCollar);

  const socketBead = new THREE.TorusGeometry(0.044, 0.011, 10, 28);
  socketBead.rotateX(Math.PI / 2);
  socketBead.translate(baseCenterX, 0.16, baseCenterZ);
  brassParts.push(socketBead);

  // Main gracefully arched lily-of-the-valley stem curving forward-left
  const mainStemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(baseCenterX, 0.145, baseCenterZ),
    new THREE.Vector3(baseCenterX + 0.04, 0.48, baseCenterZ - 0.05),
    new THREE.Vector3(baseCenterX - 0.02, 0.88, baseCenterZ - 0.04),
    new THREE.Vector3(-0.08, 1.12, 0.01),
    new THREE.Vector3(-0.22, 1.03, 0.08),
    new THREE.Vector3(-0.25, 0.91, 0.11),
  ]);
  brassParts.push(new THREE.TubeGeometry(mainStemCurve, 48, 0.02, 12, false));

  // Secondary dainty sprig branching softly to the right with a tiny unopened bud
  const budStemCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(baseCenterX + 0.03, 0.38, baseCenterZ - 0.04),
    new THREE.Vector3(0.24, 0.62, 0.03),
    new THREE.Vector3(0.29, 0.72, 0.08),
    new THREE.Vector3(0.26, 0.64, 0.12),
  ]);
  brassParts.push(new THREE.TubeGeometry(budStemCurve, 24, 0.011, 8, false));

  // Brass blossom calyx cup positioned at main stem tip, aligned to stem end tangent
  const tipPos = mainStemCurve.getPoint(1);
  const tipTangent = mainStemCurve.getTangent(1).normalize();
  // Orient local -Y along tipTangent (downward drooping direction)
  const bellQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), tipTangent);
  const calyxGeo = new THREE.CylinderGeometry(0.036, 0.082, 0.068, 24);
  calyxGeo.translate(0, -0.02, 0);
  calyxGeo.applyQuaternion(bellQuat);
  calyxGeo.translate(tipPos.x, tipPos.y, tipPos.z);
  brassParts.push(calyxGeo);

  const budTipPos = budStemCurve.getPoint(1);
  const budTipTan = budStemCurve.getTangent(1).normalize();
  const budQuat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), budTipTan);
  const budCap = new THREE.CylinderGeometry(0.016, 0.034, 0.028, 14);
  budCap.translate(0, -0.01, 0);
  budCap.applyQuaternion(budQuat);
  budCap.translate(budTipPos.x, budTipPos.y, budTipPos.z);
  brassParts.push(budCap);

  // Subtle brass rim accent around saucer edge collar
  const baseAccentRing = new THREE.TorusGeometry(0.072, 0.008, 8, 28);
  baseAccentRing.rotateX(Math.PI / 2);
  baseAccentRing.translate(baseCenterX, 0.095, baseCenterZ);
  brassParts.push(baseAccentRing);

  const brassMesh = new THREE.Mesh(res.geo(mergeStaticGeos(brassParts)), brassMat);
  brassMesh.castShadow = true;
  brassMesh.receiveShadow = true;
  group.add(brassMesh);

  // 3) Curled botanical sage-green leaf accents cradling the lower stem
  const leafMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0x6e8266,
      roughness: 0.52,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );
  const leafParts = [];
  const leaf1 = createCurledLeafGeometry(0.42, 0.115);
  leaf1.rotateY(0.55);
  leaf1.rotateX(0.18);
  leaf1.translate(baseCenterX - 0.01, 0.125, baseCenterZ + 0.01);
  leafParts.push(leaf1);

  const leaf2 = createCurledLeafGeometry(0.32, 0.095);
  leaf2.rotateY(-1.85);
  leaf2.rotateX(0.28);
  leaf2.translate(baseCenterX + 0.02, 0.13, baseCenterZ - 0.01);
  leafParts.push(leaf2);

  const leaf3 = createCurledLeafGeometry(0.22, 0.07);
  leaf3.rotateY(2.4);
  leaf3.rotateX(0.2);
  leaf3.translate(baseCenterX - 0.015, 0.34, baseCenterZ - 0.04);
  leafParts.push(leaf3);

  const leavesMesh = new THREE.Mesh(res.geo(mergeStaticGeos(leafParts)), leafMat);
  leavesMesh.castShadow = true;
  leavesMesh.receiveShadow = true;
  group.add(leavesMesh);

  // 4) Drooping frosted blush-ivory scalloped bell-flower glass shade
  const { colorTex: petalColorTex, emissiveTex: petalEmissiveTex } = createBlossomShadeTextures(maxAniso);
  res.tex(petalColorTex);
  res.tex(petalEmissiveTex);

  const blossomMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      map: petalColorTex,
      emissive: new THREE.Color(0xffc896),
      emissiveMap: petalEmissiveTex,
      emissiveIntensity: 0.66,
      roughness: 0.36,
      metalness: 0.0,
      side: THREE.DoubleSide,
    }),
  );

  const bellGroup = new THREE.Group();
  bellGroup.position.copy(tipPos);
  bellGroup.quaternion.copy(bellQuat);

  const mainBell = new THREE.Mesh(res.geo(createBellFlowerGeometry(6, 96, 22)), blossomMat);
  mainBell.position.y = -0.022;
  mainBell.castShadow = true;
  mainBell.receiveShadow = true;
  bellGroup.add(mainBell);

  // Tiny glowing warm pearl bulb visible inside the scalloped bell flower
  const pearlLitMat = res.mat(
    new THREE.MeshBasicMaterial({
      color: new THREE.Color(2.3, 1.84, 1.2),
      toneMapped: true,
    }),
  );
  const pearlUnlitMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0xf4ece4,
      roughness: 0.25,
      metalness: 0.0,
    }),
  );
  const pearlBulb = new THREE.Mesh(res.geo(new THREE.SphereGeometry(0.068, 20, 16)), pearlLitMat);
  pearlBulb.position.y = -0.17;
  bellGroup.add(pearlBulb);
  group.add(bellGroup);

  // Cute secondary tiny blush bud drooping off the right sprig
  const budMat = res.mat(
    new THREE.MeshStandardMaterial({
      color: 0xf9e4db,
      emissive: new THREE.Color(0xffcfa2),
      emissiveIntensity: 0.46,
      roughness: 0.32,
      metalness: 0.0,
    }),
  );
  const budMesh = new THREE.Mesh(res.geo(new THREE.SphereGeometry(0.056, 16, 14)), budMat);
  budMesh.scale.set(0.84, 1.24, 0.84);
  const budOffset = new THREE.Vector3(0, -0.055, 0).applyQuaternion(budQuat);
  budMesh.position.copy(budTipPos).add(budOffset);
  budMesh.quaternion.copy(budQuat);
  budMesh.castShadow = true;
  group.add(budMesh);

  // Exact lightOffset computed straight from the drooping pearl bulb's local position
  const lightOffset = new THREE.Vector3(0, -0.19, 0).applyQuaternion(bellQuat).add(tipPos);

  return {
    id: 'flower',
    group,
    lightOffset,
    lightColor: 0xffc492,
    pointIntensity: 1.22,
    spotIntensity: 0,
    spotColor: 0xffc492,
    useLatticeMap: false,
    glowScale: 0.84,
    shadowScale: 0.74,
    update(_dt, flicker = 1.0) {
      const lampOn = flicker > 0.01;
      pearlBulb.material = lampOn ? pearlLitMat : pearlUnlitMat;
      if (lampOn) {
        blossomMat.emissiveIntensity = 0.66 * flicker;
        budMat.emissiveIntensity = 0.46 * flicker;
        pearlLitMat.color.setRGB(1.85 * flicker, 1.50 * flicker, 1.02 * flicker);
      } else {
        blossomMat.emissiveIntensity = 0;
        budMat.emissiveIntensity = 0;
      }
    },
    dispose() {
      res.disposeAll(group);
    },
  };
}

// ============================================================================
// Factory Entry Point
// ============================================================================

const LAMP_BUILDERS = {
  lattice: buildLatticeLamp,
  mushroom: buildMushroomLamp,
  akari: buildAkariLamp,
  cloche: buildClocheLamp,
  flower: buildFlowerLamp,
};

/**
 * Create a high-craft procedural cozy desk lamp seated strictly at local y = 0.
 *
 * @param {'lattice'|'mushroom'|'akari'|'cloche'|'flower'} styleId
 * @param {{ maxAniso?: number, shadowTex?: THREE.Texture | null, booksTopY?: number }} [opts]
 */
export function createLamp(styleId, { maxAniso = 4, shadowTex: _shadowTex = null, booksTopY: _booksTopY = 0.40 } = {}) {
  const safeId = Object.prototype.hasOwnProperty.call(LAMP_BUILDERS, styleId) ? styleId : 'lattice';
  return LAMP_BUILDERS[safeId](maxAniso);
}
