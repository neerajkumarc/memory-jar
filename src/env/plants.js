import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/**
 * Deterministic Mulberry32 PRNG so every procedural plant stays hand-styled and reproducible.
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
 * Configure a CanvasTexture with wrapping, tiling, anisotropy, and color space.
 * @param {THREE.Texture} tex
 * @param {number} rx
 * @param {number} ry
 * @param {number} maxAniso
 * @param {boolean} isSRGB
 */
function cfgTex(tex, rx, ry, maxAniso, isSRGB) {
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(rx, ry);
  tex.anisotropy = Math.max(1, maxAniso || 1);
  tex.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Merge BufferGeometries sharing one material into a single draw call. */
function mergeStaticGeos(geos) {
  const normalized = geos.map((g) => {
    const out = g.index ? g.toNonIndexed() : g.clone();
    for (const key of Object.keys(out.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') out.deleteAttribute(key);
    }
    if (!out.attributes.normal) out.computeVertexNormals();
    if (!out.attributes.uv) {
      const n = out.attributes.position.count;
      out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
    }
    g.dispose();
    return out;
  });
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  return merged;
}

/** Tracks geometries, materials, and textures owned by one plant instance for clean disposal. */
function createDisposer() {
  const geos = new Set();
  const mats = new Set();
  const texs = new Set();
  return {
    geo(g) {
      if (g) geos.add(g);
      return g;
    },
    mat(m) {
      if (m) mats.add(m);
      return m;
    },
    tex(t) {
      if (t) texs.add(t);
      return t;
    },
    dispose() {
      for (const g of geos) g.dispose?.();
      for (const m of mats) m.dispose?.();
      for (const t of texs) t.dispose?.();
      geos.clear();
      mats.clear();
      texs.clear();
    },
  };
}

/**
 * Patch a MeshStandardMaterial with gentle organic breeze sway driven by uWindTime.
 * @param {THREE.MeshStandardMaterial} mat
 * @param {{ value: number }} uWindTime
 * @param {{ key: string, ampX: number, ampZ: number, freq?: number, heightMin?: number, heightMax?: number, instanced?: boolean, phaseScale?: number }} opts
 */
function applyWindShader(mat, uWindTime, opts) {
  const {
    key,
    ampX,
    ampZ,
    freq = 1.05,
    heightMin = 0.02,
    heightMax = 0.48,
    instanced = false,
    phaseScale = 4.6,
  } = opts;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uWindTime = uWindTime;
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
         uniform float uWindTime;`,
      )
      .replace(
        '#include <begin_vertex>',
        instanced
          ? `#include <begin_vertex>
             vec3 mjRefPos = position;
             #ifdef USE_INSTANCING
               mjRefPos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
             #endif
             float mjHWeight = smoothstep(${heightMin.toFixed(3)}, ${heightMax.toFixed(3)}, mjRefPos.y);
             float mjPhase = mjRefPos.x * ${phaseScale.toFixed(2)} + mjRefPos.z * ${(phaseScale * 0.92).toFixed(2)} + mjRefPos.y * 2.4;
             float mjLocal = smoothstep(0.0, 0.14, length(position));
             transformed.x += sin(uWindTime * ${freq.toFixed(2)} + mjPhase) * ${ampX.toFixed(4)} * mjHWeight * (0.65 + 0.35 * mjLocal);
             transformed.z += cos(uWindTime * ${(freq * 0.84).toFixed(2)} + mjPhase * 1.18) * ${ampZ.toFixed(4)} * mjHWeight * (0.65 + 0.35 * mjLocal);`
          : `#include <begin_vertex>
             float mjHWeight = smoothstep(${heightMin.toFixed(3)}, ${heightMax.toFixed(3)}, position.y);
             float mjPhase = position.x * ${phaseScale.toFixed(2)} + position.z * ${(phaseScale * 0.92).toFixed(2)} + position.y * 2.5;
             transformed.x += sin(uWindTime * ${freq.toFixed(2)} + mjPhase) * ${ampX.toFixed(4)} * mjHWeight;
             transformed.z += cos(uWindTime * ${(freq * 0.82).toFixed(2)} + mjPhase * 1.2) * ${ampZ.toFixed(4)} * mjHWeight;`,
      );
  };
  mat.customProgramCacheKey = () => key;
  mat.needsUpdate = true;
  return mat;
}

/**
 * Create wheel-thrown ceramic albedo + roughness textures with optional speckles,
 * glaze gradient, throwing rings, mineral rim weathering, or warm unglazed foot band.
 */
function makeCeramicTextures(maxAniso, opts) {
  const {
    seed = 9913,
    stops = [[0.0, '#eae3d6'], [0.65, '#dfd5c5'], [1.0, '#cfc3b0']],
    speckleCount = 900,
    speckleColor = 'rgba(98,82,66,0.42)',
    lightSpeckleColor = 'rgba(250,245,235,0.30)',
    ringAlpha = 0.055,
    rimWash = null,
    footBand = null,
    crazing = false,
    baseRough = 0.82,
    size = 512,
  } = opts;

  const rng = mulberry32(seed);
  const col = document.createElement('canvas');
  col.width = size;
  col.height = size;
  const cCtx = col.getContext('2d');

  const rgh = document.createElement('canvas');
  rgh.width = size;
  rgh.height = size;
  const rCtx = rgh.getContext('2d');

  const g = cCtx.createLinearGradient(0, 0, 0, size);
  for (const [stop, hex] of stops) g.addColorStop(stop, hex);
  cCtx.fillStyle = g;
  cCtx.fillRect(0, 0, size, size);

  const rv = Math.round(Math.max(40, Math.min(250, baseRough * 255)));
  rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
  rCtx.fillRect(0, 0, size, size);

  // Subtle horizontal wheel-thrown ceramic rings
  for (let y = 0; y < size; y += 3) {
    cCtx.fillStyle = rng() > 0.5
      ? `rgba(255,252,245,${ringAlpha.toFixed(3)})`
      : `rgba(110,94,76,${(ringAlpha * 0.85).toFixed(3)})`;
    cCtx.fillRect(0, y, size, 1 + rng() * 2);

    const dr = rng() > 0.5 ? 10 : -10;
    const rvr = Math.max(30, Math.min(252, rv + dr));
    rCtx.fillStyle = `rgba(${rvr},${rvr},${rvr},0.28)`;
    rCtx.fillRect(0, y, size, 2);
  }

  // Optional delicate celadon glaze crazing lines
  if (crazing) {
    cCtx.strokeStyle = 'rgba(255,252,244,0.16)';
    cCtx.lineWidth = 0.8;
    for (let i = 0; i < 42; i++) {
      let x = rng() * size;
      let y = rng() * size;
      cCtx.beginPath();
      cCtx.moveTo(x, y);
      const steps = 4 + Math.floor(rng() * 4);
      for (let s = 0; s < steps; s++) {
        x += (rng() - 0.5) * 65;
        y += (rng() - 0.5) * 58;
        cCtx.lineTo(x, y);
      }
      cCtx.stroke();
    }
  }

  // Optional soft mineral efflorescence near terracotta lip (top of UV / v -> 1)
  if (rimWash) {
    const mg = cCtx.createLinearGradient(0, 0, 0, size * 0.34);
    mg.addColorStop(0.0, rimWash);
    mg.addColorStop(0.5, 'rgba(223,210,196,0.22)');
    mg.addColorStop(1.0, 'rgba(223,210,196,0.0)');
    cCtx.fillStyle = mg;
    cCtx.fillRect(0, 0, size, size * 0.34);

    // Subtle chalky blotches
    for (let i = 0; i < 48; i++) {
      const bx = rng() * size;
      const by = rng() * size * 0.32;
      const br = 8 + rng() * 26;
      const bg = cCtx.createRadialGradient(bx, by, 0, bx, by, br);
      bg.addColorStop(0, 'rgba(236,225,212,0.18)');
      bg.addColorStop(1, 'rgba(236,225,212,0.0)');
      cCtx.fillStyle = bg;
      cCtx.beginPath();
      cCtx.arc(bx, by, br, 0, Math.PI * 2);
      cCtx.fill();
    }
  }

  // Optional warm unglazed toasted stoneware foot band
  if (footBand) {
    const fy = size * 0.88;
    cCtx.fillStyle = footBand;
    cCtx.fillRect(0, fy, size, size - fy);
    rCtx.fillStyle = 'rgb(240,240,240)';
    rCtx.fillRect(0, fy, size, size - fy);
  }

  // Natural iron speckles & subtle mineral grain
  for (let i = 0; i < speckleCount; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.55 + rng() * 1.85;
    cCtx.fillStyle = rng() > 0.28 ? speckleColor : lightSpeckleColor;
    cCtx.beginPath();
    cCtx.arc(x, y, r, 0, Math.PI * 2);
    cCtx.fill();

    rCtx.fillStyle = 'rgba(210,210,210,0.45)';
    rCtx.beginPath();
    rCtx.arc(x, y, r, 0, Math.PI * 2);
    rCtx.fill();
  }

  return {
    colorMap: cfgTex(new THREE.CanvasTexture(col), 1, 1, maxAniso, true),
    roughnessMap: cfgTex(new THREE.CanvasTexture(rgh), 1, 1, maxAniso, false),
  };
}

/** Organic bark texture (optional horizontal cherry lenticels or moss flecks at base) */
function makeBarkTextures(maxAniso, { seed = 2111, base = '#5a3b30', dark = '#3b251c', lenticel = null, moss = null } = {}) {
  const size = 256;
  const rng = mulberry32(seed);
  const col = document.createElement('canvas');
  col.width = size;
  col.height = size;
  const ctx = col.getContext('2d');

  ctx.fillStyle = base;
  ctx.fillRect(0, 0, size, size);

  // Subtle vertical bark fissures
  for (let i = 0; i < 180; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const w = 1.2 + rng() * 4.5;
    const h = 18 + rng() * 58;
    ctx.fillStyle = rng() > 0.35 ? dark : 'rgba(255,244,230,0.08)';
    ctx.globalAlpha = 0.16 + rng() * 0.28;
    ctx.fillRect(x, y, w, h);
  }
  ctx.globalAlpha = 1;

  // Classic cherry-bark horizontal lenticels
  if (lenticel) {
    ctx.fillStyle = lenticel;
    for (let i = 0; i < 95; i++) {
      const x = rng() * size;
      const y = rng() * size;
      const w = 12 + rng() * 28;
      const h = 1.2 + rng() * 2.2;
      ctx.globalAlpha = 0.24 + rng() * 0.3;
      ctx.fillRect(x, y, w, h);
    }
    ctx.globalAlpha = 1;
  }

  // Soft mossy flecks near trunk base
  if (moss) {
    for (let i = 0; i < 24; i++) {
      const x = rng() * size;
      const y = size * (0.65 + rng() * 0.35);
      const r = 6 + rng() * 18;
      const mg = ctx.createRadialGradient(x, y, 0, x, y, r);
      mg.addColorStop(0, moss);
      mg.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = mg;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  const rgh = document.createElement('canvas');
  rgh.width = size;
  rgh.height = size;
  const rCtx = rgh.getContext('2d');
  rCtx.fillStyle = 'rgb(225,225,225)';
  rCtx.fillRect(0, 0, size, size);
  for (let i = 0; i < 220; i++) {
    const v = 185 + Math.floor(rng() * 65);
    rCtx.fillStyle = `rgb(${v},${v},${v})`;
    rCtx.fillRect(rng() * size, rng() * size, 3 + rng() * 8, 8 + rng() * 28);
  }

  return {
    colorMap: cfgTex(new THREE.CanvasTexture(col), 1, 2, maxAniso, true),
    roughnessMap: cfgTex(new THREE.CanvasTexture(rgh), 1, 2, maxAniso, false),
  };
}

/** Velvety mossy soil mound texture blending rich loam & organic olive-sage moss cushions */
function makeMossSoilTexture(maxAniso, { seed = 5501, mossBase = '#6b7d53', mossLight = '#899c66', soil = '#3d2f23' } = {}) {
  const size = 256;
  const rng = mulberry32(seed);
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  ctx.fillStyle = soil;
  ctx.fillRect(0, 0, size, size);

  // Soft mottled moss patches
  for (let i = 0; i < 75; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 14 + rng() * 38;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, rng() > 0.35 ? mossBase : mossLight);
    g.addColorStop(1, 'rgba(61,47,35,0)');
    ctx.globalAlpha = 0.55 + rng() * 0.4;
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  // Fine velvety tuft stipples
  for (let i = 0; i < 1600; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 0.7 + rng() * 1.9;
    ctx.fillStyle = rng() > 0.48 ? mossLight : rng() > 0.3 ? mossBase : soil;
    ctx.globalAlpha = 0.32 + rng() * 0.35;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  return cfgTex(new THREE.CanvasTexture(c), 1, 1, maxAniso, true);
}

/**
 * Build a smoothly tapered, subtly gnarled branch geometry along a CatmullRomCurve3.
 * Produces organic bonsai trunks, flared nebari roots, and fine twig tips.
 */
function buildTaperedBranchGeo(curve, rStart, rEnd, tubularSegs = 20, radialSegs = 10, opts = {}) {
  const { rootFlare = 0.0, gnarl = 0.0, seed = 101 } = opts;
  const rng = mulberry32(seed);
  const gnarlPhase = rng() * Math.PI * 2;
  const frames = curve.computeFrenetFrames(tubularSegs, false);
  const positions = [];
  const uvs = [];
  const indices = [];

  for (let i = 0; i <= tubularSegs; i++) {
    const t = i / tubularSegs;
    const p = curve.getPointAt(t);
    const N = frames.normals[i];
    const B = frames.binormals[i];
    const flare = rootFlare > 0 ? Math.pow(Math.max(0, 1 - t * 3.8), 2.2) * rootFlare : 0;
    const baseR = rStart * Math.pow(1 - t, 0.78) + rEnd * t + flare;

    for (let j = 0; j <= radialSegs; j++) {
      const u = j / radialSegs;
      const theta = u * Math.PI * 2;
      const rootWave = flare > 0 ? (1 + 0.18 * Math.sin(theta * 4 + t * 5)) : 1;
      const bump = gnarl > 0 ? (1 + gnarl * Math.sin(t * 17 + theta * 2.0 + gnarlPhase)) : 1;
      const r = Math.max(0.002, baseR * rootWave * bump);
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);

      positions.push(
        p.x + r * (cosT * N.x + sinT * B.x),
        p.y + r * (cosT * N.y + sinT * B.y),
        p.z + r * (cosT * N.z + sinT * B.z),
      );
      uvs.push(u, t);
    }
  }

  const stride = radialSegs + 1;
  for (let i = 0; i < tubularSegs; i++) {
    for (let j = 0; j < radialSegs; j++) {
      const a = i * stride + j;
      const b = (i + 1) * stride + j;
      const c = (i + 1) * stride + (j + 1);
      const d = i * stride + (j + 1);
      indices.push(a, b, d, b, c, d);
    }
  }

  // Close the tip cleanly so no hollow cut shows from above
  const tipCenterIdx = positions.length / 3;
  const endPt = curve.getPointAt(1);
  positions.push(endPt.x, endPt.y, endPt.z);
  uvs.push(0.5, 1.0);
  const lastRow = tubularSegs * stride;
  for (let j = 0; j < radialSegs; j++) {
    indices.push(lastRow + j, tipCenterIdx, lastRow + j + 1);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ---- Cached GLTF template for 'pothos' so swapping back is instant ----
let _pothosCache = null;
let _pothosLoadPromise = null;

function loadPothosLeavesTemplate(loadingManager) {
  if (_pothosCache) return Promise.resolve(_pothosCache);
  if (_pothosLoadPromise) return _pothosLoadPromise;

  const loader = new GLTFLoader(loadingManager);
  _pothosLoadPromise = new Promise((resolve, reject) => {
    loader.load(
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
        });
        if (!leavesMesh) {
          _pothosLoadPromise = null;
          reject(new Error('potted_plant_02_leaves mesh missing from GLTF'));
          return;
        }
        _pothosCache = leavesMesh;
        resolve(leavesMesh);
      },
      undefined,
      (err) => {
        _pothosLoadPromise = null;
        reject(err);
      },
    );
  });

  return _pothosLoadPromise;
}

/**
 * 1) Classic Pothos in speckled matte-white ceramic pot + Poly Haven GLTF foliage
 */
function buildPothosPlant({ maxAniso, loadingManager, uWindTime, showHanging }) {
  const disposer = createDisposer();
  const group = new THREE.Group();
  group.name = 'plant_pothos';

  const potTex = makeCeramicTextures(maxAniso, {
    seed: 9913,
    stops: [[0.0, '#eae3d6'], [0.65, '#dfd5c5'], [1.0, '#cfc3b0']],
    speckleCount: 1200,
    speckleColor: 'rgba(98,82,66,0.48)',
    lightSpeckleColor: 'rgba(250,245,235,0.35)',
    ringAlpha: 0.055,
    baseRough: 0.83,
  });
  disposer.tex(potTex.colorMap);
  disposer.tex(potTex.roughnessMap);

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
  const potGeo = disposer.geo(new THREE.LatheGeometry(potProfile, 48));
  const potMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: potTex.colorMap,
    roughnessMap: potTex.roughnessMap,
    roughness: 0.82,
    metalness: 0.0,
    envMapIntensity: 0.45,
  }));
  const pot = new THREE.Mesh(potGeo, potMat);
  pot.castShadow = true;
  pot.receiveShadow = true;
  group.add(pot);

  const soilGeo = disposer.geo(new THREE.CircleGeometry(0.52, 32));
  const soilMat = disposer.mat(new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 1.0 }));
  const soil = new THREE.Mesh(soilGeo, soilMat);
  soil.rotation.x = -Math.PI / 2;
  soil.position.y = 1.02;
  group.add(soil);

  const foliageRoot = new THREE.Group();
  foliageRoot.name = 'polyhavenPlantFoliage';
  group.add(foliageRoot);

  // World-aligned accent hanging foliage (positioned to match environment.js corner framing)
  const hangGroup = new THREE.Group();
  hangGroup.name = 'hangingLeavesRight';
  hangGroup.visible = Boolean(showHanging);

  let disposed = false;

  const cloneLeafMeshWithWind = (sourceMesh) => {
    const cloned = sourceMesh.clone(true);
    cloned.traverse((child) => {
      if (!child.isMesh) return;
      child.castShadow = true;
      child.receiveShadow = true;
      // Clone geometry & material per instance so plant.dispose() never corrupts cached GLTF textures
      child.geometry = disposer.geo(child.geometry.clone());
      const srcMats = Array.isArray(child.material) ? child.material : [child.material];
      const newMats = srcMats.map((srcM) => {
        if (!srcM) return srcM;
        const m = disposer.mat(srcM.clone());
        if (m.name?.includes('leaves')) {
          m.side = THREE.DoubleSide;
          m.roughness = Math.max(0.56, Math.min(0.72, m.roughness ?? 0.58));
          m.envMapIntensity = 0.52;
          if (m.color) m.color.multiplyScalar(0.92);
          if (m.map) m.map.anisotropy = Math.max(1, maxAniso || 1);
          if (m.normalMap) m.normalMap.anisotropy = Math.max(1, maxAniso || 1);
          applyWindShader(m, uWindTime, {
            key: 'ph-plant-wind-v1',
            ampX: 0.011,
            ampZ: 0.008,
            freq: 1.1,
            heightMin: 0.02,
            heightMax: 0.48,
            instanced: false,
            phaseScale: 5.2,
          });
        }
        return m;
      });
      child.material = Array.isArray(child.material) ? newMats : newMats[0];
    });
    return cloned;
  };

  const readyPromise = loadPothosLeavesTemplate(loadingManager)
    .then((leavesMesh) => {
      if (disposed) return;

      const mainPlant = cloneLeafMeshWithWind(leavesMesh);
      mainPlant.position.set(0.06, 1.12, -0.02);
      mainPlant.rotation.set(0, Math.PI * 0.62, 0);
      mainPlant.scale.setScalar(2.35);
      foliageRoot.add(mainPlant);

      const sidePlant = cloneLeafMeshWithWind(leavesMesh);
      sidePlant.position.set(-0.04, 1.10, 0.04);
      sidePlant.rotation.set(0.06, -Math.PI * 0.35, 0.04);
      sidePlant.scale.setScalar(1.85);
      foliageRoot.add(sidePlant);

      const hangClone = cloneLeafMeshWithWind(leavesMesh);
      hangClone.position.set(1.92, 2.96, -0.35);
      hangClone.rotation.set(Math.PI * 0.92, 0.45, -0.38);
      hangClone.scale.setScalar(1.72);
      hangGroup.add(hangClone);
    })
    .catch((err) => {
      if (!disposed) {
        console.error('[plants] Failed to load potted_plant_02 GLTF:', err);
      }
    });

  return {
    id: 'pothos',
    group,
    hangGroup,
    readyPromise,
    shadowScale: { x: 1.55, z: 1.45 },
    setHangingVisible(v) {
      hangGroup.visible = Boolean(v);
    },
    update() {
      // Wind sway is driven continuously by shared uWindTime uniform in environment.js
    },
    dispose() {
      disposed = true;
      group.removeFromParent();
      hangGroup.removeFromParent();
      disposer.dispose();
    },
  };
}

/** Create radial textured 5-petal cupped sakura blossom geometry */
function createSakuraBlossomGeo() {
  const petalParts = [];
  for (let p = 0; p < 5; p++) {
    const angle = (p / 5) * Math.PI * 2;
    const shape = new THREE.Shape();
    shape.moveTo(0, 0);
    shape.bezierCurveTo(0.022, 0.014, 0.036, 0.042, 0.024, 0.066);
    // Cute delicate sakura petal notch at tip
    shape.bezierCurveTo(0.014, 0.073, 0.004, 0.066, 0.0, 0.060);
    shape.bezierCurveTo(-0.004, 0.066, -0.014, 0.073, -0.024, 0.066);
    shape.bezierCurveTo(-0.036, 0.042, -0.022, 0.014, 0, 0);

    const g = new THREE.ShapeGeometry(shape, 3);
    const pos = g.attributes.position;
    const uv = g.attributes.uv;
    for (let i = 0; i < pos.count; i++) {
      const px = pos.getX(i);
      const py = pos.getY(i);
      const d = Math.hypot(px, py);
      // Gentle cupped upward bowl curve + delicate outward curl
      const pz = Math.pow(d * 10.5, 1.55) * 0.0065 - Math.pow(px * 18.0, 2) * 0.0025;
      pos.setZ(i, pz);
      uv.setXY(i, 0.5 + (px / 0.078) * 0.45, 0.5 + (py / 0.078) * 0.45);
    }
    g.rotateX(-Math.PI / 2);
    g.rotateY(angle);
    g.computeVertexNormals();
    petalParts.push(g);
  }
  return mergeStaticGeos(petalParts);
}

/** Soft translucent blush-white sakura radial petal texture with tiny golden-rose stamen center */
function createSakuraPetalTexture(maxAniso) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size / 2;
  const cy = size / 2;

  const bg = ctx.createRadialGradient(cx, cy, 4, cx, cy, size * 0.5);
  bg.addColorStop(0.0, '#d9768d');
  bg.addColorStop(0.14, '#f7cad4');
  bg.addColorStop(0.45, '#fff4f7');
  bg.addColorStop(1.0, '#ffffff');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  // Subtle stamen dots near center
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const r = 9 + (i % 2) * 5;
    ctx.strokeStyle = 'rgba(214,122,138,0.45)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(cx, cy);
    ctx.lineTo(cx + Math.cos(a) * r, cy + Math.sin(a) * r);
    ctx.stroke();

    ctx.fillStyle = '#f2c16b';
    ctx.beginPath();
    ctx.arc(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 2.1, 0, Math.PI * 2);
    ctx.fill();
  }

  return cfgTex(new THREE.CanvasTexture(c), 1, 1, maxAniso, true);
}

/** Single curved fallen sakura petal geometry */
function createSinglePetalGeo() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.018, 0.012, 0.028, 0.036, 0.018, 0.056);
  s.bezierCurveTo(0.008, 0.062, 0.002, 0.055, 0, 0.050);
  s.bezierCurveTo(-0.002, 0.055, -0.008, 0.062, -0.018, 0.056);
  s.bezierCurveTo(-0.028, 0.036, -0.018, 0.012, 0, 0);
  const g = new THREE.ShapeGeometry(s, 4);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    pos.setZ(i, (y * y) * 1.4 - (x * x) * 1.8);
  }
  g.rotateX(-Math.PI / 2);
  g.computeVertexNormals();
  return g;
}

/**
 * 2) Adorable Mini Japanese Sakura Bonsai Tree
 * Celadon stoneware dish, mossy mound, gnarly cherry trunk, layered 5-petal blush clouds & drifting petals.
 */
function buildSakuraPlant({ maxAniso, uWindTime }) {
  const disposer = createDisposer();
  const rng = mulberry32(4407);
  const group = new THREE.Group();
  group.name = 'plant_sakura';

  // Shallow oval glazed celadon dish on 4 curved feet seated strictly at y = 0
  const dishTex = makeCeramicTextures(maxAniso, {
    seed: 7112,
    stops: [[0.0, '#c6d6cd'], [0.55, '#b7c9bd'], [0.87, '#9ab0a3'], [1.0, '#a38a73']],
    speckleCount: 420,
    speckleColor: 'rgba(92,82,70,0.28)',
    lightSpeckleColor: 'rgba(255,252,248,0.24)',
    ringAlpha: 0.035,
    crazing: true,
    footBand: '#9f866f',
    baseRough: 0.44,
  });
  disposer.tex(dishTex.colorMap);
  disposer.tex(dishTex.roughnessMap);

  const dishMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: dishTex.colorMap,
    roughnessMap: dishTex.roughnessMap,
    roughness: 0.46,
    metalness: 0.02,
  }));

  const dishProfile = [
    new THREE.Vector2(0.0, 0.072),
    new THREE.Vector2(0.41, 0.072),
    new THREE.Vector2(0.47, 0.115),
    new THREE.Vector2(0.55, 0.255),
    new THREE.Vector2(0.585, 0.345),
    new THREE.Vector2(0.60, 0.365),
    new THREE.Vector2(0.555, 0.378),
    new THREE.Vector2(0.525, 0.352),
    new THREE.Vector2(0.495, 0.24),
    new THREE.Vector2(0.0, 0.24),
  ];
  const dishGeo = disposer.geo(new THREE.LatheGeometry(dishProfile, 48));
  const dish = new THREE.Mesh(dishGeo, dishMat);
  dish.scale.set(1.08, 1.0, 0.86);
  dish.castShadow = true;
  dish.receiveShadow = true;
  group.add(dish);

  // 4 cute curved celadon/stoneware feet strictly resting on y = 0
  const footGeos = [];
  for (let i = 0; i < 4; i++) {
    const a = Math.PI * 0.25 + (i * Math.PI) / 2;
    const fx = Math.cos(a) * 0.37 * 1.08;
    const fz = Math.sin(a) * 0.37 * 0.86;
    const foot = new THREE.CylinderGeometry(0.072, 0.056, 0.092, 12);
    foot.translate(fx, 0.046, fz); // bottom strictly at y = 0.0!
    footGeos.push(foot);
  }
  const feetGeo = disposer.geo(mergeStaticGeos(footGeos));
  const feetMat = disposer.mat(new THREE.MeshStandardMaterial({ color: 0xa28b75, roughness: 0.85 }));
  const feet = new THREE.Mesh(feetGeo, feetMat);
  feet.castShadow = true;
  feet.receiveShadow = true;
  group.add(feet);

  // Domed velvety mossy soil mound nestled cleanly inside dish rim
  const mossTex = makeMossSoilTexture(maxAniso, {
    seed: 5509,
    mossBase: '#6b7d53',
    mossLight: '#889e64',
    soil: '#3c2e22',
  });
  disposer.tex(mossTex);
  const mossGeo = disposer.geo(new THREE.SphereGeometry(0.505, 36, 18, 0, Math.PI * 2, 0, Math.PI * 0.52));
  mossGeo.scale(1.08, 0.36, 0.86);
  const mossMat = disposer.mat(new THREE.MeshStandardMaterial({
    map: mossTex,
    roughness: 0.96,
    metalness: 0.0,
  }));
  const moss = new THREE.Mesh(mossGeo, mossMat);
  moss.position.y = 0.265;
  moss.receiveShadow = true;
  group.add(moss);

  // Helper to query moss mound surface height cleanly
  const mossHeightAt = (x, z) => {
    const nx = x / (0.505 * 1.08);
    const nz = z / (0.505 * 0.86);
    const r2 = Math.min(0.95, nx * nx + nz * nz);
    return 0.265 + Math.sqrt(Math.max(0.0, 1 - r2)) * (0.505 * 0.36);
  };

  // Smooth river pebbles nestled on the moss
  const pebbleMat = disposer.mat(new THREE.MeshStandardMaterial({ color: 0x5c5852, roughness: 0.62 }));
  const pebbleLightMat = disposer.mat(new THREE.MeshStandardMaterial({ color: 0x867f76, roughness: 0.72 }));
  const pebbleSpecs = [
    { x: 0.26, z: 0.16, sx: 0.088, sy: 0.042, sz: 0.068, ry: 0.4, light: false },
    { x: 0.35, z: 0.06, sx: 0.056, sy: 0.028, sz: 0.048, ry: 1.2, light: true },
    { x: -0.28, z: 0.17, sx: 0.068, sy: 0.032, sz: 0.052, ry: -0.5, light: false },
    { x: 0.18, z: -0.21, sx: 0.064, sy: 0.030, sz: 0.054, ry: 0.9, light: true },
  ];
  for (const ps of pebbleSpecs) {
    const pg = disposer.geo(new THREE.SphereGeometry(1, 14, 10));
    pg.scale(ps.sx, ps.sy, ps.sz);
    const pm = new THREE.Mesh(pg, ps.light ? pebbleLightMat : pebbleMat);
    pm.position.set(ps.x, mossHeightAt(ps.x, ps.z) + ps.sy * 0.25, ps.z);
    pm.rotation.y = ps.ry;
    pm.castShadow = true;
    pm.receiveShadow = true;
    group.add(pm);
  }

  // Sculpted gnarly reddish-brown cherry trunk + nebari roots + branches + twigs
  const barkTex = makeBarkTextures(maxAniso, {
    seed: 2117,
    base: '#5a3b30',
    dark: '#39221a',
    lenticel: '#9d7665',
    moss: 'rgba(104,126,76,0.42)',
  });
  disposer.tex(barkTex.colorMap);
  disposer.tex(barkTex.roughnessMap);
  const barkMat = disposer.mat(new THREE.MeshStandardMaterial({
    map: barkTex.colorMap,
    roughnessMap: barkTex.roughnessMap,
    roughness: 0.88,
    metalness: 0.0,
  }));

  const woodGeos = [];
  // Exposed nebari surface roots anchored cleanly into moss
  const rootCurves = [
    [new THREE.Vector3(0.06, 0.44, 0.02), new THREE.Vector3(-0.08, 0.42, 0.09), new THREE.Vector3(-0.22, 0.36, 0.15)],
    [new THREE.Vector3(0.08, 0.45, 0.01), new THREE.Vector3(0.19, 0.41, 0.08), new THREE.Vector3(0.29, 0.34, 0.11)],
    [new THREE.Vector3(0.07, 0.44, -0.01), new THREE.Vector3(0.02, 0.41, -0.14), new THREE.Vector3(-0.04, 0.34, -0.24)],
    [new THREE.Vector3(0.07, 0.44, 0.00), new THREE.Vector3(-0.10, 0.41, -0.07), new THREE.Vector3(-0.25, 0.35, -0.12)],
  ];
  rootCurves.forEach((pts, idx) => {
    woodGeos.push(buildTaperedBranchGeo(new THREE.CatmullRomCurve3(pts), 0.056, 0.018, 10, 8, { gnarl: 0.05, seed: 300 + idx }));
  });

  // Main sinuous trunk sweeping softly left-up then right-up
  const trunkCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.08, 0.32, 0.02),
    new THREE.Vector3(0.02, 0.56, 0.04),
    new THREE.Vector3(-0.14, 0.86, 0.02),
    new THREE.Vector3(-0.06, 1.18, -0.02),
    new THREE.Vector3(0.08, 1.44, -0.01),
    new THREE.Vector3(0.02, 1.66, 0.01),
  ]);
  woodGeos.push(buildTaperedBranchGeo(trunkCurve, 0.105, 0.032, 28, 12, { rootFlare: 0.048, gnarl: 0.06, seed: 401 }));

  // 5 graceful primary branches + cloud pad definitions
  const branchDefs = [
    {
      pts: [
        new THREE.Vector3(-0.12, 0.88, 0.02),
        new THREE.Vector3(-0.34, 1.00, 0.09),
        new THREE.Vector3(-0.56, 1.06, 0.10),
        new THREE.Vector3(-0.70, 1.09, 0.08),
      ],
      r0: 0.048, r1: 0.014,
      pad: { center: new THREE.Vector3(-0.58, 1.15, 0.10), rx: 0.28, ry: 0.14, rz: 0.22, count: 68 },
    },
    {
      pts: [
        new THREE.Vector3(-0.04, 1.12, -0.01),
        new THREE.Vector3(0.20, 1.24, 0.04),
        new THREE.Vector3(0.42, 1.28, 0.06),
        new THREE.Vector3(0.54, 1.32, 0.02),
      ],
      r0: 0.046, r1: 0.014,
      pad: { center: new THREE.Vector3(0.40, 1.36, 0.04), rx: 0.28, ry: 0.15, rz: 0.22, count: 70 },
    },
    {
      pts: [
        new THREE.Vector3(-0.08, 1.16, -0.02),
        new THREE.Vector3(-0.18, 1.30, -0.22),
        new THREE.Vector3(-0.24, 1.40, -0.34),
      ],
      r0: 0.036, r1: 0.012,
      pad: { center: new THREE.Vector3(-0.18, 1.46, -0.28), rx: 0.26, ry: 0.15, rz: 0.22, count: 58 },
    },
    {
      pts: [
        new THREE.Vector3(0.04, 1.38, -0.01),
        new THREE.Vector3(-0.22, 1.54, 0.06),
        new THREE.Vector3(-0.40, 1.62, 0.09),
      ],
      r0: 0.034, r1: 0.011,
      pad: { center: new THREE.Vector3(-0.30, 1.68, 0.08), rx: 0.29, ry: 0.16, rz: 0.24, count: 76 },
    },
    {
      pts: [
        new THREE.Vector3(0.03, 1.60, 0.01),
        new THREE.Vector3(0.10, 1.74, -0.02),
        new THREE.Vector3(0.05, 1.84, 0.02),
      ],
      r0: 0.028, r1: 0.010,
      pad: { center: new THREE.Vector3(0.04, 1.86, 0.01), rx: 0.32, ry: 0.18, rz: 0.25, count: 96 },
    },
  ];

  // Small extra sub-bridge pad for plush asymmetric fullness
  const bonusPads = [
    { center: new THREE.Vector3(-0.14, 1.42, 0.16), rx: 0.22, ry: 0.12, rz: 0.18, count: 44 },
    { center: new THREE.Vector3(0.24, 1.64, -0.09), rx: 0.22, ry: 0.13, rz: 0.19, count: 44 },
  ];

  branchDefs.forEach((b, idx) => {
    const c = new THREE.CatmullRomCurve3(b.pts);
    woodGeos.push(buildTaperedBranchGeo(c, b.r0, b.r1, 16, 8, { gnarl: 0.04, seed: 500 + idx }));
    // Add 2 delicate secondary twigs springing off each main branch
    for (let k = 0; k < 2; k++) {
      const origin = c.getPointAt(0.45 + k * 0.32);
      const side = (k === 0 ? 1 : -1) * (idx % 2 === 0 ? 1 : -1);
      const twigPts = [
        origin,
        origin.clone().add(new THREE.Vector3(side * 0.08, 0.08, (rng() - 0.5) * 0.14)),
        origin.clone().add(new THREE.Vector3(side * 0.16, 0.13, (rng() - 0.5) * 0.22)),
      ];
      woodGeos.push(buildTaperedBranchGeo(new THREE.CatmullRomCurve3(twigPts), b.r0 * 0.45, 0.006, 8, 6, { seed: 600 + idx * 10 + k }));
    }
  });

  const treeWoodGeo = disposer.geo(mergeStaticGeos(woodGeos));
  const treeWood = new THREE.Mesh(treeWoodGeo, barkMat);
  treeWood.castShadow = true;
  treeWood.receiveShadow = true;
  group.add(treeWood);

  // Layered 5-petal sakura blossoms via InstancedMesh
  const allPads = [...branchDefs.map((b) => b.pad), ...bonusPads];
  const totalBlossoms = allPads.reduce((acc, p) => acc + p.count, 0);
  const blossomGeo = disposer.geo(createSakuraBlossomGeo());
  const blossomTex = disposer.tex(createSakuraPetalTexture(maxAniso));
  const blossomMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: blossomTex,
    roughness: 0.56,
    metalness: 0.0,
    side: THREE.DoubleSide,
    emissive: new THREE.Color(0x4f1f2b),
    emissiveIntensity: 0.09,
  }));
  applyWindShader(blossomMat, uWindTime, {
    key: 'mj-sakura-wind-v1',
    ampX: 0.014,
    ampZ: 0.011,
    freq: 1.05,
    heightMin: 0.85,
    heightMax: 2.05,
    instanced: true,
    phaseScale: 3.9,
  });

  const blossoms = new THREE.InstancedMesh(blossomGeo, blossomMat, totalBlossoms);
  blossoms.castShadow = true;
  blossoms.receiveShadow = true;

  const blossomPalette = [
    new THREE.Color('#fce4ec'), // pale blush
    new THREE.Color('#f2b8c6'), // dusty rose
    new THREE.Color('#fff7f4'), // warm cream
    new THREE.Color('#f8d0da'), // soft sakura pink
    new THREE.Color('#fbe1dc'), // peach-blush
  ];

  const dummy = new THREE.Object3D();
  let bi = 0;
  for (const pad of allPads) {
    for (let i = 0; i < pad.count; i++) {
      // Soft cloud-shell distribution (thicker around top & outer silhouette)
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(1 - rng() * 1.45);
      const rad = 0.25 + Math.pow(rng(), 0.55) * 0.78;
      const x = pad.center.x + Math.sin(phi) * Math.cos(theta) * pad.rx * rad;
      const y = pad.center.y + Math.cos(phi) * pad.ry * rad * 0.92;
      const z = pad.center.z + Math.sin(phi) * Math.sin(theta) * pad.rz * rad;

      dummy.position.set(x, y, z);
      // Tilt gently outward from pad center so blossoms catch light in 3D
      dummy.rotation.set(
        (rng() - 0.5) * 1.4 + (z - pad.center.z) * 1.8,
        rng() * Math.PI * 2,
        (rng() - 0.5) * 1.4 - (x - pad.center.x) * 1.8,
      );
      dummy.scale.setScalar(0.88 + rng() * 0.72);
      dummy.updateMatrix();
      blossoms.setMatrixAt(bi, dummy.matrix);
      blossoms.setColorAt(bi, blossomPalette[Math.floor(rng() * blossomPalette.length)]);
      bi++;
    }
  }
  blossoms.instanceMatrix.needsUpdate = true;
  if (blossoms.instanceColor) blossoms.instanceColor.needsUpdate = true;
  group.add(blossoms);

  // Tiny deeper-pink unopened cherry buds nested along canopy edges
  const budCount = 88;
  const budGeo = disposer.geo(new THREE.SphereGeometry(0.024, 8, 7));
  budGeo.scale(0.82, 1.25, 0.82);
  const budMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.52,
    metalness: 0.0,
    emissive: new THREE.Color(0x4a1728),
    emissiveIntensity: 0.06,
  }));
  applyWindShader(budMat, uWindTime, {
    key: 'mj-sakura-bud-wind-v1',
    ampX: 0.013,
    ampZ: 0.010,
    freq: 1.05,
    heightMin: 0.85,
    heightMax: 2.05,
    instanced: true,
    phaseScale: 3.9,
  });
  const buds = new THREE.InstancedMesh(budGeo, budMat, budCount);
  const budColors = [new THREE.Color('#de7893'), new THREE.Color('#e899ad'), new THREE.Color('#cf6480')];
  for (let i = 0; i < budCount; i++) {
    const pad = allPads[i % allPads.length];
    const theta = rng() * Math.PI * 2;
    const rad = 0.72 + rng() * 0.34;
    dummy.position.set(
      pad.center.x + Math.cos(theta) * pad.rx * rad,
      pad.center.y + (rng() - 0.35) * pad.ry * 1.1,
      pad.center.z + Math.sin(theta) * pad.rz * rad,
    );
    dummy.rotation.set((rng() - 0.5) * 1.1, rng() * Math.PI * 2, (rng() - 0.5) * 1.1);
    dummy.scale.setScalar(0.75 + rng() * 0.55);
    dummy.updateMatrix();
    buds.setMatrixAt(i, dummy.matrix);
    buds.setColorAt(i, budColors[Math.floor(rng() * budColors.length)]);
  }
  buds.instanceMatrix.needsUpdate = true;
  if (buds.instanceColor) buds.instanceColor.needsUpdate = true;
  group.add(buds);

  // Fallen delicate petals resting gently on the mossy mound & rim
  const petalGeo = disposer.geo(createSinglePetalGeo());
  const petalMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0xfad2dd,
    roughness: 0.62,
    side: THREE.DoubleSide,
  }));
  const fallenSpots = [
    { x: -0.22, z: 0.28, ry: 0.4, s: 1.05 },
    { x: 0.14, z: 0.26, ry: 1.8, s: 0.92 },
    { x: 0.33, z: 0.14, ry: 2.5, s: 1.10 },
    { x: -0.35, z: -0.08, ry: 0.9, s: 0.88 },
    { x: 0.02, z: -0.28, ry: 3.1, s: 0.96 },
    { x: -0.08, z: 0.36, ry: 1.2, s: 0.85 },
  ];
  for (const fs of fallenSpots) {
    const pm = new THREE.Mesh(petalGeo, petalMat);
    pm.position.set(fs.x, mossHeightAt(fs.x, fs.z) + 0.008, fs.z);
    pm.rotation.set(0.08 * (rng() - 0.5), fs.ry, 0.08 * (rng() - 0.5));
    pm.scale.setScalar(fs.s);
    group.add(pm);
  }

  // Subtle slow drifting sakura petals fluttering gracefully down around the tree
  const driftCount = 4;
  const driftPetals = [];
  for (let i = 0; i < driftCount; i++) {
    const m = new THREE.Mesh(petalGeo, petalMat);
    const seedPhase = i * 1.9 + 0.5;
    const baseR = 0.28 + (i % 3) * 0.16;
    const baseAngle = i * 1.7 + 0.6;
    m.scale.setScalar(0.85 + (i % 2) * 0.18);
    m.position.set(Math.cos(baseAngle) * baseR, 0.65 + i * 0.28, Math.sin(baseAngle) * baseR);
    group.add(m);
    driftPetals.push({ mesh: m, seedPhase, baseR, baseAngle, fallY: i * 0.36, speed: 0.11 + i * 0.018 });
  }

  let localTime = 0;
  return {
    id: 'sakura',
    group,
    hangGroup: null,
    shadowScale: { x: 1.50, z: 1.24 },
    setHangingVisible() {},
    update(dt, reducedMotion) {
      if (reducedMotion || !dt) return;
      localTime += dt;
      for (const dp of driftPetals) {
        dp.fallY = (dp.fallY + dt * dp.speed) % 1.48;
        const progress = dp.fallY / 1.48;
        const y = 1.72 - progress * 1.32;
        const sway = Math.sin(localTime * 1.35 + dp.seedPhase) * 0.11;
        const a = dp.baseAngle + localTime * 0.18 + sway * 1.5;
        dp.mesh.position.set(
          Math.cos(a) * (dp.baseR + sway * 0.35),
          y,
          Math.sin(a) * (dp.baseR * 0.85) + Math.cos(localTime * 1.1 + dp.seedPhase) * 0.06,
        );
        dp.mesh.rotation.set(
          Math.sin(localTime * 1.9 + dp.seedPhase) * 0.65,
          localTime * 0.9 + dp.seedPhase,
          Math.cos(localTime * 1.6 + dp.seedPhase) * 0.55,
        );
        // Gently fade size near top spawn / ground arrival
        const env = Math.sin(Math.min(1, progress) * Math.PI);
        dp.mesh.visible = env > 0.08;
        dp.mesh.scale.setScalar(Math.max(0.01, env * 0.96));
      }
    },
    dispose() {
      group.removeFromParent();
      disposer.dispose();
    },
  };
}

/** Sculpted plump cupped jade / olive leaf geometry */
function createJadeLeafGeo() {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.bezierCurveTo(0.044, 0.012, 0.056, 0.064, 0.036, 0.104);
  s.bezierCurveTo(0.020, 0.128, 0.006, 0.138, 0, 0.142);
  s.bezierCurveTo(-0.006, 0.138, -0.020, 0.128, -0.036, 0.104);
  s.bezierCurveTo(-0.056, 0.064, -0.044, 0.012, 0, 0);

  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.012,
    bevelEnabled: true,
    bevelThickness: 0.008,
    bevelSize: 0.006,
    bevelSegments: 1,
    curveSegments: 4,
  });
  // Center Z and add gentle organic upward spoon-cup
  g.translate(0, 0, -0.006);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const arch = Math.sin((y / 0.142) * Math.PI) * 0.016;
    const cup = (x * x) * 4.5;
    pos.setZ(i, z + arch - cup * 0.4);
  }
  g.rotateX(-Math.PI * 0.34);
  g.computeVertexNormals();
  return g;
}

/**
 * 3) Calm Mini Jade / Olive Bonsai Tree
 * Matte sage-green ribbed ceramic pot, mossy loam, sculpted warm-brown trunk & glossy teardrop foliage pads.
 */
function buildBonsaiPlant({ maxAniso, uWindTime }) {
  const disposer = createDisposer();
  const rng = mulberry32(6203);
  const group = new THREE.Group();
  group.name = 'plant_bonsai';

  const potTex = makeCeramicTextures(maxAniso, {
    seed: 6209,
    stops: [[0.0, '#96a892'], [0.55, '#8b9c87'], [0.89, '#738570'], [1.0, '#9c866f']],
    speckleCount: 680,
    speckleColor: 'rgba(62,72,58,0.28)',
    lightSpeckleColor: 'rgba(242,240,232,0.22)',
    ringAlpha: 0.055,
    footBand: '#98816a',
    baseRough: 0.78,
  });
  disposer.tex(potTex.colorMap);
  disposer.tex(potTex.roughnessMap);

  // Rounded matte sage planter pot with subtle horizontal wheel-thrown ribs
  const potProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.32, 0.0),
    new THREE.Vector2(0.35, 0.04),
    new THREE.Vector2(0.45, 0.12),
    new THREE.Vector2(0.51, 0.22),
    new THREE.Vector2(0.528, 0.26),
    new THREE.Vector2(0.538, 0.33),
    new THREE.Vector2(0.532, 0.38),
    new THREE.Vector2(0.542, 0.44),
    new THREE.Vector2(0.525, 0.51),
    new THREE.Vector2(0.515, 0.57),
    new THREE.Vector2(0.50, 0.625),
    new THREE.Vector2(0.465, 0.635),
    new THREE.Vector2(0.445, 0.60),
    new THREE.Vector2(0.42, 0.48),
    new THREE.Vector2(0.0, 0.48),
  ];
  const potGeo = disposer.geo(new THREE.LatheGeometry(potProfile, 48));
  const potMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: potTex.colorMap,
    roughnessMap: potTex.roughnessMap,
    roughness: 0.78,
    metalness: 0.0,
  }));
  const pot = new THREE.Mesh(potGeo, potMat);
  pot.castShadow = true;
  pot.receiveShadow = true;
  group.add(pot);

  // Mossy dark soil mound
  const mossTex = makeMossSoilTexture(maxAniso, {
    seed: 6211,
    mossBase: '#5d7349',
    mossLight: '#7a945e',
    soil: '#3a2d22',
  });
  disposer.tex(mossTex);
  const soilGeo = disposer.geo(new THREE.SphereGeometry(0.44, 32, 16, 0, Math.PI * 2, 0, Math.PI * 0.5));
  soilGeo.scale(1.0, 0.26, 1.0);
  const soil = new THREE.Mesh(soilGeo, disposer.mat(new THREE.MeshStandardMaterial({ map: mossTex, roughness: 0.96 })));
  soil.position.y = 0.52;
  soil.receiveShadow = true;
  group.add(soil);

  // Small smooth river stones on moss
  const stoneMat = disposer.mat(new THREE.MeshStandardMaterial({ color: 0x7b756b, roughness: 0.76 }));
  for (const [sx, sz, rad] of [[0.23, 0.14, 0.055], [-0.25, 0.09, 0.045], [0.12, -0.24, 0.048]]) {
    const sg = disposer.geo(new THREE.SphereGeometry(rad, 12, 10));
    sg.scale(1.25, 0.58, 0.96);
    const sm = new THREE.Mesh(sg, stoneMat);
    sm.position.set(sx, 0.585, sz);
    sm.rotation.y = rng() * Math.PI;
    sm.receiveShadow = true;
    sm.castShadow = true;
    group.add(sm);
  }

  // Thick curving warm-brown jade/olive trunk & spreading limbs
  const barkTex = makeBarkTextures(maxAniso, {
    seed: 6221,
    base: '#6a4a36',
    dark: '#473021',
    moss: 'rgba(110,130,84,0.34)',
  });
  disposer.tex(barkTex.colorMap);
  disposer.tex(barkTex.roughnessMap);
  const barkMat = disposer.mat(new THREE.MeshStandardMaterial({
    map: barkTex.colorMap,
    roughnessMap: barkTex.roughnessMap,
    roughness: 0.84,
    metalness: 0.0,
  }));

  const woodGeos = [];
  // Sturdy flared surface roots
  [
    [new THREE.Vector3(-0.02, 0.65, 0.01), new THREE.Vector3(0.11, 0.61, 0.12), new THREE.Vector3(0.21, 0.52, 0.19)],
    [new THREE.Vector3(-0.02, 0.65, 0.00), new THREE.Vector3(-0.14, 0.61, 0.08), new THREE.Vector3(-0.24, 0.53, 0.13)],
    [new THREE.Vector3(0.00, 0.65, -0.02), new THREE.Vector3(-0.04, 0.61, -0.16), new THREE.Vector3(-0.08, 0.52, -0.25)],
  ].forEach((pts, idx) => {
    woodGeos.push(buildTaperedBranchGeo(new THREE.CatmullRomCurve3(pts), 0.062, 0.020, 10, 8, { seed: 700 + idx }));
  });

  // Main calm S-curve trunk
  woodGeos.push(buildTaperedBranchGeo(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.0, 0.50, 0.0),
      new THREE.Vector3(0.07, 0.78, 0.02),
      new THREE.Vector3(-0.05, 1.06, -0.02),
      new THREE.Vector3(0.02, 1.32, 0.0),
      new THREE.Vector3(-0.03, 1.54, 0.02),
    ]),
    0.122, 0.042, 24, 12, { rootFlare: 0.045, gnarl: 0.045, seed: 711 },
  ));

  const padDefs = [
    {
      pts: [new THREE.Vector3(-0.03, 1.00, 0.0), new THREE.Vector3(-0.28, 1.12, 0.08), new THREE.Vector3(-0.46, 1.18, 0.06)],
      r0: 0.052, r1: 0.018,
      pad: { center: new THREE.Vector3(-0.44, 1.24, 0.08), rx: 0.25, ry: 0.14, rz: 0.22, count: 64 },
    },
    {
      pts: [new THREE.Vector3(0.04, 1.12, -0.01), new THREE.Vector3(0.28, 1.24, 0.05), new THREE.Vector3(0.45, 1.30, 0.02)],
      r0: 0.048, r1: 0.017,
      pad: { center: new THREE.Vector3(0.41, 1.36, 0.04), rx: 0.26, ry: 0.15, rz: 0.22, count: 66 },
    },
    {
      pts: [new THREE.Vector3(-0.02, 1.24, -0.02), new THREE.Vector3(-0.14, 1.38, -0.22), new THREE.Vector3(-0.20, 1.44, -0.32)],
      r0: 0.040, r1: 0.014,
      pad: { center: new THREE.Vector3(-0.16, 1.50, -0.28), rx: 0.24, ry: 0.14, rz: 0.21, count: 56 },
    },
    {
      pts: [new THREE.Vector3(0.01, 1.38, 0.02), new THREE.Vector3(0.18, 1.52, -0.08), new THREE.Vector3(0.28, 1.58, -0.10)],
      r0: 0.036, r1: 0.014,
      pad: { center: new THREE.Vector3(0.22, 1.62, -0.08), rx: 0.24, ry: 0.14, rz: 0.20, count: 58 },
    },
    {
      pts: [new THREE.Vector3(-0.02, 1.48, 0.02), new THREE.Vector3(-0.12, 1.66, 0.04), new THREE.Vector3(-0.04, 1.78, 0.02)],
      r0: 0.034, r1: 0.013,
      pad: { center: new THREE.Vector3(-0.05, 1.80, 0.02), rx: 0.30, ry: 0.17, rz: 0.26, count: 96 },
    },
  ];

  padDefs.forEach((b, idx) => {
    const c = new THREE.CatmullRomCurve3(b.pts);
    woodGeos.push(buildTaperedBranchGeo(c, b.r0, b.r1, 14, 8, { seed: 740 + idx }));
    for (let k = 0; k < 2; k++) {
      const origin = c.getPointAt(0.55 + k * 0.3);
      const dir = k === 0 ? 1 : -1;
      const twig = new THREE.CatmullRomCurve3([
        origin,
        origin.clone().add(new THREE.Vector3(dir * 0.06, 0.07, dir * 0.08)),
        origin.clone().add(new THREE.Vector3(dir * 0.11, 0.12, dir * 0.12)),
      ]);
      woodGeos.push(buildTaperedBranchGeo(twig, b.r0 * 0.45, 0.008, 7, 6, { seed: 780 + idx * 5 + k }));
    }
  });

  const treeWoodGeo = disposer.geo(mergeStaticGeos(woodGeos));
  const treeWood = new THREE.Mesh(treeWoodGeo, barkMat);
  treeWood.castShadow = true;
  treeWood.receiveShadow = true;
  group.add(treeWood);

  // Glossy rounded teardrop jade/olive leaves via InstancedMesh
  const totalLeaves = padDefs.reduce((acc, b) => acc + b.pad.count, 0);
  const leafGeo = disposer.geo(createJadeLeafGeo());
  const leafMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.38,
    metalness: 0.02,
  }));
  applyWindShader(leafMat, uWindTime, {
    key: 'mj-bonsai-wind-v1',
    ampX: 0.009,
    ampZ: 0.007,
    freq: 0.96,
    heightMin: 0.95,
    heightMax: 1.98,
    instanced: true,
    phaseScale: 4.1,
  });

  const leaves = new THREE.InstancedMesh(leafGeo, leafMat, totalLeaves);
  leaves.castShadow = true;
  leaves.receiveShadow = true;

  const palette = [
    new THREE.Color('#5b7352'), // deep olive-jade
    new THREE.Color('#6f8761'), // rich jade
    new THREE.Color('#8fa38c'), // silvery sage-olive
    new THREE.Color('#7c9466'), // sunlit leaf
    new THREE.Color('#4d6546'), // shaded inner jade
  ];

  const dummy = new THREE.Object3D();
  let li = 0;
  for (const { pad } of padDefs) {
    for (let i = 0; i < pad.count; i++) {
      const theta = rng() * Math.PI * 2;
      const phi = Math.acos(1 - rng() * 1.4);
      const rad = 0.22 + Math.pow(rng(), 0.58) * 0.80;
      const dx = Math.sin(phi) * Math.cos(theta) * pad.rx * rad;
      const dy = Math.cos(phi) * pad.ry * rad;
      const dz = Math.sin(phi) * Math.sin(theta) * pad.rz * rad;
      dummy.position.set(pad.center.x + dx, pad.center.y + dy, pad.center.z + dz);
      // Orient leaves radiating gracefully outward in mini-rosettes
      dummy.rotation.set(
        (rng() - 0.5) * 0.65 - (rad * 0.25),
        Math.atan2(dx, dz) + (rng() - 0.5) * 0.8,
        (rng() - 0.5) * 0.45,
      );
      dummy.scale.setScalar(0.68 + rng() * 0.52);
      dummy.updateMatrix();
      leaves.setMatrixAt(li, dummy.matrix);
      // Slightly brighter leaves toward top of canopy pad
      const col = palette[Math.floor(rng() * palette.length)].clone();
      if (dy > 0.04) col.offsetHSL(0.008, 0.02, 0.05);
      leaves.setColorAt(li, col);
      li++;
    }
  }
  leaves.instanceMatrix.needsUpdate = true;
  if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
  group.add(leaves);

  return {
    id: 'bonsai',
    group,
    hangGroup: null,
    shadowScale: { x: 1.42, z: 1.32 },
    setHangingVisible() {},
    update() {},
    dispose() {
      group.removeFromParent();
      disposer.dispose();
    },
  };
}

/** Blush-tipped powdery Echeveria leaf texture (mint blue-sage fading gently to dusty rose tip) */
function createEcheveriaLeafTexture(maxAniso) {
  const w = 128;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const g = ctx.createLinearGradient(0, h, 0, 0);
  g.addColorStop(0.0, '#6e8c81');
  g.addColorStop(0.42, '#89a89d');
  g.addColorStop(0.78, '#a6beb5');
  g.addColorStop(0.92, '#d99a9e');
  g.addColorStop(1.0, '#cf7d85');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, w, h);

  // Subtle dusty rose edge margin blush
  const egL = ctx.createLinearGradient(0, 0, w * 0.25, 0);
  egL.addColorStop(0, 'rgba(217,143,148,0.45)');
  egL.addColorStop(1, 'rgba(217,143,148,0.0)');
  ctx.fillStyle = egL;
  ctx.fillRect(0, 0, w * 0.25, h * 0.65);

  const egR = ctx.createLinearGradient(w, 0, w * 0.75, 0);
  egR.addColorStop(0, 'rgba(217,143,148,0.45)');
  egR.addColorStop(1, 'rgba(217,143,148,0.0)');
  ctx.fillStyle = egR;
  ctx.fillRect(w * 0.75, 0, w * 0.25, h * 0.65);

  return cfgTex(new THREE.CanvasTexture(c), 1, 1, maxAniso, true);
}

/** Fleshy sculpted Echeveria petal-leaf geometry with UV aligned base (0) -> tip (1) */
function createEcheveriaLeafGeo() {
  const s = new THREE.Shape();
  s.moveTo(-0.022, 0);
  s.bezierCurveTo(-0.045, 0.045, -0.056, 0.115, -0.036, 0.165);
  s.quadraticCurveTo(0, 0.205, 0, 0.215);
  s.quadraticCurveTo(0, 0.205, 0.036, 0.165);
  s.bezierCurveTo(0.056, 0.115, 0.045, 0.045, 0.022, 0);
  s.closePath();

  const g = new THREE.ExtrudeGeometry(s, {
    depth: 0.026,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.008,
    bevelSegments: 1,
    curveSegments: 4,
  });
  g.translate(0, 0, -0.013);
  const pos = g.attributes.position;
  const uv = g.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ny = Math.max(0, Math.min(1, y / 0.215));
    // Gentle fleshy arch + slight concave spoon inner face + crisp keel underneath
    const thicknessScale = 1.0 - ny * 0.58;
    const cupZ = Math.sin(ny * Math.PI) * 0.018 + (x * x) * 3.8 * (z > 0 ? 0.5 : -0.4);
    pos.setZ(i, z * thicknessScale + cupZ);
    uv.setXY(i, 0.5 + x / 0.125, ny);
  }
  g.computeVertexNormals();
  return g;
}

/**
 * 4) Pinterest-Cute Terracotta Succulent & Cactus Trio
 * Fluted warm terracotta bowl + mineral rim wash, cream pebbles, Fibonacci Echeveria,
 * ribbed barrel/bunny cactus with coral flower bud, trailing string-of-pearls & mini jade sprig.
 */
function buildSucculentsPlant({ maxAniso, uWindTime }) {
  const disposer = createDisposer();
  const rng = mulberry32(8301);
  const group = new THREE.Group();
  group.name = 'plant_succulents';

  // Wide fluted warm terracotta bowl pot strictly seated at y = 0
  const terraTex = makeCeramicTextures(maxAniso, {
    seed: 8311,
    stops: [[0.0, '#d2835e'], [0.45, '#c47451'], [0.85, '#ad5e3e'], [1.0, '#964e32']],
    speckleCount: 720,
    speckleColor: 'rgba(110,56,36,0.28)',
    lightSpeckleColor: 'rgba(244,230,214,0.26)',
    ringAlpha: 0.04,
    rimWash: 'rgba(223,210,196,0.52)',
    baseRough: 0.90,
  });
  disposer.tex(terraTex.colorMap);
  disposer.tex(terraTex.roughnessMap);

  const bowlProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.37, 0.0),
    new THREE.Vector2(0.41, 0.055),
    new THREE.Vector2(0.51, 0.24),
    new THREE.Vector2(0.585, 0.45),
    new THREE.Vector2(0.618, 0.60),
    new THREE.Vector2(0.635, 0.66),
    new THREE.Vector2(0.615, 0.692),
    new THREE.Vector2(0.578, 0.678),
    new THREE.Vector2(0.555, 0.56),
    new THREE.Vector2(0.0, 0.56),
  ];
  const bowlGeo = disposer.geo(new THREE.LatheGeometry(bowlProfile, 64));
  // Bake charming soft vertical scalloped fluting into outer bowl wall
  const bPos = bowlGeo.attributes.position;
  for (let i = 0; i < bPos.count; i++) {
    const x = bPos.getX(i);
    const y = bPos.getY(i);
    const z = bPos.getZ(i);
    const r = Math.hypot(x, z);
    if (r > 0.42 && y > 0.06 && y < 0.645) {
      const a = Math.atan2(z, x);
      const fluteMask = Math.sin(((y - 0.06) / 0.585) * Math.PI);
      const delta = Math.sin(a * 20) * 0.016 * fluteMask;
      const scale = (r + delta) / r;
      bPos.setX(i, x * scale);
      bPos.setZ(i, z * scale);
    }
  }
  bowlGeo.computeVertexNormals();

  const bowlMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: terraTex.colorMap,
    roughnessMap: terraTex.roughnessMap,
    roughness: 0.90,
    metalness: 0.0,
  }));
  const bowl = new THREE.Mesh(bowlGeo, bowlMat);
  bowl.castShadow = true;
  bowl.receiveShadow = true;
  group.add(bowl);

  // Dark soil bed under decorative pebbles
  const soilDisk = new THREE.Mesh(
    disposer.geo(new THREE.CircleGeometry(0.56, 36)),
    disposer.mat(new THREE.MeshStandardMaterial({ color: 0x3b2d22, roughness: 0.98 })),
  );
  soilDisk.rotation.x = -Math.PI / 2;
  soilDisk.position.y = 0.565;
  group.add(soilDisk);

  // Bright decorative cream & buff river pebbles (InstancedMesh)
  const pebbleCount = 54;
  const pebbleGeo = disposer.geo(new THREE.SphereGeometry(0.052, 8, 6));
  pebbleGeo.scale(1.18, 0.48, 0.92);
  const pebbleMat = disposer.mat(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.72, metalness: 0.0 }));
  const pebbles = new THREE.InstancedMesh(pebbleGeo, pebbleMat, pebbleCount);
  pebbles.receiveShadow = true;
  const pebbleColors = [
    new THREE.Color('#e4dac8'),
    new THREE.Color('#d8ccb6'),
    new THREE.Color('#efe7d9'),
    new THREE.Color('#c8baa3'),
    new THREE.Color('#b8ab96'),
  ];
  const dummy = new THREE.Object3D();
  for (let i = 0; i < pebbleCount; i++) {
    const a = i * 2.39996 + rng() * 0.35;
    const rad = Math.sqrt((i + 0.5) / pebbleCount) * 0.51;
    dummy.position.set(Math.cos(a) * rad, 0.572 + (rng() - 0.5) * 0.012, Math.sin(a) * rad);
    dummy.rotation.set((rng() - 0.5) * 0.25, rng() * Math.PI * 2, (rng() - 0.5) * 0.25);
    dummy.scale.setScalar(0.68 + rng() * 0.65);
    dummy.updateMatrix();
    pebbles.setMatrixAt(i, dummy.matrix);
    pebbles.setColorAt(i, pebbleColors[Math.floor(rng() * pebbleColors.length)]);
  }
  pebbles.instanceMatrix.needsUpdate = true;
  if (pebbles.instanceColor) pebbles.instanceColor.needsUpdate = true;
  group.add(pebbles);

  // ---- (A) Geometric Spiral Echeveria Rosette (Golden Angle Fibonacci Phyllotaxis!) ----
  const echGroup = new THREE.Group();
  echGroup.position.set(-0.21, 0.578, 0.16);
  const echLeafCount = 44;
  const echLeafGeo = disposer.geo(createEcheveriaLeafGeo());
  const echTex = disposer.tex(createEcheveriaLeafTexture(maxAniso));
  const echMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: echTex,
    roughness: 0.70,
    metalness: 0.0,
  }));
  const echMesh = new THREE.InstancedMesh(echLeafGeo, echMat, echLeafCount);
  echMesh.castShadow = true;
  echMesh.receiveShadow = true;

  const goldenAngle = 2.399963229728653; // 137.508 deg
  for (let i = 0; i < echLeafCount; i++) {
    const t = i / (echLeafCount - 1); // 0 = tight upright center bud, 1 = wide outer ring
    const angle = i * goldenAngle;
    const tiltOut = 0.16 + Math.pow(t, 0.88) * 1.18;
    const radiusOffset = 0.012 + Math.pow(t, 1.05) * 0.072;
    const yOffset = (1 - t) * 0.068;
    const scale = 0.36 + Math.pow(t, 0.78) * 0.82;

    dummy.position.set(Math.sin(angle) * radiusOffset, yOffset, Math.cos(angle) * radiusOffset);
    dummy.rotation.order = 'YXZ';
    dummy.rotation.set(tiltOut, angle, 0);
    dummy.scale.set(scale, scale, scale * (0.9 + 0.16 * t));
    dummy.updateMatrix();
    echMesh.setMatrixAt(i, dummy.matrix);
    // Subtle organic rosette tint shift (cooler inner bud, rosier outer glow)
    const tint = new THREE.Color('#f4fbf7').lerp(new THREE.Color('#fbeeed'), t * 0.55);
    echMesh.setColorAt(i, tint);
  }
  echMesh.instanceMatrix.needsUpdate = true;
  if (echMesh.instanceColor) echMesh.instanceColor.needsUpdate = true;
  echGroup.add(echMesh);
  group.add(echGroup);

  // ---- (B) Plump Ribbed Barrel / Bunny Cactus + Tiny Ear Pup + Coral Flower Bud ----
  const cactusGroup = new THREE.Group();
  cactusGroup.position.set(0.24, 0.56, -0.13);

  const makeRibbedCactusGeo = (rx, ry, ribs) => {
    const g = new THREE.SphereGeometry(1, 36, 18);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i);
      let y = p.getY(i);
      let z = p.getZ(i);
      const r = Math.hypot(x, z);
      const a = Math.atan2(z, x);
      const ribWave = Math.abs(Math.cos(a * ribs * 0.5));
      const ribDepth = 0.15 * Math.pow(r, 0.85);
      const radMult = 1.0 - ribDepth * (1.0 - ribWave);
      x *= rx * radMult;
      z *= rx * radMult;
      // Gently flatten top crown with slight cozy dimple
      y *= ry;
      if (y > ry * 0.65) {
        const crownFade = (1 - r);
        y -= crownFade * crownFade * 0.045 * ry;
      }
      p.setXYZ(i, x, y, z);
    }
    g.computeVertexNormals();
    return g;
  };

  const cactusMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0x6d8b63,
    roughness: 0.72,
    metalness: 0.0,
  }));
  const bodyGeo = disposer.geo(makeRibbedCactusGeo(0.205, 0.305, 11));
  const cactusBody = new THREE.Mesh(bodyGeo, cactusMat);
  cactusBody.position.y = 0.25;
  cactusBody.castShadow = true;
  cactusBody.receiveShadow = true;
  cactusGroup.add(cactusBody);

  // Cute tiny offset cactus pup ("ear")
  const pupGeo = disposer.geo(makeRibbedCactusGeo(0.092, 0.125, 9));
  const pup = new THREE.Mesh(pupGeo, cactusMat);
  pup.position.set(0.168, 0.295, 0.06);
  pup.rotation.z = -0.34;
  pup.castShadow = true;
  pup.receiveShadow = true;
  cactusGroup.add(pup);

  // Warm cream spine-tuft areoles cleanly hugging the rib ridges
  const spineTuftGeos = [];
  const ribs = 11;
  for (let r = 0; r < ribs; r++) {
    const a = (r / ribs) * Math.PI * 2;
    for (let row = 0; row < 4; row++) {
      const phi = 0.42 + row * 0.38;
      const sr = Math.sin(phi) * 0.207;
      const sy = 0.25 + Math.cos(phi) * 0.298;
      const tuft = new THREE.SphereGeometry(0.011, 5, 4);
      tuft.translate(Math.cos(a) * sr, sy, Math.sin(a) * sr);
      spineTuftGeos.push(tuft);
    }
  }
  const tuftsGeo = disposer.geo(mergeStaticGeos(spineTuftGeos));
  const tuftsMat = disposer.mat(new THREE.MeshStandardMaterial({ color: 0xf1e6d2, roughness: 0.92 }));
  cactusGroup.add(new THREE.Mesh(tuftsGeo, tuftsMat));

  // Cheerful tiny coral-pink layered flower bud on top crown!
  const flowerGroup = new THREE.Group();
  flowerGroup.position.set(-0.02, 0.545, 0.01);
  const fPetalGeo = disposer.geo(createSinglePetalGeo());
  const fPetalMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0xe57a6f,
    roughness: 0.55,
    side: THREE.DoubleSide,
  }));
  for (let layer = 0; layer < 2; layer++) {
    const cnt = layer === 0 ? 6 : 5;
    for (let i = 0; i < cnt; i++) {
      const pm = new THREE.Mesh(fPetalGeo, fPetalMat);
      const a = (i / cnt) * Math.PI * 2 + layer * 0.45;
      pm.rotation.order = 'YXZ';
      pm.rotation.set(layer === 0 ? -0.58 : -0.95, a, 0);
      pm.scale.setScalar(layer === 0 ? 1.6 : 1.1);
      flowerGroup.add(pm);
    }
  }
  const centerBud = new THREE.Mesh(
    disposer.geo(new THREE.SphereGeometry(0.025, 8, 6)),
    disposer.mat(new THREE.MeshStandardMaterial({ color: 0xf3c663, roughness: 0.65 })),
  );
  centerBud.position.y = 0.015;
  flowerGroup.add(centerBud);
  cactusGroup.add(flowerGroup);

  group.add(cactusGroup);

  // ---- (C) Trailing String-of-Pearls spilling gracefully over the terracotta rim ----
  const pearlGroup = new THREE.Group();
  const stemMat = disposer.mat(new THREE.MeshStandardMaterial({ color: 0x627c4e, roughness: 0.75 }));
  const pearlMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.34,
    metalness: 0.02,
  }));
  applyWindShader(pearlMat, uWindTime, {
    key: 'mj-pearls-wind-v1',
    ampX: 0.008,
    ampZ: 0.006,
    freq: 1.0,
    heightMin: 0.05,
    heightMax: 0.68,
    instanced: true,
    phaseScale: 5.5,
  });

  const pearlStrands = [
    [
      new THREE.Vector3(0.16, 0.575, 0.36),
      new THREE.Vector3(0.24, 0.72, 0.55),
      new THREE.Vector3(0.28, 0.68, 0.665),
      new THREE.Vector3(0.31, 0.45, 0.695),
      new THREE.Vector3(0.29, 0.21, 0.675),
    ],
    [
      new THREE.Vector3(0.22, 0.575, 0.32),
      new THREE.Vector3(0.35, 0.725, 0.48),
      new THREE.Vector3(0.42, 0.67, 0.59),
      new THREE.Vector3(0.46, 0.46, 0.61),
      new THREE.Vector3(0.48, 0.28, 0.585),
    ],
    [
      new THREE.Vector3(0.08, 0.575, 0.38),
      new THREE.Vector3(0.11, 0.72, 0.59),
      new THREE.Vector3(0.12, 0.66, 0.688),
      new THREE.Vector3(0.14, 0.42, 0.705),
    ],
    [
      new THREE.Vector3(0.19, 0.575, 0.35),
      new THREE.Vector3(0.29, 0.71, 0.52),
      new THREE.Vector3(0.35, 0.65, 0.62),
      new THREE.Vector3(0.39, 0.50, 0.65),
    ],
  ];

  const strandStemGeos = [];
  const pearlPositions = [];
  pearlStrands.forEach((pts, sIdx) => {
    const curve = new THREE.CatmullRomCurve3(pts);
    strandStemGeos.push(buildTaperedBranchGeo(curve, 0.008, 0.004, 18, 6, { seed: 900 + sIdx }));
    const count = sIdx === 0 ? 11 : sIdx === 1 ? 9 : sIdx === 2 ? 9 : 7;
    for (let i = 1; i <= count; i++) {
      const t = i / (count + 0.35);
      const pt = curve.getPointAt(t);
      const side = (i % 2 === 0 ? 1 : -1) * 0.018;
      pearlPositions.push({
        pos: new THREE.Vector3(pt.x + side * 0.65, pt.y - 0.006, pt.z + (rng() - 0.5) * 0.018),
        scale: (1.05 - t * 0.25) * (0.88 + rng() * 0.24),
      });
    }
  });
  pearlGroup.add(new THREE.Mesh(disposer.geo(mergeStaticGeos(strandStemGeos)), stemMat));

  const pearlGeo = disposer.geo(new THREE.SphereGeometry(0.032, 9, 7));
  pearlGeo.scale(0.95, 1.08, 0.95);
  const pearlsMesh = new THREE.InstancedMesh(pearlGeo, pearlMat, pearlPositions.length);
  pearlsMesh.castShadow = true;
  pearlsMesh.receiveShadow = true;
  const pearlPalette = [new THREE.Color('#7f9c6e'), new THREE.Color('#6f8f5c'), new THREE.Color('#92ad7e')];
  pearlPositions.forEach((pp, idx) => {
    dummy.position.copy(pp.pos);
    dummy.rotation.set(rng() * 0.5, rng() * Math.PI * 2, rng() * 0.5);
    dummy.scale.setScalar(pp.scale);
    dummy.updateMatrix();
    pearlsMesh.setMatrixAt(idx, dummy.matrix);
    pearlsMesh.setColorAt(idx, pearlPalette[idx % pearlPalette.length]);
  });
  pearlsMesh.instanceMatrix.needsUpdate = true;
  if (pearlsMesh.instanceColor) pearlsMesh.instanceColor.needsUpdate = true;
  pearlGroup.add(pearlsMesh);
  group.add(pearlGroup);

  // Cute proud mini-jade sprig tucked at back-left (-0.11, 0.56, -0.27) for 360° charm & graceful vertical balance
  const miniJadeStem = new THREE.Mesh(
    disposer.geo(buildTaperedBranchGeo(
      new THREE.CatmullRomCurve3([
        new THREE.Vector3(-0.11, 0.56, -0.26),
        new THREE.Vector3(-0.14, 0.78, -0.28),
        new THREE.Vector3(-0.18, 1.02, -0.25),
      ]),
      0.022, 0.011, 10, 7,
    )),
    disposer.mat(new THREE.MeshStandardMaterial({ color: 0x6f614f, roughness: 0.8 })),
  );
  miniJadeStem.castShadow = true;
  group.add(miniJadeStem);
  const miniLeafGeo = disposer.geo(createJadeLeafGeo());
  const miniLeafMat = disposer.mat(new THREE.MeshStandardMaterial({ color: 0x769464, roughness: 0.36 }));
  for (const [px, py, pz, ry, sc] of [
    [-0.14, 0.72, -0.275, 0.3, 0.78], [-0.14, 0.73, -0.275, 3.3, 0.74],
    [-0.16, 0.86, -0.265, 1.8, 0.72], [-0.16, 0.87, -0.265, -1.3, 0.68],
    [-0.18, 0.99, -0.25, 0.8, 0.64], [-0.18, 1.00, -0.25, -2.2, 0.60],
  ]) {
    const ml = new THREE.Mesh(miniLeafGeo, miniLeafMat);
    ml.position.set(px, py, pz);
    ml.rotation.y = ry;
    ml.scale.setScalar(sc);
    ml.castShadow = true;
    group.add(ml);
  }

  return {
    id: 'succulents',
    group,
    hangGroup: null,
    shadowScale: { x: 1.56, z: 1.48 },
    setHangingVisible() {},
    update() {},
    dispose() {
      group.removeFromParent();
      disposer.dispose();
    },
  };
}

/** Silver-dollar eucalyptus coin leaf texture with subtle pale central vein */
function createEucalyptusLeafTexture(maxAniso) {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');

  const g = ctx.createRadialGradient(size * 0.5, size * 0.5, 4, size * 0.5, size * 0.5, size * 0.52);
  g.addColorStop(0.0, '#a3b8b0');
  g.addColorStop(0.65, '#8fa6a0');
  g.addColorStop(1.0, '#78908a');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = 'rgba(222,232,226,0.52)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.moveTo(size * 0.5, size * 0.94);
  ctx.lineTo(size * 0.5, size * 0.08);
  ctx.stroke();

  ctx.lineWidth = 1.2;
  for (let i = 1; i <= 3; i++) {
    const y = size * (0.78 - i * 0.18);
    ctx.beginPath();
    ctx.moveTo(size * 0.5, y);
    ctx.quadraticCurveTo(size * 0.34, y - 10, size * 0.16, y - 16);
    ctx.moveTo(size * 0.5, y);
    ctx.quadraticCurveTo(size * 0.66, y - 10, size * 0.84, y - 16);
    ctx.stroke();
  }

  return cfgTex(new THREE.CanvasTexture(c), 1, 1, maxAniso, true);
}

/**
 * 5) Cozy Provençal Dried Lavender & Eucalyptus Pitcher Bouquet
 * Wheel-thrown ribbed cream ceramic pitcher with curved handle & twine neck tie,
 * asymmetric sage stems with tiered violet/periwinkle spikes & silvery-green eucalyptus.
 */
function buildLavenderPlant({ maxAniso }) {
  const disposer = createDisposer();
  const rng = mulberry32(9103);
  const group = new THREE.Group();
  group.name = 'plant_lavender';

  const pitcherTex = makeCeramicTextures(maxAniso, {
    seed: 9109,
    stops: [[0.0, '#f3ede2'], [0.55, '#efe8da'], [0.89, '#ded3c1'], [1.0, '#bda78d']],
    speckleCount: 820,
    speckleColor: 'rgba(118,98,76,0.32)',
    lightSpeckleColor: 'rgba(255,252,246,0.34)',
    ringAlpha: 0.055,
    footBand: '#b89f85',
    baseRough: 0.78,
  });
  disposer.tex(pitcherTex.colorMap);
  disposer.tex(pitcherTex.roughnessMap);

  // Wheel-thrown ribbed pitcher vase strictly seated at y = 0
  const pitcherProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.28, 0.0),
    new THREE.Vector2(0.32, 0.055),
    new THREE.Vector2(0.41, 0.21),
    new THREE.Vector2(0.445, 0.36),
    new THREE.Vector2(0.435, 0.45),
    new THREE.Vector2(0.40, 0.56),
    new THREE.Vector2(0.31, 0.69),
    new THREE.Vector2(0.22, 0.80),
    new THREE.Vector2(0.188, 0.88),
    new THREE.Vector2(0.20, 0.96),
    new THREE.Vector2(0.228, 1.03),
    new THREE.Vector2(0.218, 1.055),
    new THREE.Vector2(0.184, 1.02),
    new THREE.Vector2(0.162, 0.88),
    new THREE.Vector2(0.175, 0.66),
    new THREE.Vector2(0.0, 0.66),
  ];
  const pitcherGeo = disposer.geo(new THREE.LatheGeometry(pitcherProfile, 52));
  // Subtle pouring lip spout pulled gracefully toward -X (opposite handle on +X)
  const pPos = pitcherGeo.attributes.position;
  for (let i = 0; i < pPos.count; i++) {
    const x = pPos.getX(i);
    const y = pPos.getY(i);
    const z = pPos.getZ(i);
    if (y > 0.93 && x < -0.02) {
      const spoutT = Math.min(1, (y - 0.93) / 0.125);
      const dirT = Math.max(0, -x / Math.max(0.001, Math.hypot(x, z)));
      const pull = Math.pow(dirT, 2.8) * spoutT;
      pPos.setX(i, x - pull * 0.055);
      pPos.setY(i, y + pull * 0.036);
    }
  }
  pitcherGeo.computeVertexNormals();

  const pitcherMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: pitcherTex.colorMap,
    roughnessMap: pitcherTex.roughnessMap,
    roughness: 0.78,
    metalness: 0.0,
  }));
  const pitcher = new THREE.Mesh(pitcherGeo, pitcherMat);
  pitcher.castShadow = true;
  pitcher.receiveShadow = true;
  group.add(pitcher);

  // Graceful curved pulled handle attached cleanly to shoulder & neck on +X side
  const handleCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.182, 0.865, 0),
    new THREE.Vector3(0.32, 0.895, 0),
    new THREE.Vector3(0.455, 0.78, 0),
    new THREE.Vector3(0.475, 0.59, 0),
    new THREE.Vector3(0.415, 0.44, 0),
    new THREE.Vector3(0.34, 0.39, 0),
  ]);
  const handleGeo = disposer.geo(new THREE.TubeGeometry(handleCurve, 26, 0.032, 10, false));
  // Slightly flatten handle in Z so it feels hand-pulled!
  handleGeo.scale(1.0, 1.0, 1.38);
  const handle = new THREE.Mesh(handleGeo, pitcherMat);
  handle.castShadow = true;
  handle.receiveShadow = true;
  group.add(handle);

  // Dark shadowed throat disk inside pitcher neck
  const throat = new THREE.Mesh(
    disposer.geo(new THREE.CircleGeometry(0.165, 24)),
    disposer.mat(new THREE.MeshStandardMaterial({ color: 0x261f1a, roughness: 0.98 })),
  );
  throat.rotation.x = -Math.PI / 2;
  throat.position.y = 0.74;
  group.add(throat);

  // Cozy natural linen twine collar & tiny bow tied around pitcher neck
  const twineMat = disposer.mat(new THREE.MeshStandardMaterial({ color: 0xc2aa86, roughness: 0.95 }));
  const twineParts = [];
  for (let w = 0; w < 2; w++) {
    const ring = new THREE.TorusGeometry(0.197, 0.011, 8, 32);
    ring.rotateX(Math.PI / 2 + (w === 0 ? 0.03 : -0.025));
    ring.translate(0, 0.858 + w * 0.018, 0);
    twineParts.push(ring);
  }
  // Cute tiny drooping twine tails at front-left (-Z/+Z facing camera)
  twineParts.push(buildTaperedBranchGeo(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.02, 0.86, 0.198),
      new THREE.Vector3(-0.06, 0.76, 0.27),
      new THREE.Vector3(-0.09, 0.64, 0.34),
    ]),
    0.0085, 0.006, 8, 6,
  ));
  twineParts.push(buildTaperedBranchGeo(
    new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.01, 0.86, 0.198),
      new THREE.Vector3(0.05, 0.74, 0.28),
      new THREE.Vector3(0.07, 0.61, 0.37),
    ]),
    0.0085, 0.006, 8, 6,
  ));
  const twineMesh = new THREE.Mesh(disposer.geo(mergeStaticGeos(twineParts)), twineMat);
  twineMesh.castShadow = true;
  group.add(twineMesh);

  // Bouquet pivot anchored at pitcher neck center (0, 0.86, 0) so stems, buds & leaves sway cohesively!
  const bouquetPivot = new THREE.Group();
  bouquetPivot.position.set(0, 0.86, 0);
  group.add(bouquetPivot);

  const stemMat = disposer.mat(new THREE.MeshStandardMaterial({ color: 0x7d9174, roughness: 0.86 }));
  const stemGeos = [];
  const floretTransforms = [];

  // 19 slender gently arching dried lavender stems fanning gracefully outward
  const stemCount = 19;
  for (let i = 0; i < stemCount; i++) {
    const a = (i / stemCount) * Math.PI * 2 + (rng() - 0.5) * 0.28;
    const isTallCenter = i % 5 === 0;
    const reach = isTallCenter ? (0.14 + rng() * 0.14) : (0.28 + rng() * 0.34);
    const height = isTallCenter ? (1.16 + rng() * 0.20) : (0.86 + rng() * 0.34);

    // Originate well inside throat (relative to bouquetPivot y = 0.86)
    const p0 = new THREE.Vector3(Math.cos(a) * (0.01 + rng() * 0.05), -0.14, Math.sin(a) * (0.01 + rng() * 0.05));
    const p1 = new THREE.Vector3(Math.cos(a) * reach * 0.22, 0.24, Math.sin(a) * reach * 0.22);
    const p2 = new THREE.Vector3(Math.cos(a) * reach * 0.65, height * 0.68, Math.sin(a) * reach * 0.65);
    const p3 = new THREE.Vector3(Math.cos(a) * reach, height, Math.sin(a) * reach * 0.92);
    const curve = new THREE.CatmullRomCurve3([p0, p1, p2, p3]);
    stemGeos.push(buildTaperedBranchGeo(curve, 0.010, 0.0045, 14, 6, { seed: 1000 + i }));

    // Stacked whorl tiers of tiny violet/periwinkle lavender blossom buds along top of stem
    const tiers = 5 + (i % 2);
    for (let tIdx = 0; tIdx < tiers; tIdx++) {
      const t = 0.69 + (tIdx / Math.max(1, tiers - 1)) * 0.295;
      const center = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t).normalize();
      const budsInTier = tIdx === tiers - 1 ? 3 : 4 + (tIdx % 2);
      const tierRadius = (1 - (tIdx / tiers) * 0.42) * 0.024;
      for (let b = 0; b < budsInTier; b++) {
        const ba = (b / budsInTier) * Math.PI * 2 + tIdx * 0.72 + rng() * 0.25;
        // Build radial offset roughly perpendicular to stem tangent
        const upRef = Math.abs(tangent.y) < 0.9 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0);
        const right = new THREE.Vector3().crossVectors(tangent, upRef).normalize();
        const fwd = new THREE.Vector3().crossVectors(right, tangent).normalize();
        const off = right.clone().multiplyScalar(Math.cos(ba) * tierRadius).add(fwd.clone().multiplyScalar(Math.sin(ba) * tierRadius));
        const pos = center.clone().add(off);
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), tangent.clone().add(off.clone().multiplyScalar(8)).normalize());
        floretTransforms.push({
          pos,
          quat,
          scale: (0.85 + rng() * 0.35) * (1.08 - (tIdx / tiers) * 0.28),
        });
      }
    }
  }
  const lavenderStems = new THREE.Mesh(disposer.geo(mergeStaticGeos(stemGeos)), stemMat);
  lavenderStems.castShadow = true;
  bouquetPivot.add(lavenderStems);

  // Lavender blossom buds (InstancedMesh)
  const floretGeo = disposer.geo(new THREE.SphereGeometry(0.022, 5, 4));
  floretGeo.scale(0.68, 1.55, 0.68);
  const floretMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.90,
    metalness: 0.0,
  }));
  const florets = new THREE.InstancedMesh(floretGeo, floretMat, floretTransforms.length);
  florets.castShadow = true;
  florets.receiveShadow = true;
  const lavPalette = [
    new THREE.Color('#8e82b5'), // Provençal violet
    new THREE.Color('#b5a9d6'), // soft periwinkle
    new THREE.Color('#cfc6e0'), // faded dried lilac
    new THREE.Color('#7768a3'), // deep lavender
    new THREE.Color('#9f94c6'), // muted lilac
  ];
  const dummy = new THREE.Object3D();
  floretTransforms.forEach((ft, idx) => {
    dummy.position.copy(ft.pos);
    dummy.quaternion.copy(ft.quat);
    dummy.scale.setScalar(ft.scale);
    dummy.updateMatrix();
    florets.setMatrixAt(idx, dummy.matrix);
    florets.setColorAt(idx, lavPalette[Math.floor(rng() * lavPalette.length)]);
  });
  florets.instanceMatrix.needsUpdate = true;
  if (florets.instanceColor) florets.instanceColor.needsUpdate = true;
  bouquetPivot.add(florets);

  // 5 graceful silvery-green silver-dollar eucalyptus sprigs framing the lavender
  const eucStemGeos = [];
  const eucLeafTransforms = [];
  const eucAngles = [-2.55, -1.65, -0.55, 0.72, 2.05];
  eucAngles.forEach((ea, idx) => {
    const reach = 0.42 + (idx % 2) * 0.14;
    const height = 0.62 + (idx % 3) * 0.14;
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(Math.cos(ea) * 0.04, -0.14, Math.sin(ea) * 0.04),
      new THREE.Vector3(Math.cos(ea) * reach * 0.30, 0.22, Math.sin(ea) * reach * 0.30),
      new THREE.Vector3(Math.cos(ea) * reach * 0.72, height * 0.68, Math.sin(ea) * reach * 0.72),
      new THREE.Vector3(Math.cos(ea) * reach, height, Math.sin(ea) * reach * 0.90),
    ]);
    eucStemGeos.push(buildTaperedBranchGeo(curve, 0.011, 0.0045, 14, 6, { seed: 1100 + idx }));

    const pairs = 5;
    for (let p = 0; p < pairs; p++) {
      const t = 0.34 + (p / (pairs - 1)) * 0.62;
      const center = curve.getPointAt(t);
      const tangent = curve.getTangentAt(t).normalize();
      const sideAxis = new THREE.Vector3().crossVectors(tangent, new THREE.Vector3(0, 1, 0)).normalize();
      const sizeScale = 1.0 - p * 0.10;
      for (const side of [-1, 1]) {
        const pos = center.clone().add(sideAxis.clone().multiplyScalar(side * 0.042 * sizeScale));
        eucLeafTransforms.push({
          pos,
          rot: new THREE.Euler(
            0.35 + (rng() - 0.5) * 0.55,
            ea + side * 1.15 + (rng() - 0.5) * 0.4,
            side * 0.48 + (rng() - 0.5) * 0.35,
          ),
          scale: (0.78 + rng() * 0.26) * sizeScale,
        });
      }
    }
  });
  const eucStemMat = disposer.mat(new THREE.MeshStandardMaterial({ color: 0x6c685a, roughness: 0.88 }));
  bouquetPivot.add(new THREE.Mesh(disposer.geo(mergeStaticGeos(eucStemGeos)), eucStemMat));

  const eucLeafGeo = disposer.geo(new THREE.CircleGeometry(0.068, 16));
  // Subtle organic saucer cup on silver-dollar coin leaf
  const elPos = eucLeafGeo.attributes.position;
  for (let i = 0; i < elPos.count; i++) {
    const x = elPos.getX(i);
    const y = elPos.getY(i);
    elPos.setZ(i, (x * x + y * y) * 2.2);
  }
  eucLeafGeo.computeVertexNormals();

  const eucTex = disposer.tex(createEucalyptusLeafTexture(maxAniso));
  const eucLeafMat = disposer.mat(new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: eucTex,
    roughness: 0.70,
    metalness: 0.0,
    side: THREE.DoubleSide,
  }));
  const eucLeaves = new THREE.InstancedMesh(eucLeafGeo, eucLeafMat, eucLeafTransforms.length);
  eucLeaves.castShadow = true;
  eucLeaves.receiveShadow = true;
  const eucPalette = [new THREE.Color('#f4f8f6'), new THREE.Color('#e3eeea'), new THREE.Color('#ffffff')];
  eucLeafTransforms.forEach((lt, idx) => {
    dummy.position.copy(lt.pos);
    dummy.rotation.copy(lt.rot);
    dummy.scale.setScalar(lt.scale);
    dummy.updateMatrix();
    eucLeaves.setMatrixAt(idx, dummy.matrix);
    eucLeaves.setColorAt(idx, eucPalette[idx % eucPalette.length]);
  });
  eucLeaves.instanceMatrix.needsUpdate = true;
  if (eucLeaves.instanceColor) eucLeaves.instanceColor.needsUpdate = true;
  bouquetPivot.add(eucLeaves);

  let localTime = 0;
  return {
    id: 'lavender',
    group,
    hangGroup: null,
    shadowScale: { x: 1.24, z: 1.18 },
    setHangingVisible() {},
    update(dt, reducedMotion) {
      if (reducedMotion || !dt) return;
      localTime += dt;
      // Gentle cohesive breeze sway pinned at the pitcher neck (stems, buds & leaves never detach!)
      bouquetPivot.rotation.z = Math.sin(localTime * 0.92) * 0.018;
      bouquetPivot.rotation.x = Math.cos(localTime * 0.74 + 0.8) * 0.012;
    },
    dispose() {
      group.removeFromParent();
      disposer.dispose();
    },
  };
}

/**
 * Create one of 5 procedural/GLTF cozy desk plants seated strictly at local y = 0.
 *
 * @param {'pothos'|'sakura'|'bonsai'|'succulents'|'lavender'} styleId
 * @param {{ maxAniso?: number, loadingManager?: THREE.LoadingManager, uWindTime?: { value: number }, showHanging?: boolean }} [opts]
 */
export function createPlant(styleId, opts = {}) {
  const {
    maxAniso = 1,
    loadingManager = undefined,
    uWindTime = { value: 0 },
    showHanging = true,
  } = opts;

  const ctx = { maxAniso, loadingManager, uWindTime, showHanging };
  switch (styleId) {
    case 'sakura':
      return buildSakuraPlant(ctx);
    case 'bonsai':
      return buildBonsaiPlant(ctx);
    case 'succulents':
      return buildSucculentsPlant(ctx);
    case 'lavender':
      return buildLavenderPlant(ctx);
    case 'pothos':
    default:
      return buildPothosPlant(ctx);
  }
}
