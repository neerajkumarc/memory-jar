import RAPIER from '@dimforge/rapier3d-compat';

/**
 * Jar interior physics constants (1 world unit = 10 cm, table top at y = 0).
 * Coordinates match Agent B's jar interior dimensions:
 *  - Interior floor y = 0.15
 *  - Inner wall radius = 0.56 (below shoulder, up to y ~ 1.48)
 *  - Neck / mouth radius = 0.31 at y = 2.0
 */
export const JAR_PHYSICS = Object.freeze({
  floorY: 0.15,
  floorRadius: 0.58,
  floorHalfHeight: 0.075,
  wallRadius: 0.56,
  wallBottomY: 0.15,
  wallTopY: 1.55,
  wallSegments: 24,
  wallHalfThickness: 0.04,
  shoulderSegments: 20,
  shoulderStartY: 1.48,
  shoulderEndY: 1.96,
  shoulderStartRadius: 0.56,
  shoulderEndRadius: 0.31,
  shoulderHalfThickness: 0.04,
  neckSegments: 16,
  neckBottomY: 1.84,
  neckTopY: 2.04,
  neckRadius: 0.31,
  neckHalfThickness: 0.035,
  mouthY: 2.0,
  mouthRadius: 0.31,
  /** Thickened physics collider (visual paper is 0.028 thick; collider is thicker to prevent tunneling). */
  packetSize: Object.freeze({ x: 0.33, y: 0.042, z: 0.30 }),
  fixedDt: 1 / 60,
  substeps: 2,
  maxSubsteps: 8,
  gravity: Object.freeze({ x: 0, y: -22, z: 0 }),
});

/**
 * Multiply two quaternions {x, y, z, w} (a * b).
 * @param {{x:number,y:number,z:number,w:number}} a
 * @param {{x:number,y:number,z:number,w:number}} b
 */
function mulQuat(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}

/**
 * Create a quaternion rotating around the Y axis by `angle` radians.
 * @param {number} angle
 */
function quatAxisY(angle) {
  const half = angle * 0.5;
  return { x: 0, y: Math.sin(half), z: 0, w: Math.cos(half) };
}

/**
 * Create a quaternion rotating around the Z axis by `angle` radians.
 * @param {number} angle
 */
function quatAxisZ(angle) {
  const half = angle * 0.5;
  return { x: 0, y: 0, z: Math.sin(half), w: Math.cos(half) };
}

/**
 * Build the static hollow jar colliders (NEVER a convex hull):
 *  - Cylinder floor (top surface at y = 0.15)
 *  - 24 thin cuboids around the cylindrical inner wall
 *  - 20 angled cuboids forming the narrowing upper shoulder to the neck
 *
 * @param {typeof RAPIER} rapier
 * @param {import('@dimforge/rapier3d-compat').World} world
 */
function buildJarColliders(rapier, world) {
  const jarBody = world.createRigidBody(rapier.RigidBodyDesc.fixed());
  const {
    floorY,
    floorRadius,
    floorHalfHeight,
    wallRadius,
    wallBottomY,
    wallTopY,
    wallSegments,
    wallHalfThickness,
    shoulderSegments,
    shoulderStartY,
    shoulderEndY,
    shoulderStartRadius,
    shoulderEndRadius,
    shoulderHalfThickness,
  } = JAR_PHYSICS;

  // 1. Floor cylinder (centered at y = 0.075, half-height = 0.075 -> top at y = 0.15)
  const floorDesc = rapier.ColliderDesc.cylinder(floorHalfHeight, floorRadius)
    .setTranslation(0, floorY - floorHalfHeight, 0)
    .setFriction(0.9)
    .setRestitution(0.05);
  world.createCollider(floorDesc, jarBody);

  // 2. Cylindrical inner wall ring (24 overlapping thin cuboids)
  const wallHeight = wallTopY - wallBottomY;
  const wallHalfHeight = wallHeight * 0.5;
  const wallCenterY = wallBottomY + wallHalfHeight;
  const wallCenterR = wallRadius + wallHalfThickness;
  // Slightly oversize tangential half-width so outer seams stay sealed.
  const wallHalfWidth = wallCenterR * Math.tan(Math.PI / wallSegments) * 1.08;

  for (let i = 0; i < wallSegments; i++) {
    const theta = (i / wallSegments) * Math.PI * 2;
    const cx = Math.cos(theta) * wallCenterR;
    const cz = Math.sin(theta) * wallCenterR;
    const rot = quatAxisY(-theta);

    const wallDesc = rapier.ColliderDesc.cuboid(wallHalfThickness, wallHalfHeight, wallHalfWidth)
      .setTranslation(cx, wallCenterY, cz)
      .setRotation(rot)
      .setFriction(0.6)
      .setRestitution(0.08);
    world.createCollider(wallDesc, jarBody);
  }

  // 3. Upper shoulder collar (20 angled cuboids narrowing from r=0.56 to r=0.31)
  const dr = shoulderEndRadius - shoulderStartRadius; // -0.25
  const dy = shoulderEndY - shoulderStartY; // 0.48
  const slopeLen = Math.hypot(dr, dy);
  const slopeHalfLen = slopeLen * 0.5;
  // Outward normal in (r, y) plane: (dy/L, -dr/L)
  const nr = dy / slopeLen;
  const ny = -dr / slopeLen;
  const midR = (shoulderStartRadius + shoulderEndRadius) * 0.5 + shoulderHalfThickness * nr;
  const midY = (shoulderStartY + shoulderEndY) * 0.5 + shoulderHalfThickness * ny;
  // Tilt around local Z so local Y runs up the slope and local X points outward.
  const tiltZ = Math.atan2(-dr, dy);
  // Size tangential half-width to cover the wider bottom circumference with no gaps.
  const shoulderHalfWidth =
    (shoulderStartRadius + shoulderHalfThickness) * Math.tan(Math.PI / shoulderSegments) * 1.1;

  for (let i = 0; i < shoulderSegments; i++) {
    const theta = (i / shoulderSegments) * Math.PI * 2;
    const cx = Math.cos(theta) * midR;
    const cz = Math.sin(theta) * midR;
    const rot = mulQuat(quatAxisY(-theta), quatAxisZ(tiltZ));

    const shoulderDesc = rapier.ColliderDesc.cuboid(
      shoulderHalfThickness,
      slopeHalfLen,
      shoulderHalfWidth,
    )
      .setTranslation(cx, midY, cz)
      .setRotation(rot)
      .setFriction(0.75)
      .setRestitution(0.02);
    world.createCollider(shoulderDesc, jarBody);
  }

  // 4. Neck cylinder ring (16 thin cuboids around r=0.31, y=1.84..2.04)
  const { neckSegments, neckBottomY, neckTopY, neckRadius, neckHalfThickness } = JAR_PHYSICS;
  const neckHalfHeight = (neckTopY - neckBottomY) * 0.5;
  const neckCenterY = neckBottomY + neckHalfHeight;
  const neckCenterR = neckRadius + neckHalfThickness;
  const neckHalfWidth = neckCenterR * Math.tan(Math.PI / neckSegments) * 1.1;

  for (let i = 0; i < neckSegments; i++) {
    const theta = (i / neckSegments) * Math.PI * 2;
    const cx = Math.cos(theta) * neckCenterR;
    const cz = Math.sin(theta) * neckCenterR;
    const rot = quatAxisY(-theta);
    const neckDesc = rapier.ColliderDesc.cuboid(neckHalfThickness, neckHalfHeight, neckHalfWidth)
      .setTranslation(cx, neckCenterY, cz)
      .setRotation(rot)
      .setFriction(0.72)
      .setRestitution(0.02);
    world.createCollider(neckDesc, jarBody);
  }

  // 5. Toggleable lid cap plane (prevents slips from escaping while jar is sealed)
  const lidDesc = rapier.ColliderDesc.cylinder(0.025, neckRadius + 0.05)
    .setTranslation(0, neckTopY + 0.015, 0)
    .setFriction(0.8)
    .setRestitution(0.02);
  const lidCollider = world.createCollider(lidDesc, jarBody);

  return { jarBody, lidCollider };
}

/**
 * Initialize Rapier WASM physics world with hollow jar colliders and fixed timestep accumulator.
 */
export async function createPhysicsWorld() {
  await RAPIER.init();

  /** @type {import('@dimforge/rapier3d-compat').World | null} */
  let world = new RAPIER.World({
    x: JAR_PHYSICS.gravity.x,
    y: JAR_PHYSICS.gravity.y,
    z: JAR_PHYSICS.gravity.z,
  });
  world.integrationParameters.dt = JAR_PHYSICS.fixedDt / JAR_PHYSICS.substeps;
  world.integrationParameters.numSolverIterations = 12;
  world.integrationParameters.numInternalPgsIterations = 2;

  const { lidCollider } = buildJarColliders(RAPIER, world);
  let accumulator = 0;

  /** Enable/disable the solid lid cap collider (disable while lid is lifted open). */
  function setLidClosed(closed) {
    if (!world || !lidCollider) return;
    lidCollider.setEnabled(Boolean(closed));
  }

  /**
   * Advance the physics simulation using a fixed timestep accumulator with substeps.
   * @param {number} dt Elapsed frame time in seconds.
   */
  function step(dt) {
    if (!world || dt <= 0) return;
    const clamped = Math.min(dt, 0.1);
    accumulator += clamped;
    let steps = 0;
    while (accumulator >= JAR_PHYSICS.fixedDt && steps < JAR_PHYSICS.maxSubsteps) {
      for (let s = 0; s < JAR_PHYSICS.substeps; s++) {
        world.step();
      }
      accumulator -= JAR_PHYSICS.fixedDt;
      steps++;
    }
    if (steps >= JAR_PHYSICS.maxSubsteps) {
      accumulator = 0;
    }
  }

  /**
   * Create a single dynamic folded packet rigid body with CCD, low mass, high air drag,
   * very low restitution, and high friction so slips interlock naturally like paper.
   * @param {{x:number,y:number,z:number}} pos
   * @param {{x:number,y:number,z:number,w:number}} [quat]
   * @param {{angvel?:{x:number,y:number,z:number}, linvel?:{x:number,y:number,z:number}}} [opts]
   */
  function addDynamicPacket(pos, quat = { x: 0, y: 0, z: 0, w: 1 }, opts = {}) {
    if (!world) throw new Error('Physics world has been disposed.');

    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y, pos.z)
      .setRotation(quat)
      .setCcdEnabled(true)
      .setLinearDamping(2.2)
      .setAngularDamping(1.8)
      .setCanSleep(true);

    const body = world.createRigidBody(bodyDesc);
    if (opts.linvel) body.setLinvel(opts.linvel, true);
    if (opts.angvel) body.setAngvel(opts.angvel, true);

    const { x, y, z } = JAR_PHYSICS.packetSize;
    const colliderDesc = RAPIER.ColliderDesc.cuboid(x * 0.5, y * 0.5, z * 0.5)
      .setRestitution(0.02)
      .setFriction(0.82)
      .setDensity(0.45);

    world.createCollider(colliderDesc, body);
    return body;
  }

  /**
   * Remove a rigid body and its attached colliders from the world.
   * @param {import('@dimforge/rapier3d-compat').RigidBody | null | undefined} body
   */
  function removeBody(body) {
    if (!world || !body) return;
    world.removeRigidBody(body);
  }

  function dispose() {
    if (!world) return;
    world.free();
    world = null;
    accumulator = 0;
  }

  return {
    RAPIER,
    world,
    JAR_PHYSICS,
    setLidClosed,
    step,
    addDynamicPacket,
    removeBody,
    dispose,
  };
}
