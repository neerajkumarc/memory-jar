import * as THREE from 'three';
import gsap from 'gsap';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ---- Spatial constants matching src/environment.js (1 unit = 10 cm, desk top y = 0) ----
const BAY_W = 4.6;
const BAY_H = 2.35;
const BAY_TOP_Y = -0.25;
const BAY_BOT_Y = BAY_TOP_Y - BAY_H; // -2.60
const BAY_FRONT_Z = 1.84;
const BAY_BACK_Z = -0.68; // clears carouselRadius=1.18 safely inside desk depth (z=-2.28..1.92)
const WALL_T = 0.10;

const INNER_W = BAY_W - WALL_T * 2; // 4.40
const INNER_FLOOR_Y = BAY_BOT_Y + WALL_T + 0.02; // -2.48
const INNER_CEIL_Y = BAY_TOP_Y - WALL_T; // -0.35
const INNER_BACK_Z = BAY_BACK_Z + WALL_T; // -0.58

const DOOR_OPEN_ANGLE = THREE.MathUtils.degToRad(108);
const DOOR_W = (INNER_W - 0.04 - 0.03) / 2; // 2.165 each with center seam gap
const DOOR_H = INNER_CEIL_Y - INNER_FLOOR_Y - 0.02; // 2.11
const DOOR_T = 0.08;
const DOOR_CENTER_Y = (INNER_CEIL_Y + INNER_FLOOR_Y) / 2; // -1.415
const DOOR_HINGE_X = INNER_W / 2 - 0.02; // 2.18

// Carousel / lazy-Susan dimensions
const CAROUSEL_RADIUS = 1.18;
const DECK1_THICK = 0.09;
const DECK1_TOP_Y = INNER_FLOOR_Y + 0.16; // -2.32 (sits above brass bearing race)
const OUTER_RING_R = 0.84;
const OUTER_MAX_JARS = 6;

const DECK2_RADIUS = 0.90;
const DECK2_THICK = 0.06;
const DECK2_TOP_Y = -1.36; // clears lower jar lids (-1.54) by 0.12
const UPPER_RING_R = 0.60; // spacious staggered upper shelf inside brass rail (0.87)
const MAX_TOTAL_JARS = 14;

const CAROUSEL_Z_CLOSED = 0.60; // back= -0.58, front= 1.78 (< 1.84)
const CAROUSEL_Z_OPEN = 0.80; // glides forward gently right to the threshold, stays fully grounded!

// Base jar scale relative to hero Mason jar (height ~2.05, outerRadius ~0.67)
const JAR_SCALE_SINGLE = 0.40;
const JAR_SCALE_LOWER = 0.38;
const JAR_SCALE_UPPER_SM = 0.35; // <= 6 upper jars
const JAR_SCALE_UPPER_LG = 0.31; // 7..8 upper jars

const PAPER_MAX_PACKETS = 28;
const PAPER_COLORS = [
  0xf6eedb,
  0xefe3c8,
  0xf2dbd4,
  0xdbe5ec,
  0xe4ebd8,
  0xf5e8c8,
];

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

/** Merge positioned static BufferGeometries sharing one material into a single draw call. */
function mergeStaticGeos(geos) {
  const normalized = geos.map((g) => {
    const out = g.index ? g.toNonIndexed() : g.clone();
    for (const key of Object.keys(out.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'uv') {
        out.deleteAttribute(key);
      }
    }
    g.dispose();
    return out;
  });
  const merged = mergeGeometries(normalized, false);
  for (const g of normalized) g.dispose();
  return merged;
}

/** Shortest signed angle difference from `from` to `to` in (-PI, PI]. */
function shortestAngleDelta(from, to) {
  let d = (to - from) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d <= -Math.PI) d += Math.PI * 2;
  return d;
}

/** Check user reduced-motion preference safely (SSR/node-safe). */
function prefersReducedMotion() {
  return Boolean(
    typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches,
  );
}

/** Clone and repeat-configure a caller texture without mutating the source instance. */
function cloneTiledTex(src, rx, ry, maxAniso, isSRGB, rotation = 0) {
  if (!src) return null;
  const tex = src.clone();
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

/** Procedural warm light-oak canvas maps used when `oakTextures` is omitted. */
function createProceduralOakTextures(maxAniso) {
  const w = 512;
  const h = 512;
  const diffCanvas = document.createElement('canvas');
  diffCanvas.width = w;
  diffCanvas.height = h;
  const dCtx = diffCanvas.getContext('2d');

  const roughCanvas = document.createElement('canvas');
  roughCanvas.width = w;
  roughCanvas.height = h;
  const rCtx = roughCanvas.getContext('2d');

  const rng = mulberry32(4117);
  dCtx.fillStyle = '#dec4a2';
  dCtx.fillRect(0, 0, w, h);
  rCtx.fillStyle = 'rgb(168,168,168)';
  rCtx.fillRect(0, 0, w, h);

  // Subtle horizontal oak grain fibers + soft cathedral bands
  for (let y = 0; y < h; y += 2) {
    const wave = Math.sin(y * 0.045) * 8 + Math.sin(y * 0.13) * 3;
    const tone = (rng() - 0.5) * 18 + wave * 0.6;
    const r = Math.max(0, Math.min(255, Math.round(220 + tone)));
    const g = Math.max(0, Math.min(255, Math.round(191 + tone * 0.92)));
    const b = Math.max(0, Math.min(255, Math.round(156 + tone * 0.8)));
    dCtx.fillStyle = `rgb(${r},${g},${b})`;
    dCtx.fillRect(0, y, w, 2);

    const rv = Math.max(120, Math.min(215, Math.round(168 - tone * 0.9)));
    rCtx.fillStyle = `rgb(${rv},${rv},${rv})`;
    rCtx.fillRect(0, y, w, 2);
  }

  for (let i = 0; i < 240; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const len = 45 + rng() * 160;
    dCtx.strokeStyle = rng() > 0.35
      ? `rgba(148, 112, 76, ${0.06 + rng() * 0.10})`
      : `rgba(248, 232, 208, ${0.06 + rng() * 0.08})`;
    dCtx.lineWidth = 0.8 + rng() * 1.4;
    dCtx.beginPath();
    dCtx.moveTo(x, y);
    dCtx.bezierCurveTo(
      x + len * 0.33,
      y + (rng() - 0.5) * 6,
      x + len * 0.66,
      y + (rng() - 0.5) * 6,
      x + len,
      y + (rng() - 0.5) * 4,
    );
    dCtx.stroke();
  }

  const diff = new THREE.CanvasTexture(diffCanvas);
  diff.wrapS = THREE.RepeatWrapping;
  diff.wrapT = THREE.RepeatWrapping;
  diff.anisotropy = maxAniso;
  diff.colorSpace = THREE.SRGBColorSpace;

  const rough = new THREE.CanvasTexture(roughCanvas);
  rough.wrapS = THREE.RepeatWrapping;
  rough.wrapT = THREE.RepeatWrapping;
  rough.anisotropy = maxAniso;
  rough.colorSpace = THREE.NoColorSpace;

  return { diff, rough };
}

/** Cozy cream-oak beadboard vertical plank texture for the interior back wall. */
function createBeadboardTexture(maxAniso) {
  const w = 512;
  const h = 512;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const rng = mulberry32(9902);

  const planks = 12;
  const pw = w / planks;

  for (let p = 0; p < planks; p++) {
    const x0 = p * pw;
    const tint = (rng() - 0.5) * 8;
    const grad = ctx.createLinearGradient(x0, 0, x0 + pw, 0);
    grad.addColorStop(0.0, `rgb(${Math.round(218 + tint)},${Math.round(205 + tint)},${Math.round(186 + tint)})`);
    grad.addColorStop(0.10, `rgb(${Math.round(240 + tint)},${Math.round(231 + tint)},${Math.round(215 + tint)})`);
    grad.addColorStop(0.86, `rgb(${Math.round(236 + tint)},${Math.round(226 + tint)},${Math.round(209 + tint)})`);
    grad.addColorStop(1.0, `rgb(${Math.round(202 + tint)},${Math.round(187 + tint)},${Math.round(166 + tint)})`);
    ctx.fillStyle = grad;
    ctx.fillRect(x0, 0, pw + 1, h);

    // Subtle vertical wood grain
    for (let i = 0; i < 16; i++) {
      const gx = x0 + 3 + rng() * (pw - 6);
      ctx.strokeStyle = `rgba(164, 138, 106, ${0.04 + rng() * 0.06})`;
      ctx.lineWidth = 0.8 + rng() * 1.1;
      ctx.beginPath();
      ctx.moveTo(gx, 0);
      ctx.lineTo(gx + (rng() - 0.5) * 3, h);
      ctx.stroke();
    }

    // Crisp tongue-and-groove shadow seam
    ctx.fillStyle = 'rgba(118, 92, 66, 0.34)';
    ctx.fillRect(x0, 0, 2.2, h);
    ctx.fillStyle = 'rgba(255, 248, 236, 0.25)';
    ctx.fillRect(x0 + 2.5, 0, 1.4, h);
  }

  // Gentle vertical vignette so top LED shelf feels warm & lower corners grounded
  const vig = ctx.createLinearGradient(0, 0, 0, h);
  vig.addColorStop(0.0, 'rgba(255, 242, 214, 0.14)');
  vig.addColorStop(0.55, 'rgba(255, 248, 234, 0.0)');
  vig.addColorStop(1.0, 'rgba(92, 68, 44, 0.18)');
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Subtle speckled natural cork texture for lazy-Susan coaster rings. */
function createCorkTexture(maxAniso) {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const rng = mulberry32(5521);

  ctx.fillStyle = '#ba9a73';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 650; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rw = 2 + rng() * 7;
    const rh = 1.5 + rng() * 4.5;
    ctx.fillStyle = rng() > 0.45
      ? `rgba(148, 114, 78, ${0.20 + rng() * 0.28})`
      : `rgba(218, 192, 154, ${0.18 + rng() * 0.24})`;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rng() * Math.PI);
    ctx.fillRect(-rw / 2, -rh / 2, rw, rh);
    ctx.restore();
  }

  // Subtle concentric stamped ring hint
  ctx.strokeStyle = 'rgba(104, 78, 52, 0.28)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(size / 2, size / 2, size * 0.34, 0, Math.PI * 2);
  ctx.stroke();

  const tex = new THREE.CanvasTexture(c);
  tex.anisotropy = maxAniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft contact shadow canvas placed beneath each miniature jar. */
function createMiniContactShadowTex() {
  const size = 128;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size * 0.46);
  g.addColorStop(0.0, 'rgba(32, 20, 10, 0.24)');
  g.addColorStop(0.54, 'rgba(28, 16, 8, 0.38)');
  g.addColorStop(0.76, 'rgba(42, 26, 14, 0.14)');
  g.addColorStop(1.0, 'rgba(42, 26, 14, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Warm plaster/linen texture for the lower cupboard skirt (below the oak plinth). */
function createPlinthWallTexture(maxAniso) {
  const w = 1024;
  const h = 320;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');
  const rng = mulberry32(7139);

  // Warm plaster base close to previous flat tone (#dccdb8)
  ctx.fillStyle = '#dccdb8';
  ctx.fillRect(0, 0, w, h);

  // Fine low-contrast grain & speckle
  for (let i = 0; i < 7200; i++) {
    const x = rng() * w;
    const y = rng() * h;
    const s = 0.7 + rng() * 1.7;
    const light = rng() > 0.5;
    ctx.fillStyle = light
      ? `rgba(247, 239, 224, ${0.04 + rng() * 0.08})`
      : `rgba(166, 146, 118, ${0.035 + rng() * 0.07})`;
    ctx.fillRect(x, y, s, s);
  }

  // Very subtle vertical streaks / soft washed bands
  for (let i = 0; i < 90; i++) {
    const x = rng() * w;
    const y0 = rng() * h * 0.45;
    const len = h * (0.35 + rng() * 0.65);
    const light = rng() > 0.5;
    const a = 0.02 + rng() * 0.035;
    const grad = ctx.createLinearGradient(0, y0, 0, y0 + len);
    grad.addColorStop(0.0, light ? 'rgba(250, 243, 230, 0)' : 'rgba(150, 130, 104, 0)');
    grad.addColorStop(0.5, light ? `rgba(250, 243, 230, ${a})` : `rgba(150, 130, 104, ${a})`);
    grad.addColorStop(1.0, light ? 'rgba(250, 243, 230, 0)' : 'rgba(150, 130, 104, 0)');
    ctx.strokeStyle = grad;
    ctx.lineWidth = 2 + rng() * 9;
    ctx.beginPath();
    ctx.moveTo(x, y0);
    ctx.lineTo(x + (rng() - 0.5) * 8, y0 + len);
    ctx.stroke();
  }

  // Gentle baked vertical gradient: shadow under plinth + slightly grounded bottom edge
  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0.0, 'rgba(84, 62, 40, 0.20)');
  shade.addColorStop(0.14, 'rgba(96, 72, 46, 0.08)');
  shade.addColorStop(0.38, 'rgba(255, 247, 232, 0.04)');
  shade.addColorStop(0.62, 'rgba(255, 248, 234, 0.0)');
  shade.addColorStop(0.86, 'rgba(106, 82, 56, 0.07)');
  shade.addColorStop(1.0, 'rgba(84, 62, 40, 0.14)');
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, w, h);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.anisotropy = maxAniso;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft grounded contact shadow fading down the skirt from beneath the oak plinth. */
function createPlinthContactShadowTex() {
  const w = 256;
  const h = 128;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d');

  const vert = ctx.createLinearGradient(0, 0, 0, h);
  vert.addColorStop(0.0, 'rgba(46, 32, 20, 0.38)');
  vert.addColorStop(0.10, 'rgba(46, 32, 20, 0.31)');
  vert.addColorStop(0.42, 'rgba(50, 36, 22, 0.15)');
  vert.addColorStop(0.82, 'rgba(54, 40, 26, 0.035)');
  vert.addColorStop(1.0, 'rgba(54, 40, 26, 0.0)');
  ctx.fillStyle = vert;
  ctx.fillRect(0, 0, w, h);

  // Fade left/right edges so the quad never reads as a rectangle
  const horiz = ctx.createLinearGradient(0, 0, w, 0);
  horiz.addColorStop(0.0, 'rgba(0, 0, 0, 0)');
  horiz.addColorStop(0.10, 'rgba(0, 0, 0, 0.35)');
  horiz.addColorStop(0.24, 'rgba(0, 0, 0, 1)');
  horiz.addColorStop(0.76, 'rgba(0, 0, 0, 1)');
  horiz.addColorStop(0.90, 'rgba(0, 0, 0, 0.35)');
  horiz.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
  ctx.globalCompositeOperation = 'destination-in';
  ctx.fillStyle = horiz;
  ctx.fillRect(0, 0, w, h);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** Soft elliptical floor shadow that grounds the carousel tray on the oak cabinet floor. */
function createFloorContactShadowTex() {
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.08, size / 2, size / 2, size * 0.5);
  g.addColorStop(0.0, 'rgba(40, 24, 10, 0.95)');
  g.addColorStop(0.46, 'rgba(44, 28, 14, 0.80)');
  g.addColorStop(0.76, 'rgba(48, 32, 18, 0.34)');
  g.addColorStop(1.0, 'rgba(48, 32, 18, 0.0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/**
 * Draw crisp handwritten kraft hang tag for an archived year jar.
 * Renders cleanly immediately and can be redrawn once Caveat finishes loading.
 */
function paintYearTagCanvas(canvas, { year, count, isActive, isFuture }) {
  const w = canvas.width;
  const h = canvas.height;
  const ctx = canvas.getContext('2d');
  const rng = mulberry32(Number(year) || 2026);

  // Cream kraft paper stock matching hero jar tag
  const bg = ctx.createLinearGradient(0, 0, w, h);
  bg.addColorStop(0.0, '#f1e4cf');
  bg.addColorStop(0.55, '#e8d7be');
  bg.addColorStop(1.0, '#ddcaa9');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, w, h);

  // Subtle organic pulp flecks
  for (let i = 0; i < 220; i++) {
    const fx = rng() * w;
    const fy = rng() * h;
    const len = 3 + rng() * 11;
    const ang = rng() * Math.PI * 2;
    ctx.strokeStyle = rng() > 0.48
      ? 'rgba(130, 102, 72, 0.15)'
      : 'rgba(255, 248, 234, 0.22)';
    ctx.lineWidth = 1.1 + rng() * 1.1;
    ctx.beginPath();
    ctx.moveTo(fx, fy);
    ctx.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
    ctx.stroke();
  }

  // Soft perimeter ink shading
  ctx.strokeStyle = isActive
    ? 'rgba(196, 146, 58, 0.58)'
    : 'rgba(116, 88, 60, 0.24)';
  ctx.lineWidth = isActive ? 18 : 14;
  ctx.strokeRect(7, 7, w - 14, h - 14);

  // Punched eyelet ring at top center (visual reinforce behind geometry eyelet)
  ctx.fillStyle = '#c9a25e';
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.115, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#5c4632';
  ctx.beginPath();
  ctx.arc(w / 2, h * 0.115, 13, 0, Math.PI * 2);
  ctx.fill();

  // Year (handwritten Caveat, using real bundled weight 500 — no synthetic faux-bold)
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#2a211a';
  ctx.font = '500 188px "Caveat", cursive';
  ctx.fillText(String(year), w / 2, h * 0.40, w * 0.86);

  // Subtitle: "Memories"
  ctx.fillStyle = '#4a3d31';
  ctx.font = '500 84px "Caveat", cursive';
  ctx.fillText('Memories', w / 2, h * 0.59, w * 0.80);

  // Curved hand-drawn underline
  ctx.strokeStyle = isActive ? '#b98934' : '#3d3228';
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(w * 0.22, h * 0.675);
  ctx.quadraticCurveTo(w * 0.50, h * 0.648, w * 0.78, h * 0.668);
  ctx.stroke();

  // Subtle note-count / "Next year" pill badge
  const pillY = h * 0.815;
  const pillW = w * 0.60;
  const pillH = 66;
  const pillX = (w - pillW) / 2;
  ctx.fillStyle = isFuture
    ? 'rgba(138, 154, 134, 0.22)'
    : (isActive ? 'rgba(201, 162, 94, 0.24)' : 'rgba(92, 70, 50, 0.10)');
  ctx.beginPath();
  ctx.roundRect(pillX, pillY - pillH / 2, pillW, pillH, 33);
  ctx.fill();

  if (isFuture) {
    ctx.strokeStyle = 'rgba(112, 134, 106, 0.45)';
    ctx.lineWidth = 3;
    ctx.stroke();
  } else if (isActive) {
    ctx.strokeStyle = 'rgba(185, 137, 52, 0.55)';
    ctx.lineWidth = 3.5;
    ctx.stroke();
  }

  const labelText = isFuture
    ? 'Next year'
    : (count > 0 ? `${count} ${count === 1 ? 'note' : 'notes'}` : 'Empty jar');

  ctx.fillStyle = isFuture ? '#4d6149' : (isActive ? '#6d4c14' : '#574636');
  ctx.font = '500 42px "Caveat", cursive';
  ctx.fillText(labelText, w / 2, pillY + 2, pillW * 0.88);
  ctx.restore();
}

/** Lightweight outer silhouette matching hero Mason jar (`JAR_DIMENSIONS` in src/jar.js). */
function buildMiniJarGlassGeometry() {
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
  pts.push(new THREE.Vector2(0.001, 0.005));
  pts.push(new THREE.Vector2(0.54, 0.0));
  addCubic([0.54, 0.0], [0.625, 0.0], [0.67, 0.055], [0.67, 0.16], 7);
  pts.push(new THREE.Vector2(0.672, 0.65));
  pts.push(new THREE.Vector2(0.67, 1.24));
  addCubic([0.67, 1.24], [0.67, 1.44], [0.615, 1.50], [0.562, 1.58], 10);
  pts.push(new THREE.Vector2(0.56, 1.92));
  addCubic([0.56, 1.92], [0.578, 1.95], [0.565, 1.986], [0.525, 1.988], 5);
  pts.push(new THREE.Vector2(0.505, 1.98));
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.computeVertexNormals();
  return geo;
}

/** Heavy glass base disc sitting inside jar bottom to evoke thick soda-lime heel. */
function buildMiniGlassBaseDiscGeo() {
  const geo = new THREE.CylinderGeometry(0.61, 0.56, 0.11, 28);
  geo.translate(0, 0.065, 0);
  return geo;
}

/** Brushed silver screw lid matching hero proportions. */
function buildMiniLidGeometry() {
  const pts = [
    new THREE.Vector2(0.565, 1.74),
    new THREE.Vector2(0.610, 1.745),
    new THREE.Vector2(0.610, 1.762),
    new THREE.Vector2(0.602, 1.775),
    new THREE.Vector2(0.602, 2.008),
    new THREE.Vector2(0.592, 2.032),
    new THREE.Vector2(0.566, 2.046),
    new THREE.Vector2(0.506, 2.042),
    new THREE.Vector2(0.001, 2.042),
  ];
  const geo = new THREE.LatheGeometry(pts, 32);
  geo.computeVertexNormals();
  return geo;
}

/** Pointed/chamfered cream kraft hang tag card geometry for mini jars. */
function buildMiniTagCardGeometry() {
  const tw = 0.72;
  const th = 0.88;
  const cx = 0.16;
  const cy = 0.16;
  const s = new THREE.Shape();
  s.moveTo(-tw / 2, -th / 2);
  s.lineTo(tw / 2, -th / 2);
  s.lineTo(tw / 2, th / 2 - cy);
  s.lineTo(tw / 2 - cx, th / 2);
  s.lineTo(-tw / 2 + cx, th / 2);
  s.lineTo(-tw / 2, th / 2 - cy);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.006,
    bevelSegments: 2,
    curveSegments: 6,
  });
  // Normalize UVs cleanly onto front face [0..1]
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const u = (pos.getX(i) + tw / 2) / tw;
    const v = (pos.getY(i) + th / 2) / th;
    uv.setXY(i, u, v);
  }
  uv.needsUpdate = true;
  geo.translate(0, 0, -0.011);
  return geo;
}

/** Lightweight Fresnel glass edge gleam shader (zero transmission pass cost!). */
function createGlassRimMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(0xfff4df) },
      uIntensity: { value: 0.42 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec4 mvPos = modelViewMatrix * vec4(position, 1.0);
        vViewPos = -mvPos.xyz;
        vNormalView = normalize(normalMatrix * normal);
        gl_Position = projectionMatrix * mvPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uIntensity;
      varying vec3 vNormalView;
      varying vec3 vViewPos;
      void main() {
        vec3 n = normalize(vNormalView);
        vec3 v = normalize(vViewPos);
        float ndotv = abs(dot(n, v));
        float fresnel = pow(1.0 - ndotv, 2.6);
        float alpha = fresnel * uIntensity;
        gl_FragColor = vec4(uColor, alpha);
      }
    `,
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.FrontSide,
  });
}

/** Build one cozy shaker-style hinged cabinet door pivoted at its outer hinge edge. */
function buildShakerDoor({ isLeft, frameMat, panelMat, trimMat, brassMat, knobMat }) {
  const pivot = new THREE.Group();
  pivot.name = isLeft ? 'cupboardDoorLeftPivot' : 'cupboardDoorRightPivot';
  const dir = isLeft ? 1 : -1;
  const cx = dir * (DOOR_W / 2);

  const stileW = 0.24;
  const railH = 0.24;
  const frameD = DOOR_T;

  // Outer frame stiles & rails merged into one mesh
  const leftStile = new THREE.BoxGeometry(stileW, DOOR_H, frameD);
  leftStile.translate(cx - DOOR_W / 2 + stileW / 2, 0, frameD / 2);
  const rightStile = new THREE.BoxGeometry(stileW, DOOR_H, frameD);
  rightStile.translate(cx + DOOR_W / 2 - stileW / 2, 0, frameD / 2);
  const innerSpanW = DOOR_W - stileW * 2;
  const topRail = new THREE.BoxGeometry(innerSpanW, railH, frameD);
  topRail.translate(cx, DOOR_H / 2 - railH / 2, frameD / 2);
  const botRail = new THREE.BoxGeometry(innerSpanW, railH, frameD);
  botRail.translate(cx, -DOOR_H / 2 + railH / 2, frameD / 2);

  const frameMesh = new THREE.Mesh(
    mergeStaticGeos([leftStile, rightStile, topRail, botRail]),
    frameMat,
  );
  frameMesh.castShadow = true;
  frameMesh.receiveShadow = true;
  pivot.add(frameMesh);

  // Recessed center shaker panel (catches soft bevel shadows)
  const panelW = innerSpanW + 0.02;
  const panelH = DOOR_H - railH * 2 + 0.02;
  const panelGeo = new THREE.BoxGeometry(panelW, panelH, 0.032);
  panelGeo.translate(cx, 0, 0.026);
  const panelMesh = new THREE.Mesh(panelGeo, panelMat);
  panelMesh.receiveShadow = true;
  pivot.add(panelMesh);

  // Subtle chamfered inner molding bead around recessed panel
  const beadT = 0.028;
  const beadD = 0.022;
  const beadZ = 0.052;
  const bTop = new THREE.BoxGeometry(innerSpanW, beadT, beadD);
  bTop.translate(cx, DOOR_H / 2 - railH - beadT / 2 + 0.004, beadZ);
  const bBot = new THREE.BoxGeometry(innerSpanW, beadT, beadD);
  bBot.translate(cx, -DOOR_H / 2 + railH + beadT / 2 - 0.004, beadZ);
  const bL = new THREE.BoxGeometry(beadT, DOOR_H - railH * 2, beadD);
  bL.translate(cx - innerSpanW / 2 + beadT / 2 - 0.004, 0, beadZ);
  const bR = new THREE.BoxGeometry(beadT, DOOR_H - railH * 2, beadD);
  bR.translate(cx + innerSpanW / 2 - beadT / 2 + 0.004, 0, beadZ);
  const beadMesh = new THREE.Mesh(mergeStaticGeos([bTop, bBot, bL, bR]), trimMat);
  beadMesh.receiveShadow = true;
  pivot.add(beadMesh);

  // Brass hinges (top & bottom knuckles seated right on hinge axis x = 0)
  const hingeParts = [];
  for (const hy of [DOOR_H * 0.33, -DOOR_H * 0.33]) {
    const knuckle = new THREE.CylinderGeometry(0.022, 0.022, 0.14, 12);
    knuckle.translate(0, hy, frameD + 0.004);
    hingeParts.push(knuckle);

    const leaf = new THREE.BoxGeometry(0.065, 0.11, 0.012);
    leaf.translate(dir * 0.032, hy, frameD + 0.004);
    hingeParts.push(leaf);
  }
  const hinges = new THREE.Mesh(mergeStaticGeos(hingeParts), brassMat);
  pivot.add(hinges);

  // Symmetrical cabinet knob near center seam (antique-brass rosette + warm matte-black knob)
  const knobX = dir * (DOOR_W - 0.155);
  const knobY = 0.08;
  const rosette = new THREE.Mesh(
    new THREE.CylinderGeometry(0.056, 0.062, 0.016, 20),
    brassMat,
  );
  rosette.rotation.x = Math.PI / 2;
  rosette.position.set(knobX, knobY, frameD + 0.008);
  pivot.add(rosette);

  const stem = new THREE.Mesh(
    new THREE.CylinderGeometry(0.022, 0.028, 0.055, 16),
    knobMat,
  );
  stem.rotation.x = Math.PI / 2;
  stem.position.set(knobX, knobY, frameD + 0.036);
  pivot.add(stem);

  const knobHead = new THREE.Mesh(
    new THREE.SphereGeometry(0.062, 20, 14),
    knobMat,
  );
  knobHead.scale.set(1.0, 1.0, 0.72);
  knobHead.position.set(knobX, knobY, frameD + 0.072);
  knobHead.castShadow = true;
  pivot.add(knobHead);

  // Subtle brass magnetic catch plate on inside top edge
  const catchPlate = new THREE.Mesh(
    new THREE.BoxGeometry(0.11, 0.03, 0.012),
    brassMat,
  );
  catchPlate.position.set(knobX - dir * 0.06, DOOR_H / 2 - 0.06, -0.006);
  pivot.add(catchPlate);

  // Forgiving raycast hit proxy spanning door & knob
  const hitProxy = new THREE.Mesh(
    new THREE.BoxGeometry(DOOR_W, DOOR_H, frameD + 0.14),
    new THREE.MeshBasicMaterial({ visible: false }),
  );
  hitProxy.position.set(cx, 0, (frameD + 0.06) / 2);
  hitProxy.userData.cupboardDoor = isLeft ? 'left' : 'right';
  pivot.add(hitProxy);

  return { pivot, hitProxy };
}

/**
 * Create the interactive under-desk rolling cupboard with lazy-Susan carousel of archived year jars.
 *
 * @param {THREE.Scene} scene
 * @param {THREE.WebGLRenderer} renderer
 * @param {{ maxAniso?: number, oakTextures?: { diff?: THREE.Texture, nor?: THREE.Texture, rough?: THREE.Texture, ao?: THREE.Texture } }} [opts]
 */
export function createCupboard(scene, renderer, opts = {}) {
  const maxAniso = opts.maxAniso ?? renderer?.capabilities?.getMaxAnisotropy?.() ?? 4;
  const suppliedOak = opts.oakTextures ?? null;
  let disposed = false;

  const group = new THREE.Group();
  group.name = 'memoryCupboard';

  // Track only textures we create internally so caller-supplied textures are never disposed.
  const ownedTextures = [];
  const trackTex = (t) => {
    if (t) ownedTextures.push(t);
    return t;
  };

  let oakDiff;
  let oakNor = null;
  let oakRough;
  if (suppliedOak?.diff) {
    oakDiff = trackTex(cloneTiledTex(suppliedOak.diff, 1.4, 1.4, maxAniso, true, Math.PI / 2));
    oakNor = trackTex(cloneTiledTex(suppliedOak.nor, 1.4, 1.4, maxAniso, false, Math.PI / 2));
    oakRough = trackTex(cloneTiledTex(suppliedOak.rough, 1.4, 1.4, maxAniso, false, Math.PI / 2));
  } else {
    const proc = createProceduralOakTextures(maxAniso);
    oakDiff = trackTex(proc.diff);
    oakRough = trackTex(proc.rough);
  }

  const beadboardTex = trackTex(createBeadboardTexture(maxAniso));
  const corkTex = trackTex(createCorkTexture(maxAniso));
  const miniShadowTex = trackTex(createMiniContactShadowTex());
  const plinthWallTex = trackTex(createPlinthWallTexture(maxAniso));
  const plinthShadowTex = trackTex(createPlinthContactShadowTex());
  const floorShadowTex = trackTex(createFloorContactShadowTex());

  // ---- Shared Materials ----
  const oakTrimMat = new THREE.MeshStandardMaterial({
    color: 0xe0c4a0,
    map: oakDiff,
    normalMap: oakNor,
    normalScale: new THREE.Vector2(0.32, 0.32),
    roughnessMap: oakRough,
    roughness: 0.62,
    metalness: 0.0,
    envMapIntensity: 0.55,
  });

  const oakPanelMat = new THREE.MeshStandardMaterial({
    color: 0xe8d0b0,
    map: oakDiff,
    normalMap: oakNor,
    normalScale: new THREE.Vector2(0.24, 0.24),
    roughnessMap: oakRough,
    roughness: 0.66,
    metalness: 0.0,
    envMapIntensity: 0.5,
  });

  const oakCarcassDarkMat = new THREE.MeshStandardMaterial({
    color: 0xc9ab84,
    map: oakDiff,
    roughnessMap: oakRough,
    roughness: 0.72,
    metalness: 0.0,
  });

  const beadboardMat = new THREE.MeshStandardMaterial({
    color: 0xf1eadc,
    map: beadboardTex,
    roughness: 0.88,
    metalness: 0.0,
    emissive: new THREE.Color(0x3a2a16),
    emissiveIntensity: 0.0,
  });

  const interiorSideMat = new THREE.MeshStandardMaterial({
    color: 0xebe2d2,
    roughness: 0.86,
    metalness: 0.0,
    emissive: new THREE.Color(0x332412),
    emissiveIntensity: 0.0,
  });

  const plinthWallMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: plinthWallTex,
    roughness: 0.94,
    metalness: 0.0,
  });

  const floorOakMat = new THREE.MeshStandardMaterial({
    color: 0xdcc39e,
    map: oakDiff,
    normalMap: oakNor,
    normalScale: new THREE.Vector2(0.22, 0.22),
    roughnessMap: oakRough,
    roughness: 0.68,
    metalness: 0.0,
    emissive: new THREE.Color(0x332412),
    emissiveIntensity: 0.0,
  });

  const deckOakMat = new THREE.MeshStandardMaterial({
    color: 0xd9b990,
    map: oakDiff,
    normalMap: oakNor,
    normalScale: new THREE.Vector2(0.28, 0.28),
    roughnessMap: oakRough,
    roughness: 0.52,
    metalness: 0.0,
    envMapIntensity: 0.65,
  });

  const brassMat = new THREE.MeshStandardMaterial({
    color: 0xc9a25e,
    roughness: 0.28,
    metalness: 0.9,
    envMapIntensity: 1.0,
  });

  const bearingSteelMat = new THREE.MeshStandardMaterial({
    color: 0xaab0b6,
    roughness: 0.30,
    metalness: 0.88,
  });

  const knobMat = new THREE.MeshStandardMaterial({
    color: 0x2a2521,
    roughness: 0.42,
    metalness: 0.34,
  });

  const corkMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: corkTex,
    roughness: 0.92,
    metalness: 0.0,
  });

  const ledMat = new THREE.MeshStandardMaterial({
    color: 0xfff0d4,
    emissive: new THREE.Color(0xffd08c),
    emissiveIntensity: 0.0,
    roughness: 0.28,
    metalness: 0.0,
  });

  // Mini-jar shared materials (zero transmission pass cost!)
  const glassBodyMat = new THREE.MeshPhysicalMaterial({
    color: 0xf2faf6,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
    roughness: 0.07,
    metalness: 0.0,
    clearcoat: 1.0,
    clearcoatRoughness: 0.04,
    specularIntensity: 1.0,
    specularColor: new THREE.Color(0xffffff),
    ior: 1.5,
    reflectivity: 0.9,
    envMapIntensity: 1.5,
  });

  const glassBaseMat = new THREE.MeshPhysicalMaterial({
    color: 0xdcf0e5,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    roughness: 0.08,
    metalness: 0.0,
    clearcoat: 0.55,
    envMapIntensity: 0.55,
  });

  const glassRimMat = createGlassRimMaterial();

  const silverLidMat = new THREE.MeshPhysicalMaterial({
    color: 0xcbd0d5,
    metalness: 0.92,
    roughness: 0.28,
    clearcoat: 0.14,
    clearcoatRoughness: 0.26,
    envMapIntensity: 1.0,
  });

  const twineMat = new THREE.MeshStandardMaterial({
    color: 0xb89a70,
    roughness: 0.94,
    metalness: 0.0,
  });

  const paperPacketMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.88,
    metalness: 0.0,
  });

  const activeHaloMat = new THREE.MeshBasicMaterial({
    color: 0xffd078,
    transparent: true,
    opacity: 0.52,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const miniShadowMat = new THREE.MeshBasicMaterial({
    map: miniShadowTex,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
  });

  const plinthShadowMat = new THREE.MeshBasicMaterial({
    map: plinthShadowTex,
    transparent: true,
    depthWrite: false,
  });

  const floorShadowMat = new THREE.MeshBasicMaterial({
    map: floorShadowTex,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
  });

  // ---- Shared Mini-Jar Geometries ----
  const miniGlassGeo = buildMiniJarGlassGeometry();
  const miniBaseDiscGeo = buildMiniGlassBaseDiscGeo();
  const miniLidGeo = buildMiniLidGeometry();
  const miniKnurlGeo = new THREE.CylinderGeometry(0.606, 0.606, 0.18, 28, 1, true);
  miniKnurlGeo.translate(0, 1.89, 0);
  const miniTwineGeo1 = new THREE.TorusGeometry(0.578, 0.024, 6, 28);
  miniTwineGeo1.rotateX(Math.PI / 2);
  miniTwineGeo1.translate(0, 1.61, 0);
  const miniTwineGeo2 = new THREE.TorusGeometry(0.583, 0.022, 6, 28);
  miniTwineGeo2.rotateX(Math.PI / 2);
  miniTwineGeo2.translate(0, 1.655, 0);
  const miniTwineMergedGeo = mergeStaticGeos([miniTwineGeo1, miniTwineGeo2]);

  const miniTagCardGeo = buildMiniTagCardGeometry();
  const miniPacketGeo = new RoundedBoxGeometry(0.24, 0.068, 0.16, 2, 0.018);
  const miniShadowGeo = new THREE.PlaneGeometry(1.75, 1.75);
  miniShadowGeo.rotateX(-Math.PI / 2);
  const miniHitGeo = new THREE.CylinderGeometry(0.32, 0.32, 0.94, 14);
  miniHitGeo.translate(0, 0.46, 0);
  const miniStringGeo = new THREE.CylinderGeometry(0.012, 0.012, 0.24, 6);
  const miniEyeletGeo = new THREE.TorusGeometry(0.036, 0.011, 6, 12);

  // ---- 1) Cabinet Carcass Box & Molded Oak Trim Frame ----
  const bayDepth = BAY_FRONT_Z - BAY_BACK_Z;
  const bayCenterZ = (BAY_FRONT_Z + BAY_BACK_Z) / 2;

  // Floor slab (warm oak flooring under the carousel tray)
  const floorMesh = new THREE.Mesh(
    new THREE.BoxGeometry(BAY_W, WALL_T + 0.02, bayDepth),
    floorOakMat,
  );
  floorMesh.position.set(0, BAY_BOT_Y + (WALL_T + 0.02) / 2, bayCenterZ);
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Soft elliptical contact shadow grounding the carousel tray on the oak floor
  const floorContactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.4, 2.4).rotateX(-Math.PI / 2),
    floorShadowMat,
  );
  floorContactShadow.name = 'cupboardFloorContactShadow';
  floorContactShadow.position.set(0, INNER_FLOOR_Y + 0.004, CAROUSEL_Z_OPEN - 0.08);
  floorContactShadow.renderOrder = 1;
  group.add(floorContactShadow);

  // Ceiling slab
  const ceilMesh = new THREE.Mesh(
    new THREE.BoxGeometry(BAY_W, WALL_T, bayDepth),
    interiorSideMat,
  );
  ceilMesh.position.set(0, BAY_TOP_Y - WALL_T / 2, bayCenterZ);
  ceilMesh.receiveShadow = true;
  group.add(ceilMesh);

  // Left & Right side walls
  const sideGeo = new THREE.BoxGeometry(WALL_T, BAY_H, bayDepth);
  const leftWall = new THREE.Mesh(sideGeo, interiorSideMat);
  leftWall.position.set(-BAY_W / 2 + WALL_T / 2, (BAY_TOP_Y + BAY_BOT_Y) / 2, bayCenterZ);
  leftWall.receiveShadow = true;
  const rightWall = new THREE.Mesh(sideGeo, interiorSideMat);
  rightWall.position.set(BAY_W / 2 - WALL_T / 2, (BAY_TOP_Y + BAY_BOT_Y) / 2, bayCenterZ);
  rightWall.receiveShadow = true;
  group.add(leftWall, rightWall);

  // Beadboard recessed back wall
  const backWall = new THREE.Mesh(
    new THREE.BoxGeometry(INNER_W + 0.02, BAY_H - WALL_T, WALL_T),
    beadboardMat,
  );
  backWall.position.set(0, (BAY_TOP_Y + BAY_BOT_Y) / 2, BAY_BACK_Z + WALL_T / 2);
  backWall.receiveShadow = true;
  group.add(backWall);

  // Subtle decorative molded oak outer trim frame framing the opening (z = 1.82..1.93)
  const trimW = 0.14;
  const trimD = 0.095;
  const trimZ = BAY_FRONT_Z + 0.035;
  const tTop = new RoundedBoxGeometry(BAY_W + trimW * 2 - 0.04, 0.11, trimD, 2, 0.016);
  tTop.translate(0, BAY_TOP_Y - 0.047, trimZ); // y ∈ [-0.352, -0.242]: clears desk bottom (-0.24) & door top (-0.36)
  const tBot = new RoundedBoxGeometry(BAY_W + trimW * 2 - 0.04, 0.125, trimD + 0.02, 2, 0.016);
  tBot.translate(0, BAY_BOT_Y + 0.055, trimZ + 0.008);
  const tLeft = new RoundedBoxGeometry(trimW, BAY_H - 0.14, trimD, 2, 0.016);
  tLeft.translate(-BAY_W / 2 + 0.03, (BAY_TOP_Y + BAY_BOT_Y) / 2, trimZ);
  const tRight = new RoundedBoxGeometry(trimW, BAY_H - 0.14, trimD, 2, 0.016);
  tRight.translate(BAY_W / 2 - 0.03, (BAY_TOP_Y + BAY_BOT_Y) / 2, trimZ);
  const trimFrame = new THREE.Mesh(mergeStaticGeos([tTop, tBot, tLeft, tRight]), oakTrimMat);
  trimFrame.name = 'cupboardTrimFrame';
  trimFrame.castShadow = true;
  trimFrame.receiveShadow = true;
  group.add(trimFrame);

  // Concealed warm LED strip channel tucked beneath top inner lip
  const ledChannel = new THREE.Mesh(
    new THREE.BoxGeometry(INNER_W - 0.36, 0.032, 0.075),
    oakCarcassDarkMat,
  );
  ledChannel.position.set(0, INNER_CEIL_Y - 0.016, BAY_FRONT_Z - 0.22);
  group.add(ledChannel);

  const ledStrip = new THREE.Mesh(
    new THREE.BoxGeometry(INNER_W - 0.44, 0.018, 0.048),
    ledMat,
  );
  ledStrip.position.set(0, INNER_CEIL_Y - 0.034, BAY_FRONT_Z - 0.22);
  group.add(ledStrip);

  // Solid built-in oak base plinth below cupboard + lower wall backdrop (no floating void!)
  const plinthMesh = new THREE.Mesh(
    new THREE.BoxGeometry(BAY_W + 0.36, 0.32, bayDepth + 0.08),
    oakCarcassDarkMat,
  );
  plinthMesh.position.set(0, BAY_BOT_Y - 0.16, bayCenterZ + 0.04);
  plinthMesh.receiveShadow = true;
  group.add(plinthMesh);

  const lowerSkirtMesh = new THREE.Mesh(
    new THREE.BoxGeometry(14.0, 3.8, 0.22),
    plinthWallMat,
  );
  lowerSkirtMesh.position.set(0, BAY_BOT_Y - 1.92, BAY_FRONT_Z - 0.12);
  lowerSkirtMesh.receiveShadow = true;
  group.add(lowerSkirtMesh);

  // Soft contact shadow directly under the plinth, fading down the skirt face
  const plinthContactShadow = new THREE.Mesh(
    new THREE.PlaneGeometry(5.6, 0.9),
    plinthShadowMat,
  );
  plinthContactShadow.name = 'cupboardPlinthContactShadow';
  plinthContactShadow.position.set(
    0,
    BAY_BOT_Y - 0.32 - 0.45,
    BAY_FRONT_Z - 0.12 + 0.11 + 0.012,
  );
  plinthContactShadow.renderOrder = 1;
  group.add(plinthContactShadow);

  // Zero-shadow soft warm cabinet interior PointLight (on only when opened, softened to avoid hotspot!)
  const interiorLight = new THREE.PointLight(0xffdca8, 0, 6.4, 1.45);
  interiorLight.name = 'cupboardInteriorLight';
  interiorLight.position.set(0, INNER_CEIL_Y - 0.42, BAY_FRONT_Z - 0.52);
  interiorLight.castShadow = false;
  group.add(interiorLight);

  // Subtle recessed warm-brass floor glide tracks inside cabinet (replacing stark grey strips)
  const railGeo = new THREE.BoxGeometry(0.04, 0.018, 2.05);
  const leftGlideRail = new THREE.Mesh(railGeo, brassMat);
  leftGlideRail.position.set(-1.10, INNER_FLOOR_Y + 0.009, 0.62);
  const rightGlideRail = new THREE.Mesh(railGeo, brassMat);
  rightGlideRail.position.set(1.10, INNER_FLOOR_Y + 0.009, 0.62);
  group.add(leftGlideRail, rightGlideRail);

  // ---- 2) Hinged Shaker Cabinet Doors ----
  const leftDoor = buildShakerDoor({
    isLeft: true,
    frameMat: oakTrimMat,
    panelMat: oakPanelMat,
    trimMat: oakCarcassDarkMat,
    brassMat,
    knobMat,
  });
  leftDoor.pivot.position.set(-DOOR_HINGE_X, DOOR_CENTER_Y, BAY_FRONT_Z);
  group.add(leftDoor.pivot);

  const rightDoor = buildShakerDoor({
    isLeft: false,
    frameMat: oakTrimMat,
    panelMat: oakPanelMat,
    trimMat: oakCarcassDarkMat,
    brassMat,
    knobMat,
  });
  rightDoor.pivot.position.set(DOOR_HINGE_X, DOOR_CENTER_Y, BAY_FRONT_Z);
  group.add(rightDoor.pivot);

  const doorHitTargets = [leftDoor.hitProxy, rightDoor.hitProxy];

  // ---- 3) Rolling Lazy-Susan Turntable Carousel ----
  const carouselCarriage = new THREE.Group();
  carouselCarriage.name = 'cupboardCarouselCarriage';
  carouselCarriage.position.set(0, 0, CAROUSEL_Z_CLOSED);
  group.add(carouselCarriage);

  // Supporting oak drawer tray platform under the turntable (keeps lazy-Susan grounded on wood!)
  const traySlab = new THREE.Mesh(
    new RoundedBoxGeometry(2.58, 0.036, 2.38, 2, 0.012),
    oakTrimMat,
  );
  traySlab.position.y = INNER_FLOOR_Y + 0.018;
  traySlab.receiveShadow = true;
  traySlab.castShadow = true;
  carouselCarriage.add(traySlab);

  // Stationary base race plate resting squarely on the oak tray platform
  const baseRaceRing = new THREE.Mesh(
    new THREE.CylinderGeometry(0.84, 0.88, 0.04, 48),
    oakCarcassDarkMat,
  );
  baseRaceRing.position.y = INNER_FLOOR_Y + 0.052;
  baseRaceRing.receiveShadow = true;
  carouselCarriage.add(baseRaceRing);

  const bearingGrooveOuter = new THREE.Mesh(
    new THREE.TorusGeometry(0.68, 0.022, 10, 48),
    brassMat,
  );
  bearingGrooveOuter.rotation.x = Math.PI / 2;
  bearingGrooveOuter.position.y = INNER_FLOOR_Y + 0.068;
  carouselCarriage.add(bearingGrooveOuter);

  // Visible brass ball bearings seated along the recessed track
  const bearingGeo = new THREE.SphereGeometry(0.024, 10, 8);
  const bearingCount = 16;
  const bearings = new THREE.InstancedMesh(bearingGeo, brassMat, bearingCount);
  const tmpMat = new THREE.Matrix4();
  for (let i = 0; i < bearingCount; i++) {
    const a = (i / bearingCount) * Math.PI * 2;
    tmpMat.makeTranslation(Math.sin(a) * 0.68, INNER_FLOOR_Y + 0.078, Math.cos(a) * 0.68);
    bearings.setMatrixAt(i, tmpMat);
  }
  bearings.instanceMatrix.needsUpdate = true;
  carouselCarriage.add(bearings);

  // Rotating turntable spin assembly
  const carouselSpin = new THREE.Group();
  carouselSpin.name = 'cupboardCarouselSpin';
  carouselCarriage.add(carouselSpin);

  // Main outer beveled oak turntable platform (radius 1.18)
  const deck1Profile = [
    new THREE.Vector2(0.001, DECK1_TOP_Y - DECK1_THICK),
    new THREE.Vector2(CAROUSEL_RADIUS - 0.04, DECK1_TOP_Y - DECK1_THICK),
    new THREE.Vector2(CAROUSEL_RADIUS, DECK1_TOP_Y - DECK1_THICK * 0.52),
    new THREE.Vector2(CAROUSEL_RADIUS, DECK1_TOP_Y - 0.015),
    new THREE.Vector2(CAROUSEL_RADIUS - 0.02, DECK1_TOP_Y),
    new THREE.Vector2(0.001, DECK1_TOP_Y),
  ];
  const deck1Geo = new THREE.LatheGeometry(deck1Profile, 56);
  deck1Geo.computeVertexNormals();
  const deck1Mesh = new THREE.Mesh(deck1Geo, deckOakMat);
  deck1Mesh.receiveShadow = true;
  deck1Mesh.castShadow = true;
  carouselSpin.add(deck1Mesh);

  // Brushed brass perimeter band + low subtle gallery rim wire (keeps jars safe without hiding tags!)
  const deck1BrassBand = new THREE.Mesh(
    new THREE.TorusGeometry(CAROUSEL_RADIUS - 0.002, 0.014, 10, 64),
    brassMat,
  );
  deck1BrassBand.rotation.x = Math.PI / 2;
  deck1BrassBand.position.y = DECK1_TOP_Y - 0.036;
  carouselSpin.add(deck1BrassBand);

  const rail1H = 0.095;
  const rail1Parts = [];
  const rail1Wire = new THREE.TorusGeometry(CAROUSEL_RADIUS - 0.035, 0.012, 8, 64);
  rail1Wire.rotateX(Math.PI / 2);
  rail1Wire.translate(0, DECK1_TOP_Y + rail1H, 0);
  rail1Parts.push(rail1Wire);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    const post = new THREE.CylinderGeometry(0.014, 0.018, rail1H + 0.01, 10);
    post.translate(
      Math.sin(a) * (CAROUSEL_RADIUS - 0.035),
      DECK1_TOP_Y + rail1H / 2,
      Math.cos(a) * (CAROUSEL_RADIUS - 0.035),
    );
    rail1Parts.push(post);
  }
  const galleryRail1 = new THREE.Mesh(mergeStaticGeos(rail1Parts), brassMat);
  carouselSpin.add(galleryRail1);

  // 6 permanent cork & brass coaster reserve rings on outer deck
  const coasterRingGeo = new THREE.TorusGeometry(0.285, 0.014, 8, 32);
  coasterRingGeo.rotateX(Math.PI / 2);
  const coasterCorkGeo = new THREE.CylinderGeometry(0.278, 0.28, 0.014, 32);
  for (let i = 0; i < OUTER_MAX_JARS; i++) {
    const a = (i / OUTER_MAX_JARS) * Math.PI * 2;
    const cx = Math.sin(a) * OUTER_RING_R;
    const cz = Math.cos(a) * OUTER_RING_R;
    const cork = new THREE.Mesh(coasterCorkGeo, corkMat);
    cork.position.set(cx, DECK1_TOP_Y + 0.007, cz);
    cork.receiveShadow = true;
    carouselSpin.add(cork);

    const rim = new THREE.Mesh(coasterRingGeo, brassMat);
    rim.position.set(cx, DECK1_TOP_Y + 0.009, cz);
    carouselSpin.add(rim);
  }

  // Center brushed-brass spindle base flange + shaft + top finial (height switches for 1 vs 2 tiers)
  const spindleFlange = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.22, 0.055, 28),
    brassMat,
  );
  spindleFlange.position.y = DECK1_TOP_Y + 0.0275;
  carouselSpin.add(spindleFlange);

  const spindleSingle = new THREE.Group();
  const s1Shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.036, 0.052, 0.94, 20), brassMat);
  s1Shaft.position.y = DECK1_TOP_Y + 0.50;
  const s1Collar = new THREE.Mesh(new THREE.TorusGeometry(0.052, 0.015, 8, 20), brassMat);
  s1Collar.rotation.x = Math.PI / 2;
  s1Collar.position.y = DECK1_TOP_Y + 0.96;
  const s1Finial = new THREE.Mesh(new THREE.SphereGeometry(0.072, 20, 16), brassMat);
  s1Finial.scale.set(1, 1.18, 1);
  s1Finial.position.y = DECK1_TOP_Y + 1.05;
  spindleSingle.add(s1Shaft, s1Collar, s1Finial);
  carouselSpin.add(spindleSingle);

  // Upper tier lazy-Susan deck (shown automatically when years.length > 6)
  const upperTierGroup = new THREE.Group();
  upperTierGroup.name = 'cupboardUpperTier';
  upperTierGroup.visible = false;

  const deck2Profile = [
    new THREE.Vector2(0.001, DECK2_TOP_Y - DECK2_THICK),
    new THREE.Vector2(DECK2_RADIUS - 0.03, DECK2_TOP_Y - DECK2_THICK),
    new THREE.Vector2(DECK2_RADIUS, DECK2_TOP_Y - DECK2_THICK * 0.5),
    new THREE.Vector2(DECK2_RADIUS, DECK2_TOP_Y - 0.012),
    new THREE.Vector2(DECK2_RADIUS - 0.018, DECK2_TOP_Y),
    new THREE.Vector2(0.001, DECK2_TOP_Y),
  ];
  const deck2Geo = new THREE.LatheGeometry(deck2Profile, 48);
  deck2Geo.computeVertexNormals();
  const deck2Mesh = new THREE.Mesh(deck2Geo, deckOakMat);
  deck2Mesh.castShadow = true;
  deck2Mesh.receiveShadow = true;
  upperTierGroup.add(deck2Mesh);

  const deck2BrassBand = new THREE.Mesh(
    new THREE.TorusGeometry(DECK2_RADIUS - 0.002, 0.012, 8, 56),
    brassMat,
  );
  deck2BrassBand.rotation.x = Math.PI / 2;
  deck2BrassBand.position.y = DECK2_TOP_Y - 0.028;
  upperTierGroup.add(deck2BrassBand);

  // 3 turned brass risers anchored inside r = 0.28 (clear of all lower jars!)
  const riserH = DECK2_TOP_Y - DECK2_THICK - DECK1_TOP_Y;
  const riserParts = [];
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.PI / 6;
    const rx = Math.sin(a) * 0.26;
    const rz = Math.cos(a) * 0.26;
    const pillar = new THREE.CylinderGeometry(0.024, 0.030, riserH, 12);
    pillar.translate(rx, DECK1_TOP_Y + riserH / 2, rz);
    riserParts.push(pillar);
    const bead = new THREE.SphereGeometry(0.042, 12, 10);
    bead.translate(rx, DECK1_TOP_Y + riserH * 0.5, rz);
    riserParts.push(bead);
  }
  const s2Shaft = new THREE.CylinderGeometry(0.032, 0.042, riserH + 0.56, 16);
  s2Shaft.translate(0, DECK1_TOP_Y + (riserH + 0.56) / 2, 0);
  riserParts.push(s2Shaft);
  const s2Finial = new THREE.SphereGeometry(0.062, 18, 14);
  s2Finial.scale(1, 1.15, 1);
  s2Finial.translate(0, DECK2_TOP_Y + 0.62, 0);
  riserParts.push(s2Finial);
  const upperBrassFrame = new THREE.Mesh(mergeStaticGeos(riserParts), brassMat);
  upperTierGroup.add(upperBrassFrame);

  // Subtle low gallery rim on upper deck
  const rail2H = 0.085;
  const rail2Parts = [];
  const rail2Wire = new THREE.TorusGeometry(DECK2_RADIUS - 0.03, 0.01, 8, 56);
  rail2Wire.rotateX(Math.PI / 2);
  rail2Wire.translate(0, DECK2_TOP_Y + rail2H, 0);
  rail2Parts.push(rail2Wire);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const p = new THREE.CylinderGeometry(0.012, 0.014, rail2H + 0.01, 8);
    p.translate(
      Math.sin(a) * (DECK2_RADIUS - 0.03),
      DECK2_TOP_Y + rail2H / 2,
      Math.cos(a) * (DECK2_RADIUS - 0.03),
    );
    rail2Parts.push(p);
  }
  upperTierGroup.add(new THREE.Mesh(mergeStaticGeos(rail2Parts), brassMat));

  const upperCoastersGroup = new THREE.Group();
  upperTierGroup.add(upperCoastersGroup);

  carouselSpin.add(upperTierGroup);

  // Dynamic container for archived year jars
  const jarsGroup = new THREE.Group();
  jarsGroup.name = 'cupboardYearJars';
  carouselSpin.add(jarsGroup);

  // ---- State ----
  let openState = false;
  let transitioning = false;
  let activeTweens = [];
  let rollVelocity = 0;
  let pulseTime = 0;
  let jarEntries = []; // [{ year, count, isActive, angle, group, hitMesh, tagCanvas, tagTex, haloMesh, dispose }]
  let jarHitMeshes = [];
  let activeSnapTween = null;
  let fontRefreshScheduled = false;

  function killTweens() {
    for (const tw of activeTweens) tw?.kill?.();
    activeTweens = [];
    if (activeSnapTween) {
      activeSnapTween.kill();
      activeSnapTween = null;
    }
  }

  function clearUpperCoasters() {
    while (upperCoastersGroup.children.length > 0) {
      const child = upperCoastersGroup.children.pop();
      upperCoastersGroup.remove(child);
    }
  }

  function clearJars() {
    for (const entry of jarEntries) entry.dispose();
    jarEntries = [];
    jarHitMeshes = [];
    clearUpperCoasters();
  }

  /** Build one miniature archived Mason jar for a year entry. */
  function buildArchivedJar({ year, count, isActive, isFuture, scale, angle, radius, baseY }) {
    const jarRoot = new THREE.Group();
    jarRoot.name = `cupboardJar_${year}`;
    jarRoot.position.set(Math.sin(angle) * radius, baseY, Math.cos(angle) * radius);
    // Face radially outward from carousel center so tags always point cleanly toward the viewer when rolled front!
    jarRoot.rotation.y = angle;

    const jarDisposables = [];

    // Contact shadow disc
    const sh = new THREE.Mesh(miniShadowGeo, miniShadowMat);
    sh.scale.setScalar(scale);
    sh.position.y = 0.015;
    sh.renderOrder = 1;
    jarRoot.add(sh);

    // Optional golden glowing halo ring beneath an active year (never on future reserve jar)
    let haloMesh = null;
    if (isActive && !isFuture) {
      const haloGeo = new THREE.RingGeometry(0.26, 0.355, 36);
      haloGeo.rotateX(-Math.PI / 2);
      haloMesh = new THREE.Mesh(haloGeo, activeHaloMat);
      haloMesh.position.y = 0.018;
      haloMesh.renderOrder = 2;
      jarRoot.add(haloMesh);
      jarDisposables.push(() => haloGeo.dispose());
    }

    // Scaled Mason jar body group
    const model = new THREE.Group();
    model.scale.setScalar(scale);
    model.position.y = 0.012;
    jarRoot.add(model);

    // Inside folded pastel paper packets proportional to note count
    const packetCount = Math.min(PAPER_MAX_PACKETS, Math.max(0, Math.round(count || 0)));
    if (packetCount > 0) {
      const inst = new THREE.InstancedMesh(miniPacketGeo, paperPacketMat, packetCount);
      const rng = mulberry32((Number(year) || 2026) * 131 + 17);
      const dummy = new THREE.Object3D();
      const color = new THREE.Color();
      for (let i = 0; i < packetCount; i++) {
        const layer = Math.floor(i / 4.2);
        const rad = Math.sqrt(rng()) * 0.34;
        const theta = rng() * Math.PI * 2;
        const py = 0.16 + layer * 0.115 + (rng() - 0.5) * 0.045;
        dummy.position.set(
          Math.cos(theta) * rad,
          Math.min(1.18, py),
          Math.sin(theta) * rad,
        );
        dummy.rotation.set(
          (rng() - 0.5) * 0.55,
          rng() * Math.PI * 2,
          (rng() - 0.5) * 0.55,
        );
        const ps = 0.88 + rng() * 0.24;
        dummy.scale.set(ps, ps, ps);
        dummy.updateMatrix();
        inst.setMatrixAt(i, dummy.matrix);
        color.setHex(PAPER_COLORS[Math.floor(rng() * PAPER_COLORS.length)]);
        inst.setColorAt(i, color);
      }
      inst.instanceMatrix.needsUpdate = true;
      if (inst.instanceColor) inst.instanceColor.needsUpdate = true;
      inst.renderOrder = 3;
      model.add(inst);
      jarDisposables.push(() => inst.dispose());
    }

    // Thick glass base disc
    const baseDisc = new THREE.Mesh(miniBaseDiscGeo, glassBaseMat);
    baseDisc.renderOrder = 4;
    model.add(baseDisc);

    // Crystal-clear outer glass shell + subtle Fresnel rim gleam
    const glassBody = new THREE.Mesh(miniGlassGeo, glassBodyMat);
    glassBody.renderOrder = 5;
    model.add(glassBody);

    const glassRim = new THREE.Mesh(miniGlassGeo, glassRimMat);
    glassRim.scale.setScalar(1.006);
    glassRim.renderOrder = 6;
    model.add(glassRim);

    // Brushed silver screw lid
    const lid = new THREE.Mesh(miniLidGeo, silverLidMat);
    lid.castShadow = true;
    lid.receiveShadow = true;
    model.add(lid);

    const knurl = new THREE.Mesh(miniKnurlGeo, silverLidMat);
    model.add(knurl);

    // Twisted twine collar wraps + cute front knot
    const twine = new THREE.Mesh(miniTwineMergedGeo, twineMat);
    model.add(twine);

    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.058, 10, 8), twineMat);
    knot.scale.set(1.3, 0.9, 0.8);
    knot.position.set(0, 1.62, 0.61);
    model.add(knot);
    jarDisposables.push(() => knot.geometry.dispose());

    // Front-facing cream kraft hang tag with Caveat year & note count
    const tagCanvas = document.createElement('canvas');
    tagCanvas.width = 512;
    tagCanvas.height = 640;
    paintYearTagCanvas(tagCanvas, { year, count: count || 0, isActive, isFuture });

    const tagTex = new THREE.CanvasTexture(tagCanvas);
    tagTex.colorSpace = THREE.SRGBColorSpace;
    tagTex.anisotropy = Math.min(8, maxAniso);
    tagTex.needsUpdate = true;

    const tagMat = new THREE.MeshStandardMaterial({
      map: tagTex,
      roughness: 0.9,
      metalness: 0.0,
    });
    const tagSideMat = new THREE.MeshStandardMaterial({
      color: 0xd8c3a3,
      roughness: 0.92,
      metalness: 0.0,
    });

    const tagString = new THREE.Mesh(miniStringGeo, twineMat);
    tagString.position.set(0, 1.49, 0.68);
    tagString.rotation.x = -0.32;
    model.add(tagString);

    const tagGroup = new THREE.Group();
    tagGroup.position.set(0, 0.96, 0.745);
    tagGroup.rotation.x = -0.10; // angled slightly up toward camera for crisp readability!
    const tagCard = new THREE.Mesh(miniTagCardGeo, [tagMat, tagSideMat]);
    tagCard.renderOrder = 7;
    tagGroup.add(tagCard);

    const eyelet = new THREE.Mesh(miniEyeletGeo, brassMat);
    eyelet.position.set(0, 0.34, 0.015);
    tagGroup.add(eyelet);

    model.add(tagGroup);

    // Forgiving raycast hit proxy wrapping jar + hang tag (scaled cleanly per tier)
    const hitMesh = new THREE.Mesh(
      miniHitGeo,
      new THREE.MeshBasicMaterial({ visible: false }),
    );
    const hitScale = scale / JAR_SCALE_SINGLE;
    hitMesh.scale.set(hitScale, hitScale, hitScale);
    hitMesh.userData.cupboardYear = Number(year);
    jarRoot.add(hitMesh);

    jarDisposables.push(() => {
      tagTex.dispose();
      tagMat.dispose();
      tagSideMat.dispose();
      hitMesh.material.dispose();
    });

    jarsGroup.add(jarRoot);
    jarHitMeshes.push(hitMesh);

    return {
      year: Number(year),
      count: count || 0,
      isActive: Boolean(isActive),
      isFuture: Boolean(isFuture),
      angle,
      group: jarRoot,
      hitMesh,
      tagCanvas,
      tagTex,
      haloMesh,
      dispose() {
        for (const fn of jarDisposables) fn();
        jarRoot.removeFromParent();
      },
    };
  }

  /** Repaint all jar hang tags once Caveat webfont finishes loading. */
  function scheduleFontRefresh() {
    if (fontRefreshScheduled || typeof document === 'undefined' || !document.fonts?.load) return;
    fontRefreshScheduled = true;
    Promise.allSettled([
      document.fonts.ready,
      document.fonts.load('500 188px "Caveat"'),
      document.fonts.load('500 84px "Caveat"'),
      document.fonts.load('500 42px "Caveat"'),
    ]).then(() => {
      if (disposed) return;
      for (const entry of jarEntries) {
        paintYearTagCanvas(entry.tagCanvas, {
          year: entry.year,
          count: entry.count,
          isActive: entry.isActive,
          isFuture: entry.isFuture,
        });
        entry.tagTex.needsUpdate = true;
      }
    });
  }

  /** Populate or update the rolling carousel jars. */
  function setYears(yearsList = [], activeYear) {
    if (disposed) return;
    const prevFocused = getFocusedYear();
    clearJars();

    const cleaned = Array.isArray(yearsList)
      ? yearsList
          .filter((item) => item && Number.isFinite(Number(item.year)))
          .slice(0, MAX_TOTAL_JARS)
          .map((item) => ({
            year: Number(item.year),
            count: Math.max(0, Number(item.count) || 0),
            isCurrent: Boolean(item.isCurrent),
            isFuture: Boolean(item.isFuture),
          }))
      : [];

    const resolvedActive = Number.isFinite(Number(activeYear))
      ? Number(activeYear)
      : cleaned.find((y) => y.isCurrent)?.year ?? cleaned[0]?.year ?? null;

    const twoTier = cleaned.length > OUTER_MAX_JARS;
    upperTierGroup.visible = twoTier;
    spindleSingle.visible = !twoTier;

    const lowerItems = cleaned.slice(0, OUTER_MAX_JARS);
    const upperItems = twoTier ? cleaned.slice(OUTER_MAX_JARS) : [];

    // Outer lower ring (up to 6 evenly spaced spots aligned with the 6 cork coasters)
    const lowerScale = twoTier ? JAR_SCALE_LOWER : JAR_SCALE_SINGLE;
    for (let i = 0; i < lowerItems.length; i++) {
      const item = lowerItems[i];
      const angle = (i / OUTER_MAX_JARS) * Math.PI * 2;
      jarEntries.push(
        buildArchivedJar({
          year: item.year,
          count: item.count,
          isActive: item.year === resolvedActive,
          isFuture: item.isFuture,
          scale: lowerScale,
          angle,
          radius: OUTER_RING_R,
          baseY: DECK1_TOP_Y + 0.012,
        }),
      );
    }

    // Upper staggered ring (7..14 years) with matching cork/brass coasters
    if (twoTier) {
      const uCount = upperItems.length;
      const upperScale = uCount > 6 ? JAR_SCALE_UPPER_LG : JAR_SCALE_UPPER_SM;
      const upperRadius = uCount > 6 ? 0.62 : UPPER_RING_R;
      const angleStep = uCount <= 6 ? Math.PI / 3 : (Math.PI * 2) / uCount;
      const angleOffset = uCount <= 6 ? Math.PI / 6 : Math.PI / uCount;

      for (let j = 0; j < uCount; j++) {
        const item = upperItems[j];
        const angle = angleOffset + j * angleStep;

        const cork = new THREE.Mesh(coasterCorkGeo, corkMat);
        cork.scale.set(0.84, 1, 0.84);
        cork.position.set(
          Math.sin(angle) * upperRadius,
          DECK2_TOP_Y + 0.007,
          Math.cos(angle) * upperRadius,
        );
        upperCoastersGroup.add(cork);

        const rim = new THREE.Mesh(coasterRingGeo, brassMat);
        rim.scale.set(0.84, 1, 0.84);
        rim.position.set(
          Math.sin(angle) * upperRadius,
          DECK2_TOP_Y + 0.009,
          Math.cos(angle) * upperRadius,
        );
        upperCoastersGroup.add(rim);

        jarEntries.push(
          buildArchivedJar({
            year: item.year,
            count: item.count,
            isActive: item.year === resolvedActive,
            isFuture: item.isFuture,
            scale: upperScale,
            angle,
            radius: upperRadius,
            baseY: DECK2_TOP_Y + 0.012,
          }),
        );
      }
    }

    // Keep previous focus when updating counts, or face activeYear (falling back to latest/first jar on shelf)
    const focusTarget =
      (prevFocused != null && jarEntries.some((e) => e.year === prevFocused)
        ? prevFocused
        : resolvedActive);
    const targetEntry =
      (focusTarget != null ? jarEntries.find((e) => e.year === focusTarget) : null)
      ?? jarEntries[jarEntries.length - 1]
      ?? null;
    if (targetEntry) {
      carouselSpin.rotation.y = -targetEntry.angle;
    }

    scheduleFontRefresh();
  }

  /** Return the year of the jar currently rolled closest to the front camera (+Z). */
  function getFocusedYear() {
    if (jarEntries.length === 0) return null;
    const rotY = carouselSpin.rotation.y;
    let best = jarEntries[0];
    let bestDot = -Infinity;
    for (const entry of jarEntries) {
      const d = Math.cos(entry.angle + rotY);
      if (d > bestDot) {
        bestDot = d;
        best = entry;
      }
    }
    return best ? best.year : null;
  }

  /** Smoothly rotate a specific year's jar straight to front center (+Z). */
  function snapToYear(year) {
    const entry = jarEntries.find((e) => e.year === Number(year));
    if (!entry) return;
    rollVelocity = 0;
    if (activeSnapTween) {
      activeSnapTween.kill();
      activeSnapTween = null;
    }
    const targetRotY = carouselSpin.rotation.y + shortestAngleDelta(carouselSpin.rotation.y, -entry.angle);
    if (prefersReducedMotion()) {
      carouselSpin.rotation.y = targetRotY;
      return;
    }
    activeSnapTween = gsap.to(carouselSpin.rotation, {
      y: targetRotY,
      duration: 0.56,
      ease: 'power3.out',
      onComplete: () => {
        activeSnapTween = null;
      },
    });
  }

  /** Step carousel cleanly to the next (+1) or previous (-1) jar in angular order. */
  function stepYear(dir = 1) {
    if (jarEntries.length <= 1) return;
    const sorted = [...jarEntries].sort((a, b) => a.angle - b.angle);
    const curYear = getFocusedYear();
    const curIdx = Math.max(0, sorted.findIndex((e) => e.year === curYear));
    const step = dir >= 0 ? 1 : -1;
    // Note: incrementing index rotates counterclockwise around +Y bringing next higher angle to front
    const nextIdx = (curIdx + step + sorted.length) % sorted.length;
    snapToYear(sorted[nextIdx].year);
  }

  /** Direct drag/wheel roll with smooth inertia damping handled in `update()`. */
  function rollBy(deltaAngleRad) {
    if (!Number.isFinite(deltaAngleRad) || deltaAngleRad === 0) return;
    if (activeSnapTween) {
      activeSnapTween.kill();
      activeSnapTween = null;
    }
    carouselSpin.rotation.y += deltaAngleRad;
    rollVelocity = THREE.MathUtils.clamp(deltaAngleRad * 26, -6.5, 6.5);
  }

  /** Open cupboard doors outward (~108°), glide carousel forward, and fade on interior glow. */
  function open(opts = {}) {
    if (disposed) return Promise.resolve();
    if (openState && !transitioning) return Promise.resolve();
    killTweens();
    // Always center cleanly if there's only one jar so its label faces the camera!
    if (jarEntries.length === 1) {
      carouselSpin.rotation.y = -jarEntries[0].angle;
      rollVelocity = 0;
    }
    transitioning = true;
    const reduced = prefersReducedMotion();

    return new Promise((resolve) => {
      if (reduced) {
        leftDoor.pivot.rotation.y = -DOOR_OPEN_ANGLE;
        rightDoor.pivot.rotation.y = DOOR_OPEN_ANGLE;
        carouselCarriage.position.z = CAROUSEL_Z_OPEN;
        interiorLight.intensity = 1.65;
        ledMat.emissiveIntensity = 0.85;
        beadboardMat.emissiveIntensity = 0.14;
        interiorSideMat.emissiveIntensity = 0.09;
        floorOakMat.emissiveIntensity = 0.09;
        openState = true;
        transitioning = false;
        resolve();
        return;
      }

      const tl = gsap.timeline({
        onComplete: () => {
          openState = true;
          transitioning = false;
          resolve();
        },
      });
      if (typeof opts.onDoorStart === 'function') {
        opts.onDoorStart();
      }
      tl.to(
        leftDoor.pivot.rotation,
        { y: -DOOR_OPEN_ANGLE, duration: 0.72, ease: 'power2.out' },
        0,
      );
      tl.to(
        rightDoor.pivot.rotation,
        { y: DOOR_OPEN_ANGLE, duration: 0.72, ease: 'power2.out' },
        0,
      );
      tl.to(
        interiorLight,
        { intensity: 1.65, duration: 0.56, ease: 'power2.out' },
        0.08,
      );
      tl.to(
        ledMat,
        { emissiveIntensity: 0.85, duration: 0.45, ease: 'power2.out' },
        0.06,
      );
      tl.to(
        beadboardMat,
        { emissiveIntensity: 0.14, duration: 0.55, ease: 'power2.out' },
        0.10,
      );
      tl.to(
        interiorSideMat,
        { emissiveIntensity: 0.09, duration: 0.55, ease: 'power2.out' },
        0.10,
      );
      tl.to(
        floorOakMat,
        { emissiveIntensity: 0.09, duration: 0.55, ease: 'power2.out' },
        0.10,
      );
      tl.to(
        carouselCarriage.position,
        { z: CAROUSEL_Z_OPEN, duration: 0.68, ease: 'power2.out' },
        0.18,
      );
      activeTweens.push(tl);
    });
  }

  /** Glide carousel back inside, close doors softly, and turn off interior glow. */
  function close(opts = {}) {
    if (disposed) return Promise.resolve();
    if (!openState && !transitioning) return Promise.resolve();
    killTweens();
    rollVelocity = 0;
    transitioning = true;
    const reduced = prefersReducedMotion();

    return new Promise((resolve) => {
      if (reduced) {
        carouselCarriage.position.z = CAROUSEL_Z_CLOSED;
        leftDoor.pivot.rotation.y = 0;
        rightDoor.pivot.rotation.y = 0;
        interiorLight.intensity = 0;
        ledMat.emissiveIntensity = 0;
        beadboardMat.emissiveIntensity = 0;
        interiorSideMat.emissiveIntensity = 0;
        floorOakMat.emissiveIntensity = 0;
        openState = false;
        transitioning = false;
        resolve();
        return;
      }

      const tl = gsap.timeline({
        onComplete: () => {
          openState = false;
          transitioning = false;
          resolve();
        },
      });
      if (typeof opts.onDoorStart === 'function') {
        tl.call(opts.onDoorStart, null, 0.16);
      }
      tl.to(
        carouselCarriage.position,
        { z: CAROUSEL_Z_CLOSED, duration: 0.50, ease: 'power2.inOut' },
        0,
      );
      tl.to(
        leftDoor.pivot.rotation,
        { y: 0, duration: 0.60, ease: 'power2.inOut' },
        0.16,
      );
      tl.to(
        rightDoor.pivot.rotation,
        { y: 0, duration: 0.60, ease: 'power2.inOut' },
        0.16,
      );
      tl.to(
        interiorLight,
        { intensity: 0, duration: 0.42, ease: 'power2.in' },
        0.34,
      );
      tl.to(
        ledMat,
        { emissiveIntensity: 0, duration: 0.36, ease: 'power2.in' },
        0.36,
      );
      tl.to(
        beadboardMat,
        { emissiveIntensity: 0, duration: 0.40, ease: 'power2.in' },
        0.34,
      );
      tl.to(
        interiorSideMat,
        { emissiveIntensity: 0, duration: 0.40, ease: 'power2.in' },
        0.34,
      );
      tl.to(
        floorOakMat,
        { emissiveIntensity: 0, duration: 0.40, ease: 'power2.in' },
        0.34,
      );
      activeTweens.push(tl);
    });
  }

  function isOpen() {
    return openState;
  }

  function isTransitioning() {
    return transitioning;
  }

  /** Ideal warm front-on camera framing for both 1-tier and 2-tier open cupboard views. */
  function getCameraPose() {
    return {
      position: new THREE.Vector3(0, -0.62, 6.45),
      target: new THREE.Vector3(0, -1.52, 1.05),
    };
  }

  /** True if raycaster strikes closed cupboard doors or knobs. */
  function hitTestDoor(raycaster) {
    if (!raycaster || openState) return false;
    const hits = raycaster.intersectObjects(doorHitTargets, false);
    return hits.length > 0;
  }

  /** Returns the clicked archived year when cupboard is open, else null. */
  function hitTestJar(raycaster) {
    if (!raycaster || !openState || jarHitMeshes.length === 0) return null;
    const hits = raycaster.intersectObjects(jarHitMeshes, false);
    if (hits.length === 0) return null;
    const yr = hits[0].object?.userData?.cupboardYear;
    return Number.isFinite(yr) ? yr : null;
  }

  /** Per-frame inertia damping for lazy-Susan spin and soft active halo pulse. */
  function update(dt = 0.016, reducedMotion = false) {
    if (disposed) return;
    const clampedDt = Math.min(0.05, Math.max(0, dt));

    if (!activeSnapTween && Math.abs(rollVelocity) > 0.001) {
      if (reducedMotion) {
        rollVelocity = 0;
      } else {
        carouselSpin.rotation.y += rollVelocity * clampedDt;
        const damping = Math.exp(-5.4 * clampedDt);
        rollVelocity *= damping;
        if (Math.abs(rollVelocity) < 0.004) {
          rollVelocity = 0;
          // If only 1 jar exists, settle it gently back facing the viewer
          if (jarEntries.length === 1) {
            snapToYear(jarEntries[0].year);
          }
        }
      }
    }

    if (openState || transitioning) {
      pulseTime += clampedDt;
      const pulse = reducedMotion ? 0.56 : 0.44 + Math.sin(pulseTime * 2.4) * 0.16;
      activeHaloMat.opacity = pulse;
    }
  }

  function dispose() {
    if (disposed) return;
    disposed = true;
    killTweens();
    clearJars();

    const disposedGeos = new Set();
    const disposedMats = new Set();
    group.traverse((obj) => {
      if (obj instanceof THREE.Mesh || obj instanceof THREE.InstancedMesh) {
        if (obj.geometry && !disposedGeos.has(obj.geometry)) {
          obj.geometry.dispose();
          disposedGeos.add(obj.geometry);
        }
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && !disposedMats.has(m)) {
            m.dispose();
            disposedMats.add(m);
          }
        }
      }
    });

    // Dispose shared geometries/materials that might not be attached (e.g., hidden/empty jars)
    for (const g of [
      miniGlassGeo, miniBaseDiscGeo, miniLidGeo, miniKnurlGeo, miniTwineMergedGeo,
      miniTagCardGeo, miniPacketGeo, miniShadowGeo, miniHitGeo, miniStringGeo,
      miniEyeletGeo, coasterRingGeo, coasterCorkGeo,
    ]) {
      if (!disposedGeos.has(g)) {
        g.dispose();
        disposedGeos.add(g);
      }
    }
    for (const m of [
      glassBodyMat, glassBaseMat, glassRimMat, silverLidMat, twineMat,
      paperPacketMat, activeHaloMat, miniShadowMat,
    ]) {
      if (!disposedMats.has(m)) {
        m.dispose();
        disposedMats.add(m);
      }
    }

    for (const t of ownedTextures) {
      t?.dispose?.();
    }
    ownedTextures.length = 0;

    group.removeFromParent();
  }

  scene?.add(group);

  return {
    group,
    setYears,
    open,
    close,
    isOpen,
    isTransitioning,
    rollBy,
    stepYear,
    snapToYear,
    getFocusedYear,
    getCameraPose,
    hitTestDoor,
    hitTestJar,
    update,
    dispose,
  };
}
