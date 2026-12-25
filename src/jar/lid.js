import gsap from 'gsap';
import * as THREE from 'three';
import {
  createBrassKnurlColorMap,
  createBrassRadialBumpMap,
  createBrassRadialRoughnessMap,
  createBrassSkirtColorMap,
  createBrassSkirtRoughnessMap,
  createBrassTopColorMap,
  createKnurlBumpMap,
} from './textures.js';

/**
 * Brushed antique brass screw lid seated on the jar mouth (lip top at y = 2.00).
 * Features subtle warm tarnish/patina darkening inside the knurled grooves and
 * along the top rim bevel.
 *
 * Returns:
 *   { group, open(), close(), isOpen, dispose() }
 * where open() and close() return GSAP timelines.
 */
export function createLid() {
  const group = new THREE.Group();
  group.name = 'jar-lid';

  // Ensure smooth deterministic animation switching
  /** @type {gsap.core.Timeline | null} */
  let activeTimeline = null;
  let isOpen = false;

  const radialRoughness = createBrassRadialRoughnessMap();
  const radialBump = createBrassRadialBumpMap();
  const topColorMap = createBrassTopColorMap();
  const skirtRoughness = createBrassSkirtRoughnessMap();
  const skirtColorMap = createBrassSkirtColorMap();
  const knurlBump = createKnurlBumpMap();
  const knurlColorMap = createBrassKnurlColorMap();

  // Warm antique brushed brass for top plate with subtle rim bevel patina
  const topBrassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xc49c5e),
    map: topColorMap,
    metalness: 0.92,
    roughness: 0.52,
    roughnessMap: radialRoughness,
    bumpMap: radialBump,
    bumpScale: 0.0022,
    envMapIntensity: 1.08,
    clearcoat: 0.08,
    clearcoatRoughness: 0.36,
  });

  // Slightly richer brushed brass for skirt, top rim bevel & rolled bead
  const skirtBrassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xb88f52),
    map: skirtColorMap,
    metalness: 0.92,
    roughness: 0.48,
    roughnessMap: skirtRoughness,
    envMapIntensity: 1.05,
    clearcoat: 0.06,
    clearcoatRoughness: 0.4,
  });

  // Knurled grip ring material with warm patina darkening inside the grooves
  const knurlBrassMat = new THREE.MeshPhysicalMaterial({
    color: new THREE.Color(0xbc9356),
    map: knurlColorMap,
    metalness: 0.93,
    roughness: 0.5,
    roughnessMap: skirtRoughness,
    bumpMap: knurlBump,
    bumpScale: 0.0115,
    envMapIntensity: 1.1,
  });

  // Subtle dark cork/silicone sealing liner tucked inside the lid
  const linerMat = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x3a2d22),
    metalness: 0.0,
    roughness: 0.88,
  });

  // Inner brass body profile (continuous outward-wound closed shell for lid skirt + rim)
  const lidProfile = [
    new THREE.Vector2(0.0005, 2.002),  // inner ceiling center
    new THREE.Vector2(0.392, 2.002),   // inner ceiling edge
    new THREE.Vector2(0.402, 1.992),   // inner upper corner
    new THREE.Vector2(0.403, 1.838),   // inner skirt wall
    new THREE.Vector2(0.406, 1.824),   // inner bottom lip
    new THREE.Vector2(0.417, 1.820),   // bottom edge curve
    new THREE.Vector2(0.429, 1.827),   // rolled bottom bead outer
    new THREE.Vector2(0.431, 1.839),   // bead peak
    new THREE.Vector2(0.423, 1.852),   // neck-in above bead
    new THREE.Vector2(0.423, 2.028),   // main vertical skirt
    new THREE.Vector2(0.417, 2.044),   // shoulder lower chamfer
    new THREE.Vector2(0.402, 2.058),   // shoulder upper chamfer
    new THREE.Vector2(0.382, 2.063),   // outer top rim ridge
    new THREE.Vector2(0.362, 2.063),   // rim flat
    new THREE.Vector2(0.348, 2.056),   // subtle stamped step down
    new THREE.Vector2(0.0005, 2.056),  // outer center
  ];
  const shellGeo = new THREE.LatheGeometry(lidProfile, 96);
  shellGeo.computeVertexNormals();
  const shellMesh = new THREE.Mesh(shellGeo, skirtBrassMat);
  shellMesh.name = 'jar-lid-shell';
  shellMesh.castShadow = true;
  shellMesh.receiveShadow = true;
  group.add(shellMesh);

  // Separate top medallion disc with planar polar UVs so the radial brushed map
  // renders as true concentric lathe-turning rings.
  const topDiscGeo = new THREE.CircleGeometry(0.352, 96);
  topDiscGeo.rotateX(-Math.PI / 2);
  const topDiscMesh = new THREE.Mesh(topDiscGeo, topBrassMat);
  topDiscMesh.name = 'jar-lid-top';
  topDiscMesh.position.y = 2.0568;
  topDiscMesh.castShadow = false;
  topDiscMesh.receiveShadow = true;
  group.add(topDiscMesh);

  // Knurled grip band wrapped snugly around the lid skirt
  const knurlGeo = new THREE.CylinderGeometry(0.4242, 0.4242, 0.164, 128, 1, true);
  const knurlMesh = new THREE.Mesh(knurlGeo, knurlBrassMat);
  knurlMesh.name = 'jar-lid-knurl';
  knurlMesh.position.y = 1.94;
  knurlMesh.castShadow = true;
  knurlMesh.receiveShadow = true;
  group.add(knurlMesh);

  // Thin sealing gasket ring tucked under the lid ceiling
  const linerGeo = new THREE.RingGeometry(0.312, 0.394, 64);
  linerGeo.rotateX(Math.PI / 2);
  const linerMesh = new THREE.Mesh(linerGeo, linerMat);
  linerMesh.name = 'jar-lid-liner';
  linerMesh.position.y = 2.0005;
  group.add(linerMesh);

  function killActive() {
    if (activeTimeline) {
      activeTimeline.kill();
      activeTimeline = null;
    }
  }

  /**
   * Unscrews the lid ~1.5 turns with a slight helical lift, then rises clear
   * of the jar mouth (~0.78 units above seated position) with a gentle tilt.
   * @returns {gsap.core.Timeline}
   */
  function open() {
    killActive();
    isOpen = true;
    const tl = gsap.timeline({
      onComplete: () => {
        if (activeTimeline === tl) activeTimeline = null;
      },
    });
    activeTimeline = tl;

    // Step 1: Unscrew 1.5 full turns matching the neck thread pitch
    tl.to(group.rotation, {
      y: Math.PI * 3,
      duration: 0.85,
      ease: 'power2.inOut',
    }, 0);
    tl.to(group.position, {
      y: 0.15,
      duration: 0.85,
      ease: 'power2.inOut',
    }, 0);

    // Step 2: Lift cleanly clear of the mouth with a calm resting drift & tilt
    tl.to(group.position, {
      y: 0.78,
      x: 0.09,
      z: -0.04,
      duration: 0.62,
      ease: 'power2.out',
    }, 0.74);
    tl.to(group.rotation, {
      z: -0.14,
      x: 0.08,
      duration: 0.62,
      ease: 'power2.out',
    }, 0.74);

    return tl;
  }

  /**
   * Lowers the lid back over the neck, levels it, and screws down smoothly
   * until seated softly on the glass lip.
   * @returns {gsap.core.Timeline}
   */
  function close() {
    killActive();
    isOpen = false;
    const tl = gsap.timeline({
      onComplete: () => {
        if (activeTimeline === tl) activeTimeline = null;
      },
    });
    activeTimeline = tl;

    // Step 1: Return level directly above the neck threads
    tl.to(group.position, {
      x: 0,
      z: 0,
      y: 0.15,
      duration: 0.56,
      ease: 'power2.inOut',
    }, 0);
    tl.to(group.rotation, {
      x: 0,
      z: 0,
      duration: 0.52,
      ease: 'power2.inOut',
    }, 0);

    // Step 2: Screw back down 1.5 turns and seat softly on the glass lip
    tl.to(group.rotation, {
      y: 0,
      duration: 0.82,
      ease: 'power2.out',
    }, 0.50);
    tl.to(group.position, {
      y: 0,
      duration: 0.82,
      ease: 'power2.out',
    }, 0.50);

    return tl;
  }

  return {
    group,
    open,
    close,
    get isOpen() {
      return isOpen;
    },
    dispose() {
      killActive();
      shellGeo.dispose();
      topDiscGeo.dispose();
      knurlGeo.dispose();
      linerGeo.dispose();
      topBrassMat.dispose();
      skirtBrassMat.dispose();
      knurlBrassMat.dispose();
      linerMat.dispose();
      radialRoughness.dispose();
      radialBump.dispose();
      topColorMap.dispose();
      skirtRoughness.dispose();
      skirtColorMap.dispose();
      knurlBump.dispose();
      knurlColorMap.dispose();
      group.removeFromParent();
    },
  };
}
