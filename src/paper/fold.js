/**
 * Memory Jar — pure CPU tri-fold + half-fold deformation of the A5 sheet.
 *
 * Folding order (writing is on the +Z front face, folds toward +Z so writing ends up inside):
 *   1) Bottom third (y < -H/6) folds UP over the middle third (crease at y = -H/6).
 *   2) Top third (y > +H/6) folds DOWN over the folded stack (crease at y = +H/6).
 *   3) Right half (x > 0) folds LEFT over the left half (crease at x = 0).
 *
 * No Three.js import so this module can be verified directly in Node.
 */

export const SHEET_WIDTH = 1.48;
export const SHEET_HEIGHT = 2.10;
export const LAYER_GAP = 0.006;

const HALF_H = SHEET_HEIGHT / 2;
const CREASE_BOTTOM_Y = -SHEET_HEIGHT / 6; // -0.35
const CREASE_TOP_Y = SHEET_HEIGHT / 6;     // +0.35
const CREASE_RIGHT_X = 0;

/** @param {number} v */
function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Smooth cubic ease-in-out. @param {number} t */
function easeInOut(t) {
  const u = clamp01(t);
  return u * u * (3 - 2 * u);
}

/** Maps t from [start, end] to eased [0, 1]. */
function windowProgress(t, start, end) {
  if (t <= start) return 0;
  if (t >= end) return 1;
  return easeInOut((t - start) / (end - start));
}

/**
 * Staggered, overlapping crease progresses for a single t in [0, 1].
 * Returns [bottomThird, topThird, rightHalf].
 * @param {number} t
 * @returns {[number, number, number]}
 */
export function tToCreases(t) {
  const u = clamp01(t);
  return [
    windowProgress(u, 0.00, 0.42),
    windowProgress(u, 0.30, 0.72),
    windowProgress(u, 0.58, 1.00),
  ];
}

/**
 * Apply a single cylindrical crease bend in the local (d, h) plane.
 * Returns updated [along, up] relative to the crease line.
 *
 * @param {number} d                Flat distance past crease on the moving side (> 0)
 * @param {number} h                Current height above the base sheet (from prior folds)
 * @param {number} progress         Crease progress in [0, 1]
 * @param {number} stationaryHeight Height of the stationary stack at this crease
 * @param {number} movingHeight     Height of the moving stack at this crease
 * @param {number} layerGap         Clearance between layers
 * @returns {[number, number]}
 */
function bendLocal(d, h, progress, stationaryHeight, movingHeight, layerGap = LAYER_GAP) {
  const theta = progress * Math.PI;
  if (theta < 1e-4 || d <= 0) {
    return [d, h];
  }

  const w = (Math.PI * (stationaryHeight + movingHeight + layerGap)) / 2;
  const R = w / theta;

  let a;
  let along;
  let up;

  if (d < w) {
    a = (theta * d) / w;
    along = R * Math.sin(a);
    up = R * (1 - Math.cos(a));
  } else {
    a = theta;
    const tail = d - w;
    along = R * Math.sin(theta) + tail * Math.cos(theta);
    up = R * (1 - Math.cos(theta)) + tail * Math.sin(theta);
  }

  // Offset by prior stack height h along the rotated normal (-sin(a), cos(a)).
  along -= h * Math.sin(a);
  up += h * Math.cos(a);

  return [along, up];
}

/**
 * Normalize crease input to a 3-tuple [c1, c2, c3].
 * @param {number[] | {bottom?: number, top?: number, right?: number} | number} creases
 * @returns {[number, number, number]}
 */
function normalizeCreases(creases) {
  if (Array.isArray(creases)) {
    return [clamp01(creases[0] ?? 0), clamp01(creases[1] ?? 0), clamp01(creases[2] ?? 0)];
  }
  if (typeof creases === 'number') {
    return tToCreases(creases);
  }
  if (creases && typeof creases === 'object') {
    return [
      clamp01(creases.bottom ?? 0),
      clamp01(creases.top ?? 0),
      clamp01(creases.right ?? 0),
    ];
  }
  return [0, 0, 0];
}

/**
 * Pure vertex deformation of a single flat rest point (x0, y0, z0).
 * Writes [x, y, z] into `out` (or returns a new array).
 *
 * @param {number} x0
 * @param {number} y0
 * @param {number} z0
 * @param {number[] | {bottom?: number, top?: number, right?: number} | number} creases
 * @param {number[]} [out]
 * @param {number} [layerGap]
 * @returns {number[]}
 */
export function deformPoint(x0, y0, z0, creases, out = [0, 0, 0], layerGap = LAYER_GAP) {
  const [c1, c2, c3] = normalizeCreases(creases);

  let x = x0;
  let y = y0;
  let z = z0;

  // 1) Bottom third (y0 < -H/6) folds UP (+Y) toward +Z.
  if (c1 * Math.PI >= 1e-4 && y0 < CREASE_BOTTOM_Y) {
    const d = CREASE_BOTTOM_Y - y0;
    const [along, up] = bendLocal(d, z, c1, 0, 0, layerGap);
    y = CREASE_BOTTOM_Y - along;
    z = up;
  }

  // 2) Top third (y0 > +H/6) folds DOWN (-Y) over the folded stack toward +Z.
  if (c2 * Math.PI >= 1e-4 && y0 > CREASE_TOP_Y) {
    const d = y0 - CREASE_TOP_Y;
    const [along, up] = bendLocal(d, z, c2, layerGap, 0, layerGap);
    y = CREASE_TOP_Y + along;
    z = up;
  }

  // 3) Right half (x0 > 0) folds LEFT (-X) over the left half toward +Z.
  if (c3 * Math.PI >= 1e-4 && x0 > CREASE_RIGHT_X) {
    const d = x0 - CREASE_RIGHT_X;
    const [along, up] = bendLocal(d, z, c3, 2 * layerGap, 2 * layerGap, layerGap);
    x = CREASE_RIGHT_X + along;
    z = up;
  }

  out[0] = x;
  out[1] = y;
  out[2] = z;
  return out;
}

/**
 * Soften vertex normals gently across a regular grid plane so tight creases
 * shade like matte cotton fibers instead of faceted ridges.
 *
 * @param {import('three').BufferGeometry} geometry
 * @param {number} mix Strength of neighbor smoothing in [0, 1]
 */
function softenGridNormals(geometry, mix = 0.28) {
  const normal = geometry.attributes.normal;
  const params = geometry.parameters;
  if (!normal || !params) return;

  const segX = params.widthSegments;
  const segY = params.heightSegments;
  if (!segX || !segY) return;

  const cols = segX + 1;
  const rows = segY + 1;
  if (cols * rows !== normal.count) return;

  const src = normal.array;
  const out = new Float32Array(src.length);
  const invMix = 1 - mix;

  for (let r = 0; r < rows; r++) {
    const rUp = r > 0 ? r - 1 : r;
    const rDn = r < rows - 1 ? r + 1 : r;
    for (let c = 0; c < cols; c++) {
      const cLt = c > 0 ? c - 1 : c;
      const cRt = c < cols - 1 ? c + 1 : c;

      const i = (r * cols + c) * 3;
      const iL = (r * cols + cLt) * 3;
      const iR = (r * cols + cRt) * 3;
      const iU = (rUp * cols + c) * 3;
      const iD = (rDn * cols + c) * 3;

      const ax = (src[iL] + src[iR] + src[iU] + src[iD]) * 0.25;
      const ay = (src[iL + 1] + src[iR + 1] + src[iU + 1] + src[iD + 1]) * 0.25;
      const az = (src[iL + 2] + src[iR + 2] + src[iU + 2] + src[iD + 2]) * 0.25;

      let nx = src[i] * invMix + ax * mix;
      let ny = src[i + 1] * invMix + ay * mix;
      let nz = src[i + 2] * invMix + az * mix;

      const len = Math.hypot(nx, ny, nz) || 1;
      out[i] = nx / len;
      out[i + 1] = ny / len;
      out[i + 2] = nz / len;
    }
  }

  src.set(out);
  normal.needsUpdate = true;
}

/**
 * Deform a Three.js BufferGeometry in-place from its flat rest positions.
 *
 * @param {import('three').BufferGeometry} geometry
 * @param {Float32Array} basePositions
 * @param {number[] | {bottom?: number, top?: number, right?: number} | number} creases
 */
export function foldGeometry(geometry, basePositions, creases) {
  const pos = geometry.attributes.position;
  const arr = pos.array;
  const [c1, c2, c3] = normalizeCreases(creases);
  const tmp = [0, 0, 0];

  const t1Active = c1 * Math.PI >= 1e-4;
  const t2Active = c2 * Math.PI >= 1e-4;
  const t3Active = c3 * Math.PI >= 1e-4;

  if (!t1Active && !t2Active && !t3Active) {
    arr.set(basePositions);
    pos.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingBox();
    geometry.computeBoundingSphere();
    return;
  }

  const cArr = [c1, c2, c3];
  const count = pos.count;
  for (let i = 0; i < count; i++) {
    const i3 = i * 3;
    deformPoint(basePositions[i3], basePositions[i3 + 1], basePositions[i3 + 2], cArr, tmp);
    arr[i3] = tmp[0];
    arr[i3 + 1] = tmp[1];
    arr[i3 + 2] = tmp[2];
  }

  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  softenGridNormals(geometry, 0.28);
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

export { HALF_H, CREASE_BOTTOM_Y, CREASE_TOP_Y, CREASE_RIGHT_X };
