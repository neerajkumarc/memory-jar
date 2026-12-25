import * as THREE from 'three';
import { createJarDecals } from './decals.js';
import { createLid } from './lid.js';
import { createGlassNormalMap, createGlassRoughnessMap } from './textures.js';

/**
 * Shared jar dimensions (1 world unit = 10 cm).
 * Table top: y = 0.00. Jar sits centered at origin.
 */
export const JAR_DIMENSIONS = Object.freeze({
  height: 2.0,
  outerRadius: 0.65,
  innerRadius: 0.6,
  wallThickness: 0.05,
  baseThickness: 0.15,
  floorY: 0.15,
  shoulderStartY: 1.18,
  neckStartY: 1.66,
  neckOuterRadius: 0.38,
  neckInnerRadius: 0.33,
  mouthY: 2.0,
  mouthRadius: 0.33,
});

/**
 * Builds a continuous closed two-walled apothecary/mason jar profile.
 *
 * Traversal order (verified outward winding for THREE.LatheGeometry with FrontSide):
 *   outer base center -> outer heel -> outer wall -> outer shoulder ->
 *   outer neck -> soft rolled lip -> inner neck -> inner shoulder ->
 *   inner wall -> inner floor corner -> inner base center
 *
 * Pole endpoints use a tiny non-zero epsilon (0.0005) so vertex normals remain
 * well-defined without degenerate zero-area triangles.
 *
 * @returns {THREE.Vector2[]}
 */
function buildJarProfile() {
  /** @type {THREE.Vector2[]} */
  const pts = [];

  // Helper to append sampled cubic Bezier curve segments (excluding duplicate start if desired)
  const addCubic = (p0, p1, p2, p3, steps, includeStart = false) => {
    const start = includeStart ? 0 : 1;
    for (let i = start; i <= steps; i++) {
      const t = i / steps;
      const u = 1 - t;
      const x = u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0];
      const y = u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1];
      pts.push(new THREE.Vector2(x, y));
    }
  };

  // --- OUTER SURFACE (bottom -> top: outward normals) ---
  // Subtle concave punt at center bottom rising cleanly down to resting contact ring at y = 0
  pts.push(new THREE.Vector2(0.0005, 0.016));
  pts.push(new THREE.Vector2(0.16, 0.014));
  pts.push(new THREE.Vector2(0.30, 0.008));
  pts.push(new THREE.Vector2(0.41, 0.002));
  pts.push(new THREE.Vector2(0.48, 0.0));   // flat resting ring inner edge
  pts.push(new THREE.Vector2(0.525, 0.0));  // flat resting ring outer edge

  // Rounded heavy base heel curving up into the outer wall (r = 0.65)
  addCubic([0.525, 0.0], [0.595, 0.0], [0.65, 0.058], [0.65, 0.16], 10);

  // Subtle classic vertical body wall (very faint organic glass fullness)
  pts.push(new THREE.Vector2(0.651, 0.42));
  pts.push(new THREE.Vector2(0.652, 0.68));
  pts.push(new THREE.Vector2(0.651, 0.94));
  pts.push(new THREE.Vector2(0.65, 1.18));

  // Smooth rounded shoulder curving inward into the neck base
  addCubic([0.65, 1.18], [0.65, 1.44], [0.47, 1.56], [0.382, 1.66], 18);

  // Outer neck (vertical cylinder for brass lid skirt & helical thread)
  pts.push(new THREE.Vector2(0.38, 1.72));
  pts.push(new THREE.Vector2(0.38, 1.82));
  pts.push(new THREE.Vector2(0.38, 1.935));

  // Soft thick rounded lip crown flaring slightly outward to r = 0.391 and peaking at y = 2.00
  addCubic([0.38, 1.935], [0.392, 1.948], [0.393, 1.976], [0.376, 1.994], 7);
  addCubic([0.376, 1.994], [0.366, 2.001], [0.352, 2.001], [0.341, 1.994], 6);

  // --- INNER SURFACE (top -> bottom: normals point inward into hollow cavity) ---
  addCubic([0.341, 1.994], [0.331, 1.984], [0.33, 1.964], [0.33, 1.935], 6);

  // Inner neck wall (mouth inner radius = 0.33)
  pts.push(new THREE.Vector2(0.33, 1.82));
  pts.push(new THREE.Vector2(0.33, 1.72));
  pts.push(new THREE.Vector2(0.332, 1.66));

  // Inner shoulder mirroring the outer shoulder offset inward by ~0.05 wall thickness
  addCubic([0.332, 1.66], [0.415, 1.54], [0.60, 1.41], [0.60, 1.18], 16);

  // Inner vertical wall (r = 0.60 -> wall thickness ~0.05)
  pts.push(new THREE.Vector2(0.60, 0.94));
  pts.push(new THREE.Vector2(0.60, 0.68));
  pts.push(new THREE.Vector2(0.60, 0.42));
  pts.push(new THREE.Vector2(0.60, 0.255));

  // Rounded inner corner fillet into heavy glass floor at y = 0.15
  addCubic([0.60, 0.255], [0.60, 0.19], [0.555, 0.155], [0.48, 0.152], 9);

  // Gently settled interior glass floor (thickness = 0.15 above table)
  pts.push(new THREE.Vector2(0.32, 0.15));
  pts.push(new THREE.Vector2(0.16, 0.15));
  pts.push(new THREE.Vector2(0.0005, 0.15));

  return pts;
}

/**
 * Creates a smooth helical glass screw thread ridge wrapping tightly around
 * the outer neck (covered by the brass lid when closed, revealed when open).
 * Both ends taper smoothly into the neck glass so there are no harsh caps.
 *
 * @param {number} [tubularSegments=128]
 * @param {number} [radialSegments=10]
 * @returns {THREE.BufferGeometry}
 */
function buildNeckThreadGeometry(tubularSegments = 128, radialSegments = 10) {
  const turns = 2.0;
  const startY = 1.825;
  const endY = 1.925;
  const baseRadius = 0.379;
  const peakOffset = 0.011;
  const curveSteps = 96;

  /** @type {THREE.Vector3[]} */
  const pathPts = [];
  for (let i = 0; i <= curveSteps; i++) {
    const t = i / curveSteps;
    const angle = t * turns * Math.PI * 2;
    // Ease both ends gently into the glass neck wall
    const taper = Math.sin(Math.min(1, t / 0.14) * (Math.PI * 0.5)) *
                  Math.sin(Math.min(1, (1 - t) / 0.14) * (Math.PI * 0.5));
    const r = baseRadius + peakOffset * taper;
    const y = startY + (endY - startY) * t;
    pathPts.push(new THREE.Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r));
  }

  const curve = new THREE.CatmullRomCurve3(pathPts);
  return new THREE.TubeGeometry(curve, tubularSegments, 0.0115, radialSegments, false);
}

/**
 * Creates the hero glass Memory Jar with thick two-walled LatheGeometry (with LOD),
 * helical glass neck threads, brushed brass screw lid, and grounded table decals.
 */
export function createJar() {
  const group = new THREE.Group();
  group.name = 'memory-jar';

  const roughnessMap = createGlassRoughnessMap();
  const normalMap = createGlassNormalMap();

  // Note: Three.js computes effective roughness = material.roughness * roughnessMap.g.
  // The clean glass pixels in roughnessMap are 58/255 (~0.2275), so material.roughness = 0.14
  // yields ~0.032 effective roughness on clean glass, ~0.06–0.085 on palm wipe marks,
  // and ~0.09–0.13 on fingerprints & fine dust specks.
  const glassMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    metalness: 0,
    roughness: 0.14,
    roughnessMap,
    normalMap,
    normalScale: new THREE.Vector2(0.028, 0.028),
    transmission: 1,
    ior: 1.5,
    thickness: 0.065,
    attenuationColor: new THREE.Color(0xdaf0e6),
    attenuationDistance: 1.45,
    specularIntensity: 1.0,
    specularColor: new THREE.Color(0xffffff),
    clearcoat: 0.35,
    clearcoatRoughness: 0.03,
    envMapIntensity: 1.35,
    transparent: false,
    side: THREE.FrontSide,
  });

  // Hero two-walled glass body with LOD (128 high / 64 medium-low radial segments)
  const profile = buildJarProfile();
  const bodyGeoHigh = new THREE.LatheGeometry(profile, 128);
  bodyGeoHigh.computeVertexNormals();
  const bodyGeoLow = new THREE.LatheGeometry(profile, 64);
  bodyGeoLow.computeVertexNormals();

  const bodyMeshHigh = new THREE.Mesh(bodyGeoHigh, glassMaterial);
  bodyMeshHigh.name = 'jar-glass-body-high';
  bodyMeshHigh.castShadow = false;
  bodyMeshHigh.receiveShadow = false;

  const bodyMeshLow = new THREE.Mesh(bodyGeoLow, glassMaterial);
  bodyMeshLow.name = 'jar-glass-body-low';
  bodyMeshLow.castShadow = false;
  bodyMeshLow.receiveShadow = false;

  const bodyLod = new THREE.LOD();
  bodyLod.name = 'jar-glass-body';
  bodyLod.addLevel(bodyMeshHigh, 0);
  bodyLod.addLevel(bodyMeshLow, 10);
  group.add(bodyLod);

  // Subtle helical glass screw thread ridge on the neck with matching LOD
  const threadGeoHigh = buildNeckThreadGeometry(128, 10);
  const threadGeoLow = buildNeckThreadGeometry(64, 6);

  const threadMeshHigh = new THREE.Mesh(threadGeoHigh, glassMaterial);
  threadMeshHigh.name = 'jar-neck-thread-high';
  threadMeshHigh.castShadow = false;
  threadMeshHigh.receiveShadow = false;

  const threadMeshLow = new THREE.Mesh(threadGeoLow, glassMaterial);
  threadMeshLow.name = 'jar-neck-thread-low';
  threadMeshLow.castShadow = false;
  threadMeshLow.receiveShadow = false;

  const threadLod = new THREE.LOD();
  threadLod.name = 'jar-neck-thread';
  threadLod.addLevel(threadMeshHigh, 0);
  threadLod.addLevel(threadMeshLow, 10);
  group.add(threadLod);

  /**
   * Optional manual quality toggle ('high' | 'low' | 'auto').
   * @param {'high' | 'low' | 'auto'} level
   */
  function setQuality(level) {
    if (level === 'low') {
      bodyLod.autoUpdate = false;
      threadLod.autoUpdate = false;
      bodyMeshHigh.visible = false;
      bodyMeshLow.visible = true;
      threadMeshHigh.visible = false;
      threadMeshLow.visible = true;
    } else if (level === 'high') {
      bodyLod.autoUpdate = false;
      threadLod.autoUpdate = false;
      bodyMeshHigh.visible = true;
      bodyMeshLow.visible = false;
      threadMeshHigh.visible = true;
      threadMeshLow.visible = false;
    } else {
      bodyLod.autoUpdate = true;
      threadLod.autoUpdate = true;
    }
  }

  // Brushed brass screw lid
  const lid = createLid();
  group.add(lid.group);

  // Grounded contact shadow & warm caustic arc on the table
  const decals = createJarDecals();
  group.add(decals.group);

  const mouth = {
    position: new THREE.Vector3(0, JAR_DIMENSIONS.mouthY, 0),
    radius: JAR_DIMENSIONS.mouthRadius,
    y: JAR_DIMENSIONS.mouthY,
  };

  /**
   * Optional debug controls mounted into a lil-gui instance when ?debug is active.
   * @param {import('lil-gui').GUI} gui
   */
  function setDebugGui(gui) {
    const folder = gui.addFolder('Glass Jar');
    folder.add(glassMaterial, 'roughness', 0.02, 0.4, 0.005).name('roughness scale');
    folder.add(glassMaterial, 'transmission', 0, 1, 0.01);
    folder.add(glassMaterial, 'ior', 1.2, 1.8, 0.01);
    folder.add(glassMaterial, 'thickness', 0.01, 0.3, 0.005);
    folder.add(glassMaterial, 'attenuationDistance', 0.3, 4.0, 0.05);
    folder.add(glassMaterial, 'clearcoat', 0, 1, 0.01);
    folder.add(glassMaterial, 'clearcoatRoughness', 0, 0.25, 0.005);
    folder.add(glassMaterial, 'envMapIntensity', 0.2, 2.5, 0.05);
    folder.add(glassMaterial.normalScale, 'x', 0, 0.15, 0.002).name('waviness').onChange((v) => {
      glassMaterial.normalScale.y = v;
    });
    folder.add(decals.causticMaterial, 'opacity', 0, 1, 0.02).name('caustic opacity');
    folder.add(decals.shadowMaterial, 'opacity', 0, 1, 0.02).name('shadow opacity');
    folder.add({ quality: 'auto' }, 'quality', ['auto', 'high', 'low']).onChange((v) => setQuality(v));
    folder.add({ open: () => lid.open() }, 'open').name('open lid');
    folder.add({ close: () => lid.close() }, 'close').name('close lid');
    return folder;
  }

  return {
    group,
    mouth,
    interior: {
      floorY: JAR_DIMENSIONS.floorY,
      innerRadius: JAR_DIMENSIONS.innerRadius,
      shoulderStartY: JAR_DIMENSIONS.shoulderStartY,
      neckStartY: JAR_DIMENSIONS.neckStartY,
      neckInnerRadius: JAR_DIMENSIONS.neckInnerRadius,
    },
    glassMaterial,
    setQuality,
    openLid: () => lid.open(),
    closeLid: () => lid.close(),
    setDebugGui,
    dispose() {
      bodyGeoHigh.dispose();
      bodyGeoLow.dispose();
      threadGeoHigh.dispose();
      threadGeoLow.dispose();
      glassMaterial.dispose();
      roughnessMap.dispose();
      normalMap.dispose();
      lid.dispose();
      decals.dispose();
      group.removeFromParent();
    },
  };
}

/**
 * Isolated demo for `?module=jar`.
 * Shows the jar with opaque fake folded paper packets inside, a lid toggle
 * button, and optional lil-gui debug controls when `?debug` is also present.
 *
 * @param {any} ctx
 */
export async function demo(ctx) {
  const { scene, camera, root, rig, flags } = ctx;
  const ownsJar = !ctx.jar;
  const jar = ctx.jar ?? createJar();
  if (ownsJar) scene.add(jar.group);

  // Add a few opaque fake folded paper packets resting inside the jar so refraction is obvious
  const packetsGroup = new THREE.Group();
  packetsGroup.name = 'jar-demo-packets';
  const packetGeo = new THREE.BoxGeometry(0.33, 0.05, 0.32);
  const packetColors = [0xf4ecdc, 0xefe3ce, 0xe9dfd0, 0xf7f1e5, 0xeae1d2, 0xf2e7d5, 0xeee6d8];
  const poses = [
    { pos: [-0.14, 0.185, 0.06], rot: [0.06, 0.42, 0.08] },
    { pos: [0.16, 0.19, -0.09], rot: [-0.05, -0.68, 0.11] },
    { pos: [0.02, 0.245, 0.11], rot: [0.18, 1.15, -0.14] },
    { pos: [-0.12, 0.29, -0.11], rot: [-0.22, 0.78, 0.24] },
    { pos: [0.15, 0.32, 0.06], rot: [0.28, -0.35, -0.21] },
    { pos: [-0.02, 0.38, -0.02], rot: [-0.14, 1.92, 0.19] },
    { pos: [0.05, 0.445, 0.03], rot: [0.21, 0.24, -0.12] },
  ];

  const packetMats = [];
  for (let i = 0; i < poses.length; i++) {
    const mat = new THREE.MeshStandardMaterial({
      color: packetColors[i % packetColors.length],
      roughness: 0.88,
      metalness: 0.0,
    });
    packetMats.push(mat);
    const mesh = new THREE.Mesh(packetGeo, mat);
    mesh.position.set(...poses[i].pos);
    mesh.rotation.set(...poses[i].rot);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    packetsGroup.add(mesh);
  }
  scene.add(packetsGroup);

  // Frame the jar warmly and allow orbiting in the demo
  camera.position.set(1.9, 1.55, 3.6);
  camera.lookAt(0, 0.98, 0);
  rig?.setOrbit?.(true);

  // Minimal lid toggle control
  let lidOpen = false;
  const bar = document.createElement('div');
  bar.style.cssText =
    'position:fixed;bottom:24px;left:50%;transform:translateX(-50%);display:flex;gap:10px;z-index:20;';
  const btn = document.createElement('button');
  btn.textContent = 'Open Lid';
  btn.style.cssText =
    'font-family:inherit;font-size:14px;padding:8px 18px;border-radius:999px;border:1px solid rgba(184,147,90,0.55);' +
    'background:rgba(28,24,20,0.72);color:#f3ebdd;cursor:pointer;backdrop-filter:blur(8px);';
  btn.addEventListener('click', () => {
    lidOpen = !lidOpen;
    if (lidOpen) {
      jar.openLid();
      btn.textContent = 'Close Lid';
    } else {
      jar.closeLid();
      btn.textContent = 'Open Lid';
    }
  });
  bar.appendChild(btn);
  root?.appendChild(bar);

  let gui = null;
  if (flags?.debug) {
    const { default: GUI } = await import('lil-gui');
    gui = new GUI({ title: 'Jar · debug' });
    jar.setDebugGui(gui);
  }

  return {
    dispose() {
      bar.remove();
      gui?.destroy?.();
      packetGeo.dispose();
      packetMats.forEach((m) => m.dispose());
      packetsGroup.removeFromParent();
      if (ownsJar) jar.dispose();
    },
  };
}
