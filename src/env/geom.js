import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Merge positioned/rotated BufferGeometries sharing one material into a single draw call. */
export function mergeStaticGeos(geos) {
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
    throw new Error('Failed to merge static geometries');
  }
  return merged;
}
