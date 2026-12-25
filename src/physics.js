
/**
 * Physics dimensions matched tightly to the wide-mouth Mason jar (1 unit = 10 cm):
 * - Interior floor y = 0.14
 * - Inner cylinder wall radius = 0.60
 * - Narrowing shoulder up to y = 1.60, radius = 0.49
 * - Wide neck mouth at y = 1.98, radius = 0.49
 */
export const JAR_PHYSICS = Object.freeze({
  floorY: 0.14,
  floorRadius: 0.63,
  floorHalfHeight: 0.07,
  wallRadius: 0.59,
  wallBottomY: 0.14,
  wallTopY: 1.46,
  wallSegments: 24,
  wallHalfThickness: 0.04,
  shoulderSegments: 20,
  shoulderStartY: 1.38,
  shoulderEndY: 1.68,
  shoulderStartRadius: 0.59,
  shoulderEndRadius: 0.49,
  shoulderHalfThickness: 0.04,
  neckSegments: 16,
  neckBottomY: 1.62,
  neckTopY: 2.02,
  neckRadius: 0.49,
  neckHalfThickness: 0.035,
  mouthY: 1.98,
  mouthRadius: 0.49,
  /** Slightly thicker than visual paper (0.024) to prevent tunnelling. */
  packetSize: Object.freeze({ x: 0.36, y: 0.046, z: 0.36 }),
  fixedDt: 1 / 60,
  substeps: 2,
  maxSubsteps: 6,
  /** Tuned so notes drift and settle like folded paper (neither bricks nor moon-gravity). */
  gravity: Object.freeze({ x: 0, y: -15.5, z: 0 }),
});

function mulQuat(a, b) {
  return {
    x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
    y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
    z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
    w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
  };
}
const quatAxisY = (a) => ({ x: 0, y: Math.sin(a * 0.5), z: 0, w: Math.cos(a * 0.5) });
const quatAxisZ = (a) => ({ x: 0, y: 0, z: Math.sin(a * 0.5), w: Math.cos(a * 0.5) });

/** Compound hollow jar collider: floor + 24 walls + shoulder + neck + toggleable lid cap */
function buildJarColliders(rapier, world) {
  const jarBody = world.createRigidBody(rapier.RigidBodyDesc.fixed());
  const P = JAR_PHYSICS;

  // Floor cylinder
  world.createCollider(
    rapier.ColliderDesc.cylinder(P.floorHalfHeight, P.floorRadius)
      .setTranslation(0, P.floorY - P.floorHalfHeight, 0)
      .setFriction(0.85)
      .setRestitution(0.05),
    jarBody,
  );

  // 24 overlapping wall cuboids
  const wH = (P.wallTopY - P.wallBottomY) * 0.5;
  const wCY = P.wallBottomY + wH;
  const wCR = P.wallRadius + P.wallHalfThickness;
  const wHW = wCR * Math.tan(Math.PI / P.wallSegments) * 1.1;
  for (let i = 0; i < P.wallSegments; i++) {
    const th = (i / P.wallSegments) * Math.PI * 2;
    world.createCollider(
      rapier.ColliderDesc.cuboid(P.wallHalfThickness, wH, wHW)
        .setTranslation(Math.cos(th) * wCR, wCY, Math.sin(th) * wCR)
        .setRotation(quatAxisY(-th))
        .setFriction(0.75)
        .setRestitution(0.05),
      jarBody,
    );
  }

  // Angled shoulder collar
  const dr = P.shoulderEndRadius - P.shoulderStartRadius;
  const dy = P.shoulderEndY - P.shoulderStartY;
  const len = Math.hypot(dr, dy);
  const nr = dy / len;
  const ny = -dr / len;
  const midR = (P.shoulderStartRadius + P.shoulderEndRadius) * 0.5 + P.shoulderHalfThickness * nr;
  const midY = (P.shoulderStartY + P.shoulderEndY) * 0.5 + P.shoulderHalfThickness * ny;
  const tiltZ = Math.atan2(-dr, dy);
  const sHW = (P.shoulderStartRadius + P.shoulderHalfThickness) * Math.tan(Math.PI / P.shoulderSegments) * 1.12;
  for (let i = 0; i < P.shoulderSegments; i++) {
    const th = (i / P.shoulderSegments) * Math.PI * 2;
    world.createCollider(
      rapier.ColliderDesc.cuboid(P.shoulderHalfThickness, len * 0.5, sHW)
        .setTranslation(Math.cos(th) * midR, midY, Math.sin(th) * midR)
        .setRotation(mulQuat(quatAxisY(-th), quatAxisZ(tiltZ)))
        .setFriction(0.78)
        .setRestitution(0.04),
      jarBody,
    );
  }

  // Wide neck cylinder ring
  const nH = (P.neckTopY - P.neckBottomY) * 0.5;
  const nCY = P.neckBottomY + nH;
  const nCR = P.neckRadius + P.neckHalfThickness;
  const nHW = nCR * Math.tan(Math.PI / P.neckSegments) * 1.12;
  for (let i = 0; i < P.neckSegments; i++) {
    const th = (i / P.neckSegments) * Math.PI * 2;
    world.createCollider(
      rapier.ColliderDesc.cuboid(P.neckHalfThickness, nH, nHW)
        .setTranslation(Math.cos(th) * nCR, nCY, Math.sin(th) * nCR)
        .setRotation(quatAxisY(-th))
        .setFriction(0.75)
        .setRestitution(0.04),
      jarBody,
    );
  }

  // Toggleable lid cap
  const lidCollider = world.createCollider(
    rapier.ColliderDesc.cylinder(0.03, P.neckRadius + 0.05)
      .setTranslation(0, P.neckTopY + 0.02, 0)
      .setFriction(0.8)
      .setRestitution(0.04),
    jarBody,
  );

  return { jarBody, lidCollider };
}

/** Initialize Rapier WASM physics world with fixed 1/60s accumulator. */
export async function createPhysicsWorld() {
  // Lazy dynamic import: keeps the ~5 MB Rapier WASM out of the initial bundle.
  const RAPIER = (await import('@dimforge/rapier3d-compat')).default;
  await RAPIER.init();

  /** @type {import('@dimforge/rapier3d-compat').World | null} */
  let world = new RAPIER.World(JAR_PHYSICS.gravity);
  world.integrationParameters.dt = JAR_PHYSICS.fixedDt / JAR_PHYSICS.substeps;
  world.integrationParameters.numSolverIterations = 12;
  world.integrationParameters.numInternalPgsIterations = 2;

  const { lidCollider } = buildJarColliders(RAPIER, world);
  let accumulator = 0;

  function setLidClosed(closed) {
    lidCollider?.setEnabled(Boolean(closed));
  }

  /** @returns {number} Interpolation alpha [0..1] for smooth rendering between physics ticks */
  function step(dt) {
    if (!world || dt <= 0) return 1;
    accumulator += Math.min(dt, 0.1);
    let steps = 0;
    while (accumulator >= JAR_PHYSICS.fixedDt && steps < JAR_PHYSICS.maxSubsteps) {
      for (let s = 0; s < JAR_PHYSICS.substeps; s++) world.step();
      accumulator -= JAR_PHYSICS.fixedDt;
      steps++;
    }
    if (steps >= JAR_PHYSICS.maxSubsteps) accumulator = 0;
    return Math.min(1, accumulator / JAR_PHYSICS.fixedDt);
  }

  function addDynamicPacket(pos, quat = { x: 0, y: 0, z: 0, w: 1 }, opts = {}) {
    if (!world) throw new Error('Physics world disposed');
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(pos.x, pos.y, pos.z)
      .setRotation(quat)
      .setCcdEnabled(true)
      .setLinearDamping(3.4) // papery air drag
      .setAngularDamping(2.8)
      .setCanSleep(true);
    const body = world.createRigidBody(bodyDesc);
    if (opts.linvel) body.setLinvel(opts.linvel, true);
    if (opts.angvel) body.setAngvel(opts.angvel, true);

    const sx = opts.scale?.x ?? 1;
    const sz = opts.scale?.z ?? 1;
    const p = JAR_PHYSICS.packetSize;
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(p.x * 0.5 * sx, p.y * 0.5, p.z * 0.5 * sz)
        .setFriction(0.8)
        .setRestitution(0.05)
        .setDensity(0.38),
      body,
    );
    return body;
  }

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
