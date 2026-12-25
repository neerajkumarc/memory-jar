import * as THREE from 'three';
import { JAR_PHYSICS } from './world.js';
import { getPacketMaps } from './packetTextures.js';

export const MAX_VISIBLE = 120;
const DROP_TIMEOUT_SEC = 3.0;

// Muted, realistic uncoated cotton / rag paper tints (avoid blown-out #ffffff slabs).
const PAPER_TINTS = [
  0xe6dac4,
  0xddd0b8,
  0xd6c7ad,
  0xebe0cc,
  0xd2c4aa,
  0xe2d6c0,
  0xcfc1a7,
  0xe8ddca,
];

/**
 * Deterministic 32-bit hash for consistent per-note tint and slot selection.
 * @param {string} str
 */
function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/**
 * Deterministic warm cream/ivory color variation for a note id.
 * @param {string} id
 */
function getPaperTint(id) {
  const h = hashString(id);
  const base = new THREE.Color(PAPER_TINTS[h % PAPER_TINTS.length]);
  // Tiny extra luminance jitter so stacked notes stay visually distinguishable.
  const jitter = ((h >>> 8) & 0xff) / 255 - 0.5;
  base.offsetHSL(jitter * 0.008, jitter * 0.02, jitter * 0.03);
  return base;
}

/**
 * @param {number} min
 * @param {number} max
 */
function randRange(min, max) {
  return min + Math.random() * (max - min);
}

/**
 * Build a watertight, physically believable hand-folded tri-fold cotton paper
 * note geometry (single draw-call BufferGeometry for InstancedMesh):
 * - Built from a closed manifold BoxGeometry(10, 4, 10) so winding is guaranteed
 *   outward with ZERO open seams, z-fighting, or jagged edges.
 * - Slim realistic folded thickness (0.028 vs collider 0.05).
 * - Rounded folded crease spine (-X), soft beveled edges, 3-layer recessed
 *   sheet grooves on the open side (+X), gentle springback arch, and subtle
 *   central valley crease dip.
 */
function createPacketGeometry() {
  const width = JAR_PHYSICS.packetSize.x; // ~0.33
  const thickness = 0.028; // real folded cotton A5 note thickness
  const depth = JAR_PHYSICS.packetSize.z * 0.94; // ~0.30
  const hw = width * 0.5;
  const ht = thickness * 0.5;
  const hd = depth * 0.5;

  const geo = new THREE.BoxGeometry(width, thickness, depth, 10, 4, 10);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);

    const nx = x / hw; // [-1, 1]
    const ny = y / ht; // [-1, 1]
    const nz = z / hd; // [-1, 1]

    // 1) Soft rounded corners in XZ so notes don't look sharp/machined
    const cornerR = 0.14;
    const ax = Math.max(0, Math.abs(nx) - (1 - cornerR));
    const az = Math.max(0, Math.abs(nz) - (1 - cornerR));
    if (ax > 0 && az > 0) {
      const dist = Math.hypot(ax, az);
      if (dist > cornerR) {
        const pull = (dist - cornerR) * 0.55;
        x -= Math.sign(nx) * pull * hw;
        z -= Math.sign(nz) * pull * hd;
      }
    }

    // 2) Rounded folded spine on -X (semicircular paper bend profile)
    if (nx < -0.78) {
      const s = (-nx - 0.78) / 0.22; // 0..1 at spine edge
      const round = Math.sqrt(Math.max(0.08, 1 - s * s * 0.88));
      y *= round;
    }

    // 3) Soft edge bevel on top/bottom rims so light wraps softly around edges
    const edgeXZ = Math.max(Math.abs(nx), Math.abs(nz));
    if (edgeXZ > 0.88 && Math.abs(ny) > 0.5) {
      const bt = (edgeXZ - 0.88) / 0.12;
      y -= Math.sign(ny) * bt * 0.0028;
    }

    // 4) Recessed 3-layer stacked paper grooves on the open sides (+X, ±Z)
    if (edgeXZ > 0.94 && Math.abs(ny) < 0.82) {
      // Mid-thickness dark layer grooves at ny ≈ ±0.5
      const groove = Math.exp(-Math.pow((Math.abs(ny) - 0.5) / 0.16, 2));
      const openWeight = nx > 0.88 ? 1.0 : nx < -0.88 ? 0.0 : 0.65;
      const tuck = groove * openWeight * 0.0052;
      if (Math.abs(nx) > 0.92) x -= Math.sign(nx) * tuck;
      if (Math.abs(nz) > 0.92) z -= Math.sign(nz) * tuck * 0.75;
    }

    // 5) Gentle organic springback arch & soft central valley crease dip
    const springArch = (1 - nz * nz * 0.45) * Math.sin((nx * 0.5 + 0.5) * Math.PI) * 0.0055;
    const valleyDip = Math.exp(-Math.pow(nz / 0.18, 2)) * 0.0022 * (ny > 0 ? 1 : -0.35);
    y += springArch - valleyDip;

    // 6) Slight organic paper flap curve toward +X open side
    if (nx > 0.35) {
      const ft = (nx - 0.35) / 0.65;
      y += ft * ft * (1 - nz * nz * 0.35) * 0.0032;
    }

    pos.setXYZ(i, x, y, z);

    // Map side-wall UVs tightly into the darkened paper edge strip
    if (Math.abs(ny) < 0.99 && edgeXZ > 0.99) {
      uv.setXY(i, uv.getX(i) * 0.9 + 0.05, 0.01 + (ny * 0.5 + 0.5) * 0.04);
    }
  }

  geo.setAttribute('uv1', uv.clone());
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * Validate a Rest transform object.
 * @param {any} rest
 * @returns {rest is { p: number[], q: number[] }}
 */
function isValidRest(rest) {
  return (
    rest &&
    Array.isArray(rest.p) &&
    rest.p.length === 3 &&
    Array.isArray(rest.q) &&
    rest.q.length === 4 &&
    rest.p.every((n) => Number.isFinite(n)) &&
    rest.q.every((n) => Number.isFinite(n))
  );
}

/**
 * Create the folded-paper note manager backed by Rapier physics and Three.js InstancedMesh.
 *
 * @param {{ physics: Awaited<ReturnType<import('./world.js').createPhysicsWorld>>, scene: THREE.Scene }} opts
 */
export function createNotes({ physics, scene }) {
  const geometry = createPacketGeometry();
  const maps = getPacketMaps();

  const baseMaterial = new THREE.MeshPhysicalMaterial({
    color: 0xffffff,
    map: maps.albedoMap,
    normalMap: maps.normalMap,
    normalScale: new THREE.Vector2(0.75, 0.75),
    roughnessMap: maps.roughnessMap,
    roughness: 1.0, // roughnessMap encodes true matte uncoated range 0.72..0.92
    aoMap: maps.aoMap,
    aoMapIntensity: 0.92,
    metalness: 0.0,
    ior: 1.5,
    specularIntensity: 0.14,
    sheen: 0.18,
    sheenRoughness: 0.94,
    sheenColor: new THREE.Color(0xe6dac5),
    envMapIntensity: 0.24,
    transparent: false,
  });

  const instancedMesh = new THREE.InstancedMesh(geometry, baseMaterial, MAX_VISIBLE);
  instancedMesh.name = 'jar-notes';
  instancedMesh.castShadow = true;
  instancedMesh.receiveShadow = true;
  instancedMesh.frustumCulled = false;
  instancedMesh.count = MAX_VISIBLE;

  const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  const tmpPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3(1, 1, 1);
  const tmpMat = new THREE.Matrix4();
  const tmpJigglePos = new THREE.Vector3();
  const tmpJiggleQuat = new THREE.Quaternion();
  const tmpEuler = new THREE.Euler();

  for (let i = 0; i < MAX_VISIBLE; i++) {
    instancedMesh.setMatrixAt(i, zeroMatrix);
    instancedMesh.setColorAt(i, new THREE.Color(PAPER_TINTS[0]));
  }
  instancedMesh.instanceMatrix.needsUpdate = true;
  if (instancedMesh.instanceColor) instancedMesh.instanceColor.needsUpdate = true;
  scene.add(instancedMesh);

  // Reused standalone mesh for the single active falling packet.
  const activeMaterial = baseMaterial.clone();
  const activeMesh = new THREE.Mesh(geometry, activeMaterial);
  activeMesh.name = 'jar-note-active';
  activeMesh.castShadow = true;
  activeMesh.receiveShadow = true;
  activeMesh.visible = false;
  scene.add(activeMesh);

  /**
   * Resting packets currently occupying an InstancedMesh slot.
   * @typedef {{
   *   id: string,
   *   slot: number,
   *   rest: { p: number[], q: number[] },
   *   color: THREE.Color,
   *   hidden: boolean,
   *   staticBody: import('@dimforge/rapier3d-compat').RigidBody | null,
   *   order: number,
   * }} PacketRecord
   */

  /** @type {Map<string, PacketRecord>} */
  const records = new Map();
  /** @type {(string | null)[]} */
  const slotOwners = new Array(MAX_VISIBLE).fill(null);
  /** @type {Map<string, { slot: number, rest: { p: number[], q: number[] }, color: THREE.Color }>} */
  const liftedRecords = new Map();
  /** @type {Set<string> | null} */
  let visibleFilter = null;
  let orderCounter = 0;

  /**
   * @type {{
   *   id: string,
   *   body: import('@dimforge/rapier3d-compat').RigidBody,
   *   elapsed: number,
   *   resolve: (rest: { p: number[], q: number[] }) => void,
   *   color: THREE.Color,
   * } | null}
   */
  let activeDrop = null;

  let stirTime = 0;
  const stirDuration = 0.7;

  /**
   * Locally woken resting slips that briefly shift/collapse after a slip is removed or dropped.
   * Capped at MAX_WAKE_BODIES to keep performance crisp on mobile.
   * @type {{ id: string, body: import('@dimforge/rapier3d-compat').RigidBody }[]}
   */
  let wokenBodies = [];
  let wakeElapsed = 0;
  const WAKE_DURATION_SEC = 1.15;
  const MAX_WAKE_BODIES = 10;

  function sleepWokenBodies() {
    if (wokenBodies.length === 0) return;
    for (const item of wokenBodies) {
      const tr = item.body.translation();
      const rot = item.body.rotation();
      const radial = Math.hypot(tr.x, tr.z);
      const valid =
        Number.isFinite(tr.x) &&
        Number.isFinite(tr.y) &&
        Number.isFinite(tr.z) &&
        tr.y >= JAR_PHYSICS.floorY - 0.05 &&
        tr.y <= JAR_PHYSICS.mouthY &&
        radial <= JAR_PHYSICS.wallRadius;
      physics.removeBody(item.body);
      const rec = records.get(item.id);
      if (rec && !rec.hidden) {
        if (valid) {
          rec.rest = { p: [tr.x, tr.y, tr.z], q: [rot.x, rot.y, rot.z, rot.w] };
        }
        rec.staticBody = createStaticPacketBody(rec.rest);
        syncRecordInstance(rec);
      }
    }
    wokenBodies = [];
    wakeElapsed = 0;
    flushInstances();
  }

  /**
   * Wake up to MAX_WAKE_BODIES nearby resting slips so the pile subtly shifts/collapses
   * when a slip is taken out or lands, then re-sleeps automatically.
   * @param {{ x: number, y: number, z: number }} center
   */
  function wakeNearby(center) {
    sleepWokenBodies();
    const candidates = [];
    for (const rec of records.values()) {
      if (rec.hidden) continue;
      const dx = rec.rest.p[0] - center.x;
      const dy = rec.rest.p[1] - center.y;
      const dz = rec.rest.p[2] - center.z;
      const dist = Math.hypot(dx, dy, dz);
      if (dist <= 0.56 && dy >= -0.14) {
        candidates.push({ rec, dist });
      }
    }
    candidates.sort((a, b) => a.dist - b.dist);
    const chosen = candidates.slice(0, MAX_WAKE_BODIES);
    for (const { rec } of chosen) {
      removeStaticBody(rec);
      const body = physics.addDynamicPacket(
        { x: rec.rest.p[0], y: rec.rest.p[1], z: rec.rest.p[2] },
        { x: rec.rest.q[0], y: rec.rest.q[1], z: rec.rest.q[2], w: rec.rest.q[3] },
      );
      wokenBodies.push({ id: rec.id, body });
    }
    wakeElapsed = 0;
  }

  /**
   * Create a static Rapier cuboid matching a resting packet so subsequent drops pile up naturally.
   * @param {{ p: number[], q: number[] }} rest
   */
  function createStaticPacketBody(rest) {
    if (!physics?.world || !physics?.RAPIER) return null;
    const { RAPIER, world } = physics;
    const desc = RAPIER.RigidBodyDesc.fixed()
      .setTranslation(rest.p[0], rest.p[1], rest.p[2])
      .setRotation({ x: rest.q[0], y: rest.q[1], z: rest.q[2], w: rest.q[3] });
    const body = world.createRigidBody(desc);
    const { x, y, z } = JAR_PHYSICS.packetSize;
    const colDesc = RAPIER.ColliderDesc.cuboid(x * 0.5, y * 0.5, z * 0.5)
      .setFriction(0.85)
      .setRestitution(0.08);
    world.createCollider(colDesc, body);
    return body;
  }

  /**
   * @param {PacketRecord} rec
   */
  function removeStaticBody(rec) {
    if (rec.staticBody) {
      physics?.removeBody?.(rec.staticBody);
      rec.staticBody = null;
    }
  }

  /**
   * @param {PacketRecord} rec
   * @param {boolean} [withJiggle]
   */
  function syncRecordInstance(rec, withJiggle = false) {
    const visibleByFilter = !visibleFilter || visibleFilter.has(rec.id);
    if (rec.hidden || !visibleByFilter) {
      instancedMesh.setMatrixAt(rec.slot, zeroMatrix);
      return;
    }

    tmpPos.set(rec.rest.p[0], rec.rest.p[1], rec.rest.p[2]);
    tmpQuat.set(rec.rest.q[0], rec.rest.q[1], rec.rest.q[2], rec.rest.q[3]);

    if (withJiggle && stirTime > 0) {
      const fade = stirTime / stirDuration;
      const phase = rec.slot * 1.73 + stirTime * 28;
      const amp = 0.012 * fade;
      tmpJigglePos.set(
        Math.sin(phase) * amp,
        Math.abs(Math.cos(phase * 1.3)) * amp * 0.9,
        Math.cos(phase * 0.9) * amp,
      );
      tmpPos.add(tmpJigglePos);
      tmpEuler.set(
        Math.sin(phase * 1.1) * 0.05 * fade,
        Math.cos(phase * 0.7) * 0.03 * fade,
        Math.sin(phase * 1.4) * 0.05 * fade,
      );
      tmpJiggleQuat.setFromEuler(tmpEuler);
      tmpQuat.multiply(tmpJiggleQuat);
    }

    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    instancedMesh.setMatrixAt(rec.slot, tmpMat);
    instancedMesh.setColorAt(rec.slot, rec.color);
  }

  function flushInstances() {
    instancedMesh.instanceMatrix.needsUpdate = true;
    if (instancedMesh.instanceColor) instancedMesh.instanceColor.needsUpdate = true;
  }

  /**
   * Allocate an InstancedMesh slot, evicting the oldest resting record if full.
   * @returns {number}
   */
  function allocateSlot() {
    for (let i = 0; i < MAX_VISIBLE; i++) {
      if (slotOwners[i] === null) return i;
    }
    // Evict oldest record.
    let oldest = /** @type {PacketRecord | null} */ (null);
    for (const rec of records.values()) {
      if (!oldest || rec.order < oldest.order) oldest = rec;
    }
    if (oldest) {
      const freed = oldest.slot;
      removeStaticBody(oldest);
      records.delete(oldest.id);
      slotOwners[freed] = null;
      return freed;
    }
    return 0;
  }

  /**
   * Add or update a resting packet record at `rest`.
   * @param {string} id
   * @param {{ p: number[], q: number[] }} rest
   * @param {number} [preferredSlot]
   * @param {boolean} [addStatic]
   */
  function commitRecord(id, rest, preferredSlot, addStatic = true) {
    const existing = records.get(id);
    if (existing) {
      removeStaticBody(existing);
      existing.rest = { p: [...rest.p], q: [...rest.q] };
      existing.hidden = false;
      existing.order = ++orderCounter;
      if (addStatic) existing.staticBody = createStaticPacketBody(existing.rest);
      syncRecordInstance(existing);
      flushInstances();
      return existing;
    }

    const slot =
      preferredSlot !== undefined &&
      preferredSlot >= 0 &&
      preferredSlot < MAX_VISIBLE &&
      (slotOwners[preferredSlot] === null || slotOwners[preferredSlot] === id)
        ? preferredSlot
        : allocateSlot();

    const color = getPaperTint(id);
    /** @type {PacketRecord} */
    const rec = {
      id,
      slot,
      rest: { p: [...rest.p], q: [...rest.q] },
      color,
      hidden: false,
      staticBody: addStatic ? createStaticPacketBody(rest) : null,
      order: ++orderCounter,
    };
    records.set(id, rec);
    slotOwners[slot] = id;
    syncRecordInstance(rec);
    flushInstances();
    return rec;
  }

  /**
   * Compute a safe resting transform near the interior floor/pile top if none is provided.
   */
  function computeSafeRest() {
    let maxY = JAR_PHYSICS.floorY;
    for (const rec of records.values()) {
      if (rec.rest.p[1] > maxY) maxY = rec.rest.p[1];
    }
    const r = Math.sqrt(Math.random()) * 0.28;
    const theta = Math.random() * Math.PI * 2;
    const y = Math.min(JAR_PHYSICS.wallTopY - 0.1, maxY + JAR_PHYSICS.packetSize.y * 0.9);
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(randRange(-0.12, 0.12), randRange(0, Math.PI * 2), randRange(-0.12, 0.12)),
    );
    return {
      p: [Math.cos(theta) * r, y, Math.sin(theta) * r],
      q: [q.x, q.y, q.z, q.w],
    };
  }

  /**
   * Immediately settle the currently active dynamic drop (if any).
   */
  function settleActiveDrop() {
    if (!activeDrop) return;
    const { id, body, resolve } = activeDrop;
    activeDrop = null;

    const tr = body.translation();
    const rot = body.rotation();
    /** @type {{ p: number[], q: number[] }} */
    let rest = {
      p: [tr.x, tr.y, tr.z],
      q: [rot.x, rot.y, rot.z, rot.w],
    };

    // Guard against NaN or escaping outside the jar.
    const radial = Math.hypot(rest.p[0], rest.p[2]);
    if (
      !isValidRest(rest) ||
      rest.p[1] < JAR_PHYSICS.floorY - 0.05 ||
      rest.p[1] > JAR_PHYSICS.mouthY + 0.2 ||
      radial > JAR_PHYSICS.wallRadius
    ) {
      rest = computeSafeRest();
    }

    physics.removeBody(body);
    physics.setLidClosed?.(true);
    activeMesh.visible = false;
    commitRecord(id, rest, undefined, true);
    resolve(rest);
  }

  function clearAll() {
    sleepWokenBodies();
    settleActiveDrop();
    for (const rec of records.values()) {
      removeStaticBody(rec);
    }
    records.clear();
    liftedRecords.clear();
    slotOwners.fill(null);
    for (let i = 0; i < MAX_VISIBLE; i++) {
      instancedMesh.setMatrixAt(i, zeroMatrix);
    }
    flushInstances();
  }

  /**
   * Deterministically pre-settle seeded/unsettled slips using Rapier so every
   * slip rests cleanly in a natural loose pile with zero floating or overlap.
   * @param {import('../core/contracts.js').Entry[]} slice
   */
  function preSettleSeeded(slice) {
    physics.setLidClosed?.(false);
    let seed = 1337;
    const rng = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    /** @type {{ entry: import('../core/contracts.js').Entry, body: import('@dimforge/rapier3d-compat').RigidBody }[]} */
    const active = [];
    const batchSize = 8;

    const freezeBody = (entry, body) => {
      const tr = body.translation();
      const rot = body.rotation();
      const radial = Math.hypot(tr.x, tr.z);
      const valid =
        Number.isFinite(tr.x) &&
        Number.isFinite(tr.y) &&
        Number.isFinite(tr.z) &&
        tr.y >= JAR_PHYSICS.floorY - 0.05 &&
        tr.y <= JAR_PHYSICS.mouthY &&
        radial <= JAR_PHYSICS.wallRadius;
      const rest = valid
        ? { p: [tr.x, tr.y, tr.z], q: [rot.x, rot.y, rot.z, rot.w] }
        : computeSafeRest();
      physics.removeBody(body);

      const slot = allocateSlot();
      const color = getPaperTint(entry.id);
      /** @type {PacketRecord} */
      const rec = {
        id: entry.id,
        slot,
        rest,
        color,
        hidden: false,
        staticBody: createStaticPacketBody(rest),
        order: ++orderCounter,
      };
      records.set(entry.id, rec);
      slotOwners[slot] = entry.id;
      syncRecordInstance(rec);
    };

    for (let i = 0; i < slice.length; i++) {
      const entry = slice[i];
      const ang = rng() * Math.PI * 2;
      const rad = 0.04 + Math.sqrt(rng()) * 0.28;
      // Spawn cleanly inside the wide jar body below the shoulder so slips never jam in the neck
      const startPos = {
        x: Math.cos(ang) * rad,
        y: Math.min(1.32, 0.42 + (i / slice.length) * 0.88),
        z: Math.sin(ang) * rad,
      };
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler((rng() - 0.5) * 0.75, rng() * Math.PI * 2, (rng() - 0.5) * 0.75),
      );
      const body = physics.addDynamicPacket(startPos, { x: q.x, y: q.y, z: q.z, w: q.w });
      active.push({ entry, body, ticks: 0 });

      // Step physics gently so slips fall and stack under gravity before adding more
      for (let k = 0; k < 10; k++) {
        physics.world.step();
      }
      for (let j = active.length - 1; j >= 0; j--) {
        active[j].ticks += 10;
        if (active.length > batchSize && (active[j].body.isSleeping() || active[j].ticks >= 220)) {
          const item = active.splice(j, 1)[0];
          freezeBody(item.entry, item.body);
        }
      }
    }

    // Final settle pass: step until all bodies rest cleanly at the bottom of the jar
    for (let k = 0; k < 260; k++) {
      physics.world.step();
      if (k > 60 && k % 15 === 0 && active.every((item) => item.body.isSleeping())) break;
    }
    while (active.length > 0) {
      const item = active.shift();
      if (item) freezeBody(item.entry, item.body);
    }

    physics.setLidClosed?.(true);
    flushInstances();
  }

  /**
   * Restore resting packets into the InstancedMesh (up to 120 newest).
   * Deterministically pre-settles seeded entries so the pile is physically grounded.
   * @param {import('../core/contracts.js').Entry[]} entries
   */
  function restore(entries = []) {
    clearAll();
    const valid = entries.filter((e) => e && e.id);
    // Keep newest 120 if more exist.
    valid.sort((a, b) => {
      const ta = a.sealedAt ?? a.createdAt ?? 0;
      const tb = b.sealedAt ?? b.createdAt ?? 0;
      return ta - tb;
    });
    const slice = valid.length > MAX_VISIBLE ? valid.slice(valid.length - MAX_VISIBLE) : valid;

    // Seeded entries ship with rough scattered coords — pre-settle once deterministically!
    const needsPreSettle =
      slice.length >= 2 && slice.some((e) => String(e.id).startsWith('seed-') || !isValidRest(e.rest));
    if (needsPreSettle) {
      preSettleSeeded(slice);
      return;
    }

    for (const entry of slice) {
      if (!isValidRest(entry.rest)) continue;
      const rest = /** @type {{ p: number[], q: number[] }} */ (entry.rest);
      const slot = allocateSlot();
      const color = getPaperTint(entry.id);
      /** @type {PacketRecord} */
      const rec = {
        id: entry.id,
        slot,
        rest: { p: [...rest.p], q: [...rest.q] },
        color,
        hidden: false,
        staticBody: createStaticPacketBody(rest),
        order: ++orderCounter,
      };
      records.set(entry.id, rec);
      slotOwners[slot] = entry.id;
      syncRecordInstance(rec);
    }
    flushInstances();
  }

  /**
   * Drop a single dynamic folded packet into the jar.
   * Resolves with `{ p, q }` when the body sleeps or after 3.0 seconds.
   * @param {string} id
   * @param {{ startPos?: {x:number,y:number,z:number}, startQuat?: {x:number,y:number,z:number,w:number} }} [opts]
   * @returns {Promise<{ p: number[], q: number[] }>}
   */
  function drop(id, opts = {}) {
    // Only the newest packet is dynamic; settle any previous active drop immediately.
    if (activeDrop) {
      settleActiveDrop();
    }

    // If this id was previously resting or lifted, remove its old instance first.
    const existing = records.get(id);
    if (existing) {
      removeStaticBody(existing);
      slotOwners[existing.slot] = null;
      instancedMesh.setMatrixAt(existing.slot, zeroMatrix);
      records.delete(id);
      flushInstances();
    }
    liftedRecords.delete(id);

    const startPos = opts.startPos ?? {
      x: randRange(-0.08, 0.08),
      y: 1.95,
      z: randRange(-0.08, 0.08),
    };

    const startQ = opts.startQuat
      ? opts.startQuat
      : (() => {
          const q = new THREE.Quaternion().setFromEuler(
            new THREE.Euler(randRange(-0.5, 0.5), randRange(0, Math.PI * 2), randRange(-0.5, 0.5)),
          );
          return { x: q.x, y: q.y, z: q.z, w: q.w };
        })();

    const angvel = {
      x: randRange(-2.5, 2.5),
      y: randRange(-2.0, 2.0),
      z: randRange(-2.5, 2.5),
    };

    physics.setLidClosed?.(false);
    const body = physics.addDynamicPacket(startPos, startQ, { angvel });
    const color = getPaperTint(id);

    activeMaterial.color.copy(color);
    activeMesh.position.set(startPos.x, startPos.y, startPos.z);
    activeMesh.quaternion.set(startQ.x, startQ.y, startQ.z, startQ.w);
    activeMesh.visible = true;

    return new Promise((resolve) => {
      activeDrop = { id, body, elapsed: 0, resolve, color };
    });
  }

  /**
   * Hide the resting instance for `id` and return a standalone THREE.Mesh at its exact transform
   * so director.js can animate it out through the mouth with physics off.
   * If `id` isn't currently visible (e.g. >120 notes exist), reassigns an existing visible slot
   * so the pick always visibly comes out of the jar.
   * @param {string} id
   * @returns {THREE.Object3D | null}
   */
  function lift(id) {
    if (activeDrop && activeDrop.id === id) {
      settleActiveDrop();
    }

    let rec = records.get(id);

    if (!rec) {
      if (records.size === 0) return null;
      // Pick a deterministic visible slot to stand in for this older note.
      const list = Array.from(records.values()).filter((r) => !r.hidden);
      if (list.length === 0) return null;
      const picked = list[hashString(id) % list.length];
      rec = picked;

      // Re-key the chosen slot to `id` while lifted so settle() puts it right back.
      const oldId = picked.id;
      removeStaticBody(picked);
      records.delete(oldId);
      picked.id = id;
      picked.color = getPaperTint(id);
      slotOwners[picked.slot] = id;
      records.set(id, picked);
    }

    removeStaticBody(rec);
    rec.hidden = true;
    instancedMesh.setMatrixAt(rec.slot, zeroMatrix);
    flushInstances();

    // Gently wake nearby resting slips so the pile subtly shifts/collapses
    wakeNearby({ x: rec.rest.p[0], y: rec.rest.p[1], z: rec.rest.p[2] });

    liftedRecords.set(id, {
      slot: rec.slot,
      rest: { p: [...rec.rest.p], q: [...rec.rest.q] },
      color: rec.color.clone(),
    });

    const mat = baseMaterial.clone();
    mat.color.copy(rec.color);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.name = `jar-note-lifted-${id}`;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(rec.rest.p[0], rec.rest.p[1], rec.rest.p[2]);
    mesh.quaternion.set(rec.rest.q[0], rec.rest.q[1], rec.rest.q[2], rec.rest.q[3]);
    return mesh;
  }

  /**
   * Put `id` back into the InstancedMesh at `rest` (or a safe resting spot if none provided).
   * @param {string} id
   * @param {{ p: number[], q: number[] } | null} [rest]
   */
  function settle(id, rest = null) {
    const lifted = liftedRecords.get(id);
    liftedRecords.delete(id);

    const targetRest = isValidRest(rest)
      ? rest
      : lifted
        ? lifted.rest
        : computeSafeRest();

    commitRecord(id, targetRest, lifted?.slot, true);
  }

  /**
   * Temporarily hide a packet slot.
   * @param {string} id
   */
  function hide(id) {
    const rec = records.get(id);
    if (!rec) return;
    rec.hidden = true;
    removeStaticBody(rec);
    instancedMesh.setMatrixAt(rec.slot, zeroMatrix);
    flushInstances();
  }

  /**
   * Optionally filter which resting packet ids are rendered.
   * @param {Iterable<string> | null | undefined} ids
   */
  function setVisible(ids) {
    visibleFilter = ids ? new Set(ids) : null;
    for (const rec of records.values()) {
      syncRecordInstance(rec);
    }
    flushInstances();
  }

  /**
   * Trigger a subtle visual jiggle of resting packet instances (for picking animation).
   */
  function stir() {
    stirTime = stirDuration;
  }

  /**
   * Advance active drop physics and visual stir animation.
   * @param {number} dt
   */
  function update(dt) {
    const needsStep = Boolean(activeDrop) || wokenBodies.length > 0;
    if (needsStep) {
      physics.step(dt);
    }

    if (activeDrop) {
      activeDrop.elapsed += dt;
      const tr = activeDrop.body.translation();
      const rot = activeDrop.body.rotation();
      activeMesh.position.set(tr.x, tr.y, tr.z);
      activeMesh.quaternion.set(rot.x, rot.y, rot.z, rot.w);

      if (activeDrop.body.isSleeping() || activeDrop.elapsed >= DROP_TIMEOUT_SEC) {
        settleActiveDrop();
      }
    }

    if (wokenBodies.length > 0) {
      wakeElapsed += dt;
      let anyAwake = false;
      for (const item of wokenBodies) {
        const tr = item.body.translation();
        const rot = item.body.rotation();
        const rec = records.get(item.id);
        if (rec && !rec.hidden) {
          rec.rest = { p: [tr.x, tr.y, tr.z], q: [rot.x, rot.y, rot.z, rot.w] };
          syncRecordInstance(rec);
        }
        if (!item.body.isSleeping()) anyAwake = true;
      }
      flushInstances();
      if (!anyAwake || wakeElapsed >= WAKE_DURATION_SEC) {
        sleepWokenBodies();
      }
    }

    if (stirTime > 0) {
      stirTime = Math.max(0, stirTime - dt);
      for (const rec of records.values()) {
        syncRecordInstance(rec, stirTime > 0);
      }
      flushInstances();
    }
  }

  /**
   * Get the current world position of a packet id, or null if not present.
   * @param {string} id
   * @returns {THREE.Vector3 | null}
   */
  function getPacketPosition(id) {
    if (activeDrop && activeDrop.id === id) {
      const tr = activeDrop.body.translation();
      return new THREE.Vector3(tr.x, tr.y, tr.z);
    }
    const rec = records.get(id);
    if (rec) {
      return new THREE.Vector3(rec.rest.p[0], rec.rest.p[1], rec.rest.p[2]);
    }
    const lifted = liftedRecords.get(id);
    if (lifted) {
      return new THREE.Vector3(lifted.rest.p[0], lifted.rest.p[1], lifted.rest.p[2]);
    }
    return null;
  }

  function dispose() {
    settleActiveDrop();
    for (const rec of records.values()) {
      removeStaticBody(rec);
    }
    records.clear();
    liftedRecords.clear();
    slotOwners.fill(null);

    instancedMesh.removeFromParent();
    activeMesh.removeFromParent();
    geometry.dispose();
    baseMaterial.dispose();
    activeMaterial.dispose();
    // Shared baked packetMaps are cached across calls; do not dispose here.
  }

  function isActive() {
    return Boolean(activeDrop) || wokenBodies.length > 0 || stirTime > 0;
  }

  return {
    MAX_VISIBLE,
    restore,
    drop,
    lift,
    settle,
    hide,
    setVisible,
    stir,
    update,
    isActive,
    getPacketPosition,
    dispose,
  };
}

/**
 * Isolated demo for `?module=physics`: drops 25 fake packets sequentially into the jar
 * with a toggleable Rapier wireframe collider debug view.
 *
 * @param {any} ctx
 */
export async function demo(ctx) {
  const { scene, camera, physics, notes, root } = ctx;
  camera.position.set(0, 1.8, 4.4);
  camera.lookAt(0, 1.0, 0);

  // Wireframe overlay driven by Rapier's debugRender().
  const debugGeo = new THREE.BufferGeometry();
  const debugMat = new THREE.LineBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.75,
    depthTest: true,
  });
  const debugLines = new THREE.LineSegments(debugGeo, debugMat);
  debugLines.name = 'rapier-debug-lines';
  debugLines.visible = false;
  scene.add(debugLines);

  function refreshDebugLines() {
    if (!debugLines.visible || !physics?.world) return;
    const { vertices, colors } = physics.world.debugRender();
    debugGeo.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
    debugGeo.setAttribute('color', new THREE.BufferAttribute(colors, 4));
    debugGeo.computeBoundingSphere();
  }

  let running = true;
  let debugOn = false;
  let dropCount = 0;
  const total = 25;

  const panel = document.createElement('div');
  panel.style.cssText =
    'position:fixed;top:14px;left:14px;display:flex;gap:8px;align-items:center;' +
    'padding:8px 12px;border-radius:10px;background:rgba(20,18,16,0.72);' +
    'color:#f6f0e3;font:500 13px/1 system-ui,sans-serif;backdrop-filter:blur(8px);z-index:20;';

  const status = document.createElement('span');
  status.textContent = `Physics demo · 0 / ${total}`;

  const wireBtn = document.createElement('button');
  wireBtn.textContent = 'Wireframe: OFF';
  wireBtn.style.cssText =
    'padding:5px 10px;border-radius:6px;border:1px solid rgba(255,255,255,0.28);' +
    'background:transparent;color:inherit;cursor:pointer;font:inherit;';
  wireBtn.addEventListener('click', () => {
    debugOn = !debugOn;
    debugLines.visible = debugOn;
    wireBtn.textContent = `Wireframe: ${debugOn ? 'ON' : 'OFF'}`;
    if (debugOn) refreshDebugLines();
  });

  const stirBtn = document.createElement('button');
  stirBtn.textContent = 'Stir';
  stirBtn.style.cssText = wireBtn.style.cssText;
  stirBtn.addEventListener('click', () => notes.stir());

  panel.append(status, wireBtn, stirBtn);
  (root || document.body).appendChild(panel);

  const origUpdate = notes.update;
  notes.update = (dt) => {
    origUpdate(dt);
    if (debugOn) refreshDebugLines();
  };

  // Drop 25 packets sequentially.
  (async () => {
    for (let i = 0; i < total; i++) {
      if (!running) break;
      const id = `demo-note-${String(i + 1).padStart(2, '0')}`;
      await notes.drop(id);
      if (!running) break;
      dropCount = i + 1;
      status.textContent = `Physics demo · ${dropCount} / ${total}`;
      if (debugOn) refreshDebugLines();
    }
  })();

  return {
    dispose() {
      running = false;
      notes.update = origUpdate;
      debugLines.removeFromParent();
      debugGeo.dispose();
      debugMat.dispose();
      panel.remove();
    },
  };
}
