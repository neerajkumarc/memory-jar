import * as THREE from 'three';
import gsap from 'gsap';
import {
  createGlassNormalMap,
  createGlassRoughnessMap,
  createKnurlBumpMap,
} from './jar/textures.js';
import { mulberry32 } from './core/math.js';

/**
 * Wide-mouth Mason jar dimensions matching Image 2 (1 world unit = 10 cm).
 * Table top: y = 0.00. Centered at origin.
 */
export const JAR_DIMENSIONS = Object.freeze({
  height: 2.0,
  outerRadius: 0.67,
  innerRadius: 0.615,
  wallThickness: 0.055,
  baseThickness: 0.14,
  floorY: 0.14,
  shoulderStartY: 1.24,
  neckStartY: 1.56,
  neckOuterRadius: 0.56,
  neckInnerRadius: 0.505,
  mouthY: 1.98,
  mouthRadius: 0.505,
});

/**
 * Wide-mouth Mason jar closed double-wall LatheGeometry profile (FrontSide outward winding):
 * outer base center -> rounded heavy heel -> vertical body -> rounded shoulder ->
 * wide threaded neck -> rounded lip -> inner neck -> inner shoulder -> inner wall ->
 * rounded inner floor fillet -> inner base center.
 */
function buildWideMouthJarProfile() {
  /** @type {THREE.Vector2[]} */
  const pts = [];
  const addCubic = (p0, p1, p2, p3, steps) => {
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      pts.push(new THREE.Vector2(
        u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0],
        u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1],
      ));
    }
  };

  // --- OUTER SURFACE ---
  pts.push(new THREE.Vector2(0.0005, 0.014));
  pts.push(new THREE.Vector2(0.22, 0.012));
  pts.push(new THREE.Vector2(0.42, 0.004));
  pts.push(new THREE.Vector2(0.51, 0.0));
  pts.push(new THREE.Vector2(0.555, 0.0));
  // Heavy rounded glass heel
  addCubic([0.555, 0.0], [0.625, 0.0], [0.67, 0.055], [0.67, 0.16], 10);
  // Subtle body curve
  pts.push(new THREE.Vector2(0.672, 0.48));
  pts.push(new THREE.Vector2(0.672, 0.86));
  pts.push(new THREE.Vector2(0.67, 1.24));
  // Smooth wide-mouth shoulder curving gently into the neck
  addCubic([0.67, 1.24], [0.67, 1.44], [0.615, 1.50], [0.562, 1.58], 16);
  // Subtle twine groove ridge collar below threads
  pts.push(new THREE.Vector2(0.56, 1.62));
  pts.push(new THREE.Vector2(0.568, 1.66));
  pts.push(new THREE.Vector2(0.56, 1.70));
  // Outer threaded neck
  pts.push(new THREE.Vector2(0.56, 1.92));
  // Soft thick rolled mouth lip
  addCubic([0.56, 1.92], [0.576, 1.938], [0.576, 1.968], [0.555, 1.984], 7);
  addCubic([0.555, 1.984], [0.542, 1.992], [0.525, 1.992], [0.512, 1.984], 6);

  // --- INNER SURFACE ---
  addCubic([0.512, 1.984], [0.503, 1.972], [0.504, 1.948], [0.505, 1.92], 6);
  pts.push(new THREE.Vector2(0.505, 1.58));
  addCubic([0.505, 1.58], [0.55, 1.48], [0.615, 1.42], [0.615, 1.24], 14);
  pts.push(new THREE.Vector2(0.615, 0.86));
  pts.push(new THREE.Vector2(0.615, 0.48));
  pts.push(new THREE.Vector2(0.615, 0.24));
  // Rounded heavy floor fillet
  addCubic([0.615, 0.24], [0.615, 0.175], [0.57, 0.145], [0.50, 0.142], 9);
  pts.push(new THREE.Vector2(0.30, 0.14));
  pts.push(new THREE.Vector2(0.14, 0.14));
  pts.push(new THREE.Vector2(0.0005, 0.14));

  return pts;
}

/** Helical glass screw thread wrapping tightly around the wide-mouth neck */
function buildNeckThreadGeometry(tubularSegments = 144, radialSegments = 10) {
  const turns = 2.4;
  const startY = 1.72;
  const endY = 1.90;
  const baseRadius = 0.558;
  const peakOffset = 0.015;
  const steps = 112;
  const pts = [];
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const angle = t * turns * Math.PI * 2;
    const taper =
      Math.sin(Math.min(1, t / 0.12) * Math.PI * 0.5) *
      Math.sin(Math.min(1, (1 - t) / 0.12) * Math.PI * 0.5);
    const r = baseRadius + peakOffset * taper;
    const y = startY + (endY - startY) * t;
    pts.push(new THREE.Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), tubularSegments, 0.013, radialSegments, false);
}

/**
 * Circular brushed anisotropy direction map for the silver lid top disc.
 * Three.js anisotropyMap encodes local tangent direction (cos(theta), sin(theta)) in RG [0..1].
 */
function createCircularAnisotropyMap() {
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const d = img.data;
  const cx = size * 0.5;
  const cy = size * 0.5;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x - cx;
      const dy = y - cy;
      const len = Math.hypot(dx, dy);
      // Tangent vector perpendicular to radius -> concentric circular brush lines.
      // Fade strength smoothly to 0 at the disc center so bilinear filtering never normalizes (0,0).
      const tx = len > 0.001 ? -dy / len : 1.0;
      const ty = len > 0.001 ? dx / len : 0.0;
      const strength = Math.min(1, len / 12);
      const idx = (y * size + x) * 4;
      d[idx] = Math.round((tx * 0.5 + 0.5) * 255);
      d[idx + 1] = Math.round((ty * 0.5 + 0.5) * 255);
      d[idx + 2] = Math.round(strength * 255);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/** Fine circular brushed scratches roughness map for metallic silver lid */
function createSilverRoughnessMap(radial = true) {
  const w = 512;
  const h = radial ? 512 : 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const rng = mulberry32(radial ? 7171 : 7272);

  // Base ~0.28 effective when material.roughness = 0.28
  ctx.fillStyle = 'rgb(218, 218, 218)';
  ctx.fillRect(0, 0, w, h);

  if (radial) {
    const cx = w * 0.5;
    const cy = h * 0.5;
    for (let r = 2; r < w * 0.52; r += 1.4) {
      const v = 185 + Math.floor(rng() * 70);
      ctx.strokeStyle = `rgba(${v},${v},${v},0.48)`;
      ctx.lineWidth = 0.8 + rng() * 0.8;
      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    // Tiny hair-thin micro-scratches across top disc
    for (let i = 0; i < 45; i++) {
      const ang = rng() * Math.PI * 2;
      const rr = rng() * w * 0.42;
      const sx = cx + Math.cos(ang) * rr;
      const sy = cy + Math.sin(ang) * rr;
      const sa = rng() * Math.PI * 2;
      const sl = 18 + rng() * 65;
      ctx.strokeStyle = `rgba(248,248,248,${0.12 + rng() * 0.2})`;
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + Math.cos(sa) * sl, sy + Math.sin(sa) * sl);
      ctx.stroke();
    }
  } else {
    for (let y = 0; y < h; y += 1) {
      const v = 185 + Math.floor(rng() * 68);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(0, y, w, 1);
    }
  }

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = radial ? THREE.ClampToEdgeWrapping : THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Silver knurl albedo map (subtle valley darkening on bright brushed silver) */
function createSilverKnurlColorMap() {
  const w = 512;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(w, h);
  const d = img.data;
  const ridges = 120;
  for (let y = 0; y < h; y++) {
    const v = y / h;
    const band = Math.min(Math.min(1, v / 0.16), Math.min(1, (1 - v) / 0.16));
    for (let x = 0; x < w; x++) {
      const flute = Math.sin((x / w) * ridges * Math.PI * 2);
      const crest = 0.5 + 0.5 * flute;
      const val = Math.round((0.52 + crest * 0.46 * band + (1 - band) * 0.24) * 255);
      const idx = (y * w + x) * 4;
      d[idx] = val;
      d[idx + 1] = val;
      d[idx + 2] = Math.min(255, val + 2);
      d[idx + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.needsUpdate = true;
  return tex;
}

/** Subtle contact shadow & ultra-restrained golden caustic accent (no painted-on glowing ring!) */
function createJarBaseDecals() {
  const group = new THREE.Group();
  group.name = 'jar-decals';

  // Soft realistic double-layer contact shadow shifted forward-right (away from back-left sun)
  const size = 512;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const cx = size * 0.5;
  const cy = size * 0.5;

  // Soft diagonal penumbra cast forward-right
  ctx.save();
  ctx.translate(cx + 38, cy + 20);
  ctx.scale(1.22, 0.94);
  const pen = ctx.createRadialGradient(0, 0, size * 0.08, 0, 0, size * 0.42);
  pen.addColorStop(0.0, 'rgba(34, 24, 14, 0.26)');
  pen.addColorStop(0.48, 'rgba(38, 26, 15, 0.18)');
  pen.addColorStop(0.82, 'rgba(42, 28, 16, 0.05)');
  pen.addColorStop(1.0, 'rgba(42, 28, 16, 0.0)');
  ctx.fillStyle = pen;
  ctx.beginPath();
  ctx.arc(0, 0, size * 0.42, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Tight AO contact ring right under the thick glass heel (lighter center so glass feels clear)
  const heel = ctx.createRadialGradient(cx, cy, 0, cx, cy, size * 0.48);
  heel.addColorStop(0.0, 'rgba(44, 30, 18, 0.14)');
  heel.addColorStop(0.42, 'rgba(34, 22, 12, 0.24)');
  heel.addColorStop(0.54, 'rgba(20, 12, 6, 0.56)');
  heel.addColorStop(0.60, 'rgba(28, 18, 10, 0.36)');
  heel.addColorStop(0.72, 'rgba(42, 28, 16, 0.07)');
  heel.addColorStop(1.0, 'rgba(42, 28, 16, 0.0)');
  ctx.fillStyle = heel;
  ctx.fillRect(0, 0, size, size);

  const shadowTex = new THREE.CanvasTexture(c);
  shadowTex.colorSpace = THREE.SRGBColorSpace;
  const shadowGeo = new THREE.PlaneGeometry(2.35, 2.35);
  shadowGeo.rotateX(-Math.PI / 2);
  const shadowMat = new THREE.MeshBasicMaterial({
    map: shadowTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.94,
  });
  const shadowMesh = new THREE.Mesh(shadowGeo, shadowMat);
  shadowMesh.position.y = 0.002;
  shadowMesh.renderOrder = 1;
  group.add(shadowMesh);

  // Subtle whisper of refracted golden sunlight (NOT a glowing ring!)
  const cc = document.createElement('canvas');
  cc.width = 256;
  cc.height = 256;
  const cCtx = cc.getContext('2d');
  cCtx.save();
  cCtx.translate(148, 140);
  cCtx.rotate(0.42);
  cCtx.scale(1.4, 0.62);
  const cg = cCtx.createRadialGradient(0, 0, 4, 0, 0, 68);
  cg.addColorStop(0.0, 'rgba(255, 240, 200, 0.28)');
  cg.addColorStop(0.45, 'rgba(255, 228, 178, 0.12)');
  cg.addColorStop(1.0, 'rgba(255, 228, 178, 0.0)');
  cCtx.fillStyle = cg;
  cCtx.beginPath();
  cCtx.arc(0, 0, 68, 0, Math.PI * 2);
  cCtx.fill();
  cCtx.restore();

  const causticTex = new THREE.CanvasTexture(cc);
  causticTex.colorSpace = THREE.SRGBColorSpace;
  const causticGeo = new THREE.PlaneGeometry(1.9, 1.9);
  causticGeo.rotateX(-Math.PI / 2);
  const causticMat = new THREE.MeshBasicMaterial({
    map: causticTex,
    transparent: true,
    depthWrite: false,
    opacity: 0.20,
    blending: THREE.AdditiveBlending,
  });
  const causticMesh = new THREE.Mesh(causticGeo, causticMat);
  causticMesh.position.set(0.32, 0.003, 0.18);
  causticMesh.renderOrder = 2;
  group.add(causticMesh);

  return {
    group,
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

/**
 * Draw crisp handwritten "Memories" with curved underline onto a cream kraft tag canvas.
 * Awaits document.fonts.load('Caveat') before rendering so text is never drawn in fallback font.
 * @param {number|string} year
 */
async function createKraftTagCanvas(year) {
  try {
    await document.fonts?.ready;
    await Promise.allSettled([
      document.fonts.load('500 86px "Caveat"'),
      document.fonts.load('400 86px "Caveat"'),
      document.fonts.load('400 109px "Caveat"'),
    ]);
  } catch {
    // proceed if fonts unavailable
  }

  const w = 512;
  const h = 672;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const rng = mulberry32(2026);

  // Warm cream kraft paper stock (#EADBC4)
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0.0, '#efe1cb');
  bg.addColorStop(0.55, '#e8d7be');
  bg.addColorStop(1.0, '#decaa9');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle organic kraft pulp flecks & fibres
  const img = ctx.getImageData(0, 0, w, h);
  for (let i = 0; i < img.data.length; i += 4) {
    const n = (rng() - 0.5) * 14;
    img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
    img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n * 0.95));
    img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n * 0.85));
  }
  ctx.putImageData(img, 0, 0);

  for (let i = 0; i < 240; i++) {
    const fx = rng() * w;
    const fy = rng() * h;
    const len = 2 + rng() * 7;
    const ang = rng() * Math.PI * 2;
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(130, 102, 72, 0.14)' : 'rgba(255, 248, 234, 0.18)';
    ctx.lineWidth = 0.6 + rng() * 0.7;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
    ctx.stroke();
  }

  // Slight edge darkening around tag perimeter
  ctx.strokeStyle = 'rgba(116, 88, 60, 0.18)';
  ctx.lineWidth = 11;
  ctx.strokeRect(0, 0, w, h);

  // Soft espresso-sepia cursive text matching the note handwriting font ("Caveat")
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#2a211a';

  const yearLabel = String(year ?? '').trim();
  if (yearLabel) {
    ctx.globalAlpha = 0.88;
    ctx.font = '500 86px "Caveat", cursive';
    ctx.fillText(yearLabel, w * 0.5, h * 0.415, w * 0.68);
    ctx.globalAlpha = 1.0;
  }

  // "Memories"
  ctx.font = '400 109px "Caveat", cursive';
  ctx.fillText('Memories', w * 0.5, yearLabel ? h * 0.56 : h * 0.52, w * 0.78);

  // Slightly arched hand-drawn underline
  const underY = yearLabel ? 0.685 : 0.65;
  ctx.strokeStyle = '#2a211a';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h * underY);
  ctx.quadraticCurveTo(w * 0.50, h * (underY - 0.032), w * 0.78, h * (underY - 0.012));
  ctx.stroke();
  ctx.restore();

  return c;
}

/**
 * Create the hero wide-mouth Mason jar with:
 * - Thick crystal-clear soda-lime glass (112 radial segments high, 64 low)
 * - Helical glass neck threads
 * - Separate metallic silver brushed anisotropic screw lid (unscrews to sill!)
 * - 3-wrap twisted jute twine + bow (2 loops + 2 loose ends)
 * - Extruded cream kraft hang tag w/ metal eyelet & dynamic "<year> MEMORIES"
 * - Spring-damped pendulum sway & wobble impulse response
 *
 * @param {THREE.LoadingManager} [loadingManager]
 * @param {{ year?: number, sillRestPos?: THREE.Vector3, maxAnisotropy?: number }} [opts]
 */
export function createJar(loadingManager, opts = {}) {
  const maxTagAnisotropy = Math.min(4, Math.max(1, opts.maxAnisotropy ?? 4));
  let tagAnisotropy = maxTagAnisotropy;
  const group = new THREE.Group();
  group.name = 'memory-jar';

  // Inner pivot tilts slightly for tap/hover wobble without moving base shadow
  const wobblePivot = new THREE.Group();
  wobblePivot.name = 'jar-wobble-pivot';
  group.add(wobblePivot);

  const initialYear = opts.year ?? new Date().getFullYear();
  const sillRestPos = opts.sillRestPos ?? new THREE.Vector3(1.38, 0, -0.06);

  // ---- 1) Thick Crystal-Clear Glass Body ----
  const glassRoughnessMap = createGlassRoughnessMap();
  const glassNormalMap = createGlassNormalMap();

  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0.0,
    roughness: 0.14, // multiplied by ~0.23 base roughnessMap -> ~0.032 effective clean glass
    roughnessMap: glassRoughnessMap,
    normalMap: glassNormalMap,
    normalScale: new THREE.Vector2(0.012, 0.012), // very subtle hand-blown waviness
    transmission: 1.0,
    ior: 1.5,
    thickness: 0.045,
    attenuationColor: new THREE.Color(0xeef8f2), // crisp faint soda-lime green edge tint
    attenuationDistance: 8.5, // keeps interior luminous & true to paper color
    specularIntensity: 1.0,
    specularColor: new THREE.Color(0xffffff),
    clearcoat: 0.35,
    clearcoatRoughness: 0.045,
    envMapIntensity: 1.05,
    transparent: false,
    side: THREE.FrontSide,
  });

  const profile = buildWideMouthJarProfile();
  const bodyGeoHigh = new THREE.LatheGeometry(profile, 96);
  bodyGeoHigh.computeVertexNormals();
  const bodyGeoLow = new THREE.LatheGeometry(profile, 56);
  bodyGeoLow.computeVertexNormals();

  const bodyHigh = new THREE.Mesh(bodyGeoHigh, glassMaterial);
  bodyHigh.name = 'jar-glass-high';
  const bodyLow = new THREE.Mesh(bodyGeoLow, glassMaterial);
  bodyLow.name = 'jar-glass-low';
  const bodyLod = new THREE.LOD();
  bodyLod.addLevel(bodyHigh, 0);
  bodyLod.addLevel(bodyLow, 10);
  wobblePivot.add(bodyLod);

  const threadGeoHigh = buildNeckThreadGeometry(144, 10);
  const threadGeoLow = buildNeckThreadGeometry(72, 6);
  const threadHigh = new THREE.Mesh(threadGeoHigh, glassMaterial);
  const threadLow = new THREE.Mesh(threadGeoLow, glassMaterial);
  const threadLod = new THREE.LOD();
  threadLod.addLevel(threadHigh, 0);
  threadLod.addLevel(threadLow, 10);
  wobblePivot.add(threadLod);

  // ---- 2) Metallic Brushed Silver Screw Lid (separate object on jar Y axis!) ----
  const lidGroup = new THREE.Group();
  lidGroup.name = 'jar-silver-lid';

  const anisoMap = createCircularAnisotropyMap();
  const silverRadialRough = createSilverRoughnessMap(true);
  const silverSkirtRough = createSilverRoughnessMap(false);
  const knurlBump = createKnurlBumpMap();
  const silverKnurlColor = createSilverKnurlColorMap();

  const lidTopMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xbec3c8),
    metalness: 1.0,
    roughness: 0.36,
    roughnessMap: silverRadialRough,
    anisotropy: 0.62,
    anisotropyMap: anisoMap,
    envMapIntensity: 0.58,
  });

  const lidSkirtMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xb8bdc2),
    metalness: 1.0,
    roughness: 0.36,
    roughnessMap: silverSkirtRough,
    anisotropy: 0.56,
    envMapIntensity: 0.60,
  });

  const lidKnurlMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xc0c5ca),
    map: silverKnurlColor,
    metalness: 1.0,
    roughness: 0.36,
    roughnessMap: silverSkirtRough,
    bumpMap: knurlBump,
    bumpScale: 0.015,
    envMapIntensity: 0.66,
  });

  const gasketMat = new THREE.MeshStandardMaterial({
    color: 0x3b3b3d,
    roughness: 0.85,
    metalness: 0.0,
  });

  // Wide-mouth lid shell seated cleanly over the upper glass threads (y = 1.72..2.05)
  const lidProfile = [
    new THREE.Vector2(0.0005, 1.988),
    new THREE.Vector2(0.562, 1.988),
    new THREE.Vector2(0.578, 1.972),
    new THREE.Vector2(0.578, 1.762),
    new THREE.Vector2(0.584, 1.740),
    new THREE.Vector2(0.598, 1.734),
    new THREE.Vector2(0.610, 1.744), // rolled bottom rim bead
    new THREE.Vector2(0.610, 1.758),
    new THREE.Vector2(0.600, 1.772),
    new THREE.Vector2(0.600, 2.008),
    new THREE.Vector2(0.592, 2.028),
    new THREE.Vector2(0.574, 2.044),
    new THREE.Vector2(0.548, 2.048), // flat top rim ring
    new THREE.Vector2(0.520, 2.048),
    new THREE.Vector2(0.506, 2.040), // slight recessed center disc step
    new THREE.Vector2(0.0005, 2.040),
  ];
  const lidShellGeo = new THREE.LatheGeometry(lidProfile, 96);
  lidShellGeo.computeVertexNormals();
  const lidShell = new THREE.Mesh(lidShellGeo, lidSkirtMat);
  lidShell.castShadow = true;
  lidShell.receiveShadow = true;
  lidGroup.add(lidShell);

  // Separate circular disc top with polar UVs for true concentric brushed anisotropy!
  const lidTopGeo = new THREE.CircleGeometry(0.510, 96);
  lidTopGeo.rotateX(-Math.PI / 2);
  const lidTop = new THREE.Mesh(lidTopGeo, lidTopMat);
  lidTop.position.y = 2.041;
  lidTop.receiveShadow = true;
  lidGroup.add(lidTop);

  // Knurled grip band around wide-mouth skirt
  const knurlGeo = new THREE.CylinderGeometry(0.6015, 0.6015, 0.195, 128, 1, true);
  const knurlMesh = new THREE.Mesh(knurlGeo, lidKnurlMat);
  knurlMesh.position.y = 1.888;
  knurlMesh.castShadow = true;
  knurlMesh.receiveShadow = true;
  lidGroup.add(knurlMesh);

  // Inner sealing gasket ring
  const gasketGeo = new THREE.RingGeometry(0.495, 0.568, 64);
  gasketGeo.rotateX(Math.PI / 2);
  const gasket = new THREE.Mesh(gasketGeo, gasketMat);
  gasket.position.y = 1.986;
  lidGroup.add(gasket);

  // Rotate lid so LatheGeometry/Cylinder UV seam sits toward the rear
  lidGroup.rotation.y = Math.PI * 0.82;
  // Pivot lid around jar Y axis
  wobblePivot.add(lidGroup);

  // ---- 3) Twisted Jute Twine Ribbon, Bow & Hanging Kraft Tag (below lid!) ----
  const twineGroup = new THREE.Group();
  twineGroup.name = 'jar-twine-and-tag';

  const texLoader = new THREE.TextureLoader(loadingManager);
  const loadTwineTex = (url, isSRGB) => {
    const t = texLoader.load(url);
    t.wrapS = THREE.RepeatWrapping;
    t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(22, 2.2);
    t.colorSpace = isSRGB ? THREE.SRGBColorSpace : THREE.NoColorSpace;
    return t;
  };
  const twineDiff = loadTwineTex('/assets/twine/twine_diff_1k.jpg', true);
  const twineNor = loadTwineTex('/assets/twine/twine_nor_gl_1k.jpg', false);
  const twineRough = loadTwineTex('/assets/twine/twine_rough_1k.jpg', false);

  const twineMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xa88b64),
    map: twineDiff,
    normalMap: twineNor,
    normalScale: new THREE.Vector2(2.2, 2.2),
    roughnessMap: twineRough,
    roughness: 0.97,
    metalness: 0.0,
    sheen: 0.32,
    sheenRoughness: 0.94,
    sheenColor: new THREE.Color(0xdcc8a8),
  });

  // 3 irregular wraps seated snugly around lower neck (y = 1.56..1.66, cleanly below silver lid!)
  const rng = mulberry32(8831);
  const wrapCount = 3;
  for (let w = 0; w < wrapCount; w++) {
    const pts = [];
    const baseY = 1.585 + w * 0.028;
    const baseR = 0.578 + w * 0.004;
    const segs = 36;
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      const rJit = (rng() - 0.5) * 0.007;
      const yJit = Math.sin(a * 3 + w * 1.9) * 0.011 + (rng() - 0.5) * 0.004;
      pts.push(new THREE.Vector3(Math.sin(a) * (baseR + rJit), baseY + yJit, Math.cos(a) * (baseR + rJit)));
    }
    const curve = new THREE.CatmullRomCurve3(pts, true);
    const tubeGeo = new THREE.TubeGeometry(curve, 96, 0.0165, 8, true);
    const wrapMesh = new THREE.Mesh(tubeGeo, twineMat);
    wrapMesh.castShadow = true;
    wrapMesh.receiveShadow = true;
    twineGroup.add(wrapMesh);
  }

  // Tied bow positioned front-right on the neck (matches Image 2!)
  const bowAngle = 0.52; // radians from +Z toward +X
  const knotPos = new THREE.Vector3(
    Math.sin(bowAngle) * 0.598,
    1.62,
    Math.cos(bowAngle) * 0.598,
  );
  const bowGroup = new THREE.Group();
  bowGroup.name = 'twine-bow';
  bowGroup.position.copy(knotPos);
  bowGroup.rotation.y = bowAngle;

  // Center knot
  const knot = new THREE.Mesh(new THREE.SphereGeometry(0.036, 14, 12), twineMat);
  knot.scale.set(1.25, 0.95, 0.85);
  knot.castShadow = true;
  bowGroup.add(knot);

  // Left & right puffy bow loops
  const leftLoopCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(-0.14, 0.09, 0.05),
    new THREE.Vector3(-0.27, 0.06, 0.02),
    new THREE.Vector3(-0.22, -0.05, 0.01),
    new THREE.Vector3(-0.02, -0.01, 0),
  ]);
  const rightLoopCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.16, 0.11, 0.04),
    new THREE.Vector3(0.32, 0.08, -0.02),
    new THREE.Vector3(0.28, -0.05, -0.02),
    new THREE.Vector3(0.02, -0.01, 0),
  ]);
  const leftLoop = new THREE.Mesh(new THREE.TubeGeometry(leftLoopCurve, 28, 0.0155, 8, false), twineMat);
  const rightLoop = new THREE.Mesh(new THREE.TubeGeometry(rightLoopCurve, 28, 0.0155, 8, false), twineMat);
  leftLoop.castShadow = true;
  rightLoop.castShadow = true;
  bowGroup.add(leftLoop, rightLoop);

  // Two loose dangling ends
  const tailLeftCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.01, -0.01, 0.01),
    new THREE.Vector3(-0.07, -0.14, 0.06),
    new THREE.Vector3(-0.14, -0.29, 0.04),
    new THREE.Vector3(-0.18, -0.40, 0.02),
  ]);
  const tailRightCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.01, -0.01, 0.01),
    new THREE.Vector3(0.14, -0.10, 0.06),
    new THREE.Vector3(0.28, -0.24, 0.02),
    new THREE.Vector3(0.36, -0.34, -0.04),
  ]);
  const tailLeft = new THREE.Mesh(new THREE.TubeGeometry(tailLeftCurve, 20, 0.014, 7, false), twineMat);
  const tailRight = new THREE.Mesh(new THREE.TubeGeometry(tailRightCurve, 20, 0.014, 7, false), twineMat);
  tailLeft.castShadow = true;
  tailRight.castShadow = true;
  bowGroup.add(tailLeft, tailRight);

  twineGroup.add(bowGroup);

  // ---- 4) Extruded Cream Kraft Hang Tag with Eyelet & Damped Pendulum Pivot ----
  const tagPivot = new THREE.Group();
  tagPivot.name = 'kraft-tag-pendulum';
  tagPivot.position.set(knotPos.x + 0.03, knotPos.y - 0.02, knotPos.z + 0.025);
  // Rest angled slightly forward-right along the jar shoulder (matches Image 2!)
  tagPivot.rotation.set(-0.22, 0.36, 0.16);

  // Short twine string tying knot down to the eyelet
  const stringCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.02, -0.09, 0.02),
    new THREE.Vector3(0.025, -0.19, 0.015),
  ]);
  const tagString = new THREE.Mesh(new THREE.TubeGeometry(stringCurve, 12, 0.011, 6, false), twineMat);
  tagPivot.add(tagString);

  // Tag dimensions
  const tw = 0.56;
  const th = 0.72;
  const chamferX = 0.14;
  const chamferY = 0.14;

  // Classic pointed/clipped-shoulder hang tag silhouette
  const tagShape = new THREE.Shape();
  tagShape.moveTo(-tw / 2, -th);
  tagShape.lineTo(tw / 2, -th);
  tagShape.lineTo(tw / 2, -chamferY);
  tagShape.lineTo(tw / 2 - chamferX, 0);
  tagShape.lineTo(-tw / 2 + chamferX, 0);
  tagShape.lineTo(-tw / 2, -chamferY);
  tagShape.closePath();

  // Punched circular hole at top center
  const holePath = new THREE.Path();
  const holeY = -0.088;
  holePath.absarc(0, holeY, 0.034, 0, Math.PI * 2, true);
  tagShape.holes.push(holePath);

  const tagGeo = new THREE.ExtrudeGeometry(tagShape, {
    depth: 0.012,
    bevelEnabled: true,
    bevelSegments: 2,
    bevelSize: 0.004,
    bevelThickness: 0.004,
  });
  // Normalize UVs on front face so CanvasTexture fills the tag cleanly
  const tPos = tagGeo.attributes.position;
  const tUv = tagGeo.attributes.uv;
  for (let i = 0; i < tPos.count; i++) {
    const px = tPos.getX(i);
    const py = tPos.getY(i);
    tUv.setXY(i, (px + tw / 2) / tw, (py + th) / th);
  }

  const tagSideMat = new THREE.MeshStandardMaterial({ color: 0xd5c09f, roughness: 0.92 });
  const tagFrontMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.90,
    metalness: 0.0,
  });

  const tagBody = new THREE.Group();
  tagBody.position.set(0.025, -0.14, 0.008);
  const tagMesh = new THREE.Mesh(tagGeo, [tagFrontMat, tagSideMat]);
  tagMesh.castShadow = true;
  tagMesh.receiveShadow = true;
  tagBody.add(tagMesh);

  // Small aged metal eyelet ring
  const eyeletMat = new THREE.MeshStandardMaterial({
    color: 0x9c8b70,
    metalness: 0.82,
    roughness: 0.34,
  });
  const eyelet = new THREE.Mesh(new THREE.TorusGeometry(0.038, 0.010, 10, 24), eyeletMat);
  eyelet.position.set(0, holeY, 0.016);
  tagBody.add(eyelet);

  const eyeletBack = eyelet.clone();
  eyeletBack.position.z = -0.004;
  tagBody.add(eyeletBack);

  tagPivot.add(tagBody);
  twineGroup.add(tagPivot);
  wobblePivot.add(twineGroup);

  /** @type {THREE.CanvasTexture | null} */
  let tagTexture = null;
  let currentTagYear = initialYear;
  let renderedTagYear = null;
  let tagRenderSeq = 0;

  async function updateTagYear(year, force = false) {
    const nextYear = year ?? new Date().getFullYear();
    if (!force && tagTexture && String(nextYear) === String(renderedTagYear)) {
      return;
    }
    currentTagYear = nextYear;
    const seq = ++tagRenderSeq;
    const canvas = await createKraftTagCanvas(nextYear);
    if (seq !== tagRenderSeq) return;
    const nextTex = new THREE.CanvasTexture(canvas);
    nextTex.colorSpace = THREE.SRGBColorSpace;
    nextTex.anisotropy = tagAnisotropy;
    nextTex.needsUpdate = true;
    const prev = tagTexture;
    tagTexture = nextTex;
    renderedTagYear = nextYear;
    tagFrontMat.map = nextTex;
    tagFrontMat.needsUpdate = true;
    prev?.dispose();
  }
  // Draw immediately on creation (fonts awaited inside)
  const tagReadyPromise = updateTagYear(initialYear, true);

  // ---- 5) Grounded Contact Shadow & Subtle Caustic ----
  const decals = createJarBaseDecals();
  group.add(decals.group);

  // ---- 6) Lid Open/Close GSAP Timelines (unscrews rotating upward -> sets down on oak sill!) ----
  /** @type {gsap.core.Timeline | null} */
  let activeLidTl = null;
  let isLidOpen = false;

  function killLidTl() {
    if (activeLidTl) {
      activeLidTl.kill();
      activeLidTl = null;
    }
  }

  function openLid() {
    killLidTl();
    isLidOpen = true;
    const tl = gsap.timeline({ onComplete: () => { if (activeLidTl === tl) activeLidTl = null; } });
    activeLidTl = tl;

    // Step 1: Unscrew rotating upward along the neck threads (1.8 turns)
    tl.to(lidGroup.rotation, { y: Math.PI * 3.6, duration: 0.78, ease: 'power2.inOut' }, 0);
    tl.to(lidGroup.position, { y: 0.24, duration: 0.78, ease: 'power2.inOut' }, 0);

    // Step 2: Arc smoothly out and set down upside-down or flat on the oak sill to the right
    tl.to(lidGroup.position, {
      x: sillRestPos.x,
      y: -1.73, // seats rolled bottom rim cleanly at y = 0!
      z: sillRestPos.z,
      duration: 0.85,
      ease: 'power2.inOut',
    }, 0.68);
    tl.to(lidGroup.rotation, {
      z: 0,
      x: 0,
      duration: 0.75,
      ease: 'power2.out',
    }, 0.68);

    return tl;
  }

  function closeLid(opts = {}) {
    killLidTl();
    isLidOpen = false;
    const tl = gsap.timeline({ onComplete: () => { if (activeLidTl === tl) activeLidTl = null; } });
    activeLidTl = tl;

    // Step 1: Lift off the oak sill and hover over the mouth
    tl.to(lidGroup.position, {
      x: 0,
      y: 0.28,
      z: 0,
      duration: 0.72,
      ease: 'power2.inOut',
    }, 0);

    // Step 2: Screw back down cleanly onto the glass threads
    if (typeof opts.onScrewStart === 'function') {
      tl.call(opts.onScrewStart, null, 0.64);
    }
    tl.to(lidGroup.rotation, { y: Math.PI * 0.82, duration: 0.78, ease: 'power2.out' }, 0.64);
    tl.to(lidGroup.position, { y: 0, duration: 0.78, ease: 'power2.out' }, 0.64);

    return tl;
  }

  // ---- 7) Jar Wobble & Damped Pendulum Tag Physics ----
  let wobbleVelZ = 0;
  let wobbleAngZ = 0;
  let tagVelZ = 0;
  let tagAngZ = 0;
  let tagVelX = 0;
  let tagAngX = 0;
  let ambientPhase = 0;

  function bump(strength = 1.0) {
    wobbleVelZ += (Math.random() > 0.5 ? 1 : -1) * 0.28 * strength;
    tagVelZ += (1.8 + Math.random() * 1.1) * (Math.random() > 0.3 ? 1 : -1) * strength;
    tagVelX += (0.8 + Math.random() * 0.6) * strength;
  }

  function update(dt, reducedMotion = false) {
    if (reducedMotion || !dt) return;
    const clamped = Math.min(dt, 0.05);
    ambientPhase += clamped;

    // Gentle jar spring wobble around base
    const wK = 42.0;
    const wD = 6.2;
    wobbleVelZ += (-wK * wobbleAngZ - wD * wobbleVelZ) * clamped;
    wobbleAngZ += wobbleVelZ * clamped;
    wobblePivot.rotation.z = wobbleAngZ;

    // Damped pendulum sway on kraft hang tag + faint breeze breathing
    const breeze = Math.sin(ambientPhase * 0.95) * 0.018 + Math.sin(ambientPhase * 2.1) * 0.008;
    const tK = 22.0;
    const tD = 3.2;
    tagVelZ += (-tK * (tagAngZ - breeze) - tD * tagVelZ - wobbleVelZ * 0.45) * clamped;
    tagAngZ += tagVelZ * clamped;
    tagVelX += (-tK * tagAngX - tD * tagVelX) * clamped;
    tagAngX += tagVelX * clamped;

    tagPivot.rotation.set(-0.22 + tagAngX, 0.36, 0.16 + tagAngZ);
  }

  function setQuality(level) {
    const low = level === 'low';
    tagAnisotropy = low ? 1 : maxTagAnisotropy;
    if (tagTexture && tagTexture.anisotropy !== tagAnisotropy) {
      tagTexture.anisotropy = tagAnisotropy;
      tagTexture.needsUpdate = true;
    }
    bodyLod.autoUpdate = false;
    threadLod.autoUpdate = false;
    bodyHigh.visible = !low;
    bodyLow.visible = low;
    threadHigh.visible = !low;
    threadLow.visible = low;
    if (low) {
      glassMaterial.transmission = 0;
      glassMaterial.transparent = true;
      glassMaterial.opacity = 0.24;
      glassMaterial.depthWrite = false;
      glassMaterial.premultipliedAlpha = true;
      glassMaterial.envMapIntensity = 1.65;
      glassMaterial.clearcoat = 1.0;
      glassMaterial.clearcoatRoughness = 0.04;
      glassMaterial.roughness = 0.04;
    } else {
      glassMaterial.transmission = 1.0;
      glassMaterial.transparent = false;
      glassMaterial.opacity = 1.0;
      glassMaterial.depthWrite = true;
      glassMaterial.premultipliedAlpha = false;
      glassMaterial.envMapIntensity = 1.05;
      glassMaterial.clearcoat = 0.35;
      glassMaterial.clearcoatRoughness = 0.045;
      glassMaterial.roughness = 0.14;
    }
    glassMaterial.needsUpdate = true;
  }

  return {
    group,
    wobblePivot,
    lidGroup,
    tagPivot,
    glassMaterial,
    lidMaterials: { lidTopMat, lidSkirtMat, lidKnurlMat },
    decals,
    tagReadyPromise,
    mouth: {
      position: new THREE.Vector3(0, JAR_DIMENSIONS.mouthY, 0),
      radius: JAR_DIMENSIONS.mouthRadius,
      y: JAR_DIMENSIONS.mouthY,
    },
    interior: {
      floorY: JAR_DIMENSIONS.floorY,
      innerRadius: JAR_DIMENSIONS.innerRadius,
      shoulderStartY: JAR_DIMENSIONS.shoulderStartY,
      neckStartY: JAR_DIMENSIONS.neckStartY,
      neckInnerRadius: JAR_DIMENSIONS.neckInnerRadius,
    },
    openLid,
    closeLid,
    bump,
    isWobbling: () => Math.abs(wobbleAngZ) > 0.0005 || Math.abs(wobbleVelZ) > 0.002,
    setYear: updateTagYear,
    getYear: () => currentTagYear,
    setQuality,
    update,
    get isLidOpen() { return isLidOpen; },
    dispose() {
      killLidTl();
      group.traverse((o) => {
        if (o instanceof THREE.Mesh) {
          o.geometry?.dispose?.();
          const mats = Array.isArray(o.material) ? o.material : [o.material];
          for (const m of mats) m?.dispose?.();
        }
      });
      [
        glassRoughnessMap, glassNormalMap, anisoMap,
        silverRadialRough, silverSkirtRough, knurlBump, silverKnurlColor,
        twineDiff, twineNor, twineRough, tagTexture,
      ].forEach((t) => t?.dispose?.());
      decals.dispose();
      group.removeFromParent();
    },
  };
}
