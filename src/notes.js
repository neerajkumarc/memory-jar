import * as THREE from 'three';
import { JAR_PHYSICS } from './physics.js';
import { getPacketMaps, disposePacketMaps } from './physics/packetTextures.js';

export const MAX_VISIBLE = 120;
const DROP_TIMEOUT_SEC = 3.2;

/** Warm uncoated white/cream cotton paper tones matching the original Memory Jar */
const PAPER_COLORS = [
  0xf2ece0,
  0xeae1d1,
  0xf5f0e6,
  0xe4dac8,
  0xeee6d6,
  0xede5d7,
];

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getPaperTint(id) {
  const h = hashString(id);
  const c = new THREE.Color(PAPER_COLORS[h % PAPER_COLORS.length]);
  const j = ((h >>> 8) & 0xff) / 255 - 0.5;
  c.offsetHSL(j * 0.006, j * 0.015, j * 0.03);
  return c;
}

function randRange(min, max) {
  return min + Math.random() * (max - min);
}

/**
 * Watertight folded square paper packet geometry with rounded corners, folded crease spine,
 * gentle springback curl & recessed layer groove (100% opaque for Three.js transmission pass!).
 */
function createFoldedSquareGeometry() {
  const w = 0.37;
  const t = 0.028;
  const d = 0.35;
  const hw = w * 0.5;
  const ht = t * 0.5;
  const hd = d * 0.5;

  const geo = new THREE.BoxGeometry(w, t, d, 4, 1, 4);
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;

  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i);
    let y = pos.getY(i);
    let z = pos.getZ(i);
    const nx = x / hw;
    const ny = y / ht;
    const nz = z / hd;

    // Gentle rounded paper corners
    const cornerR = 0.12;
    const ax = Math.max(0, Math.abs(nx) - (1 - cornerR));
    const az = Math.max(0, Math.abs(nz) - (1 - cornerR));
    if (ax > 0 && az > 0) {
      const dist = Math.hypot(ax, az);
      if (dist > cornerR) {
        const pull = (dist - cornerR) * 0.5;
        x -= Math.sign(nx) * pull * hw;
        z -= Math.sign(nz) * pull * hd;
      }
    }

    // Soft pillowed fold spine on -X
    if (nx < -0.78) {
      const s = (-nx - 0.78) / 0.22;
      y *= Math.sqrt(Math.max(0.10, 1 - s * s * 0.85));
    }

    // Soft recessed layer line on open side +X
    const edgeXZ = Math.max(Math.abs(nx), Math.abs(nz));
    if (edgeXZ > 0.94 && Math.abs(ny) < 0.78) {
      const groove = Math.exp(-Math.pow((Math.abs(ny) - 0.45) / 0.18, 2));
      const tuck = groove * (nx > 0.86 ? 0.006 : 0.003);
      if (Math.abs(nx) > 0.92) x -= Math.sign(nx) * tuck;
      if (Math.abs(nz) > 0.92) z -= Math.sign(nz) * tuck * 0.7;
    }

    // Organic paper curl & diagonal fold ripple
    const curl = Math.sin((nx * 0.5 + 0.5) * Math.PI) * 0.011;
    const diagFold = Math.exp(-Math.pow((nx + nz) / 0.35, 2)) * 0.005 * (ny > 0 ? 1 : -0.4);
    const cornerLift = Math.max(0, nx * nz) * 0.012;
    y += curl - diagFold + cornerLift;

    pos.setXYZ(i, x, y, z);
    if (Math.abs(ny) < 0.98 && edgeXZ > 0.98) {
      uv.setXY(i, uv.getX(i) * 0.9 + 0.05, 0.01 + (ny * 0.5 + 0.5) * 0.04);
    }
  }
  geo.setAttribute('uv1', uv.clone());
  geo.center();
  geo.computeVertexNormals();
  return geo;
}

/**
 * Create a glossy Polaroid photo memory mesh (100% opaque so it shows clearly through glass!).
 * @param {THREE.Texture} photoTex
 */
function createJarPolaroidMesh(photoTex) {
  const g = new THREE.Group();
  const pw = 0.46;
  const ph = 0.54;
  const pt = 0.014;

  const borderGeo = new THREE.BoxGeometry(pw, pt, ph);
  const borderMat = new THREE.MeshStandardMaterial({
    color: 0xf9f6f0,
    roughness: 0.78,
    metalness: 0.0,
    transparent: false,
  });
  const border = new THREE.Mesh(borderGeo, borderMat);
  border.castShadow = true;
  border.receiveShadow = true;
  g.add(border);

  // Glossy photo face on BOTH front (+Y) and slightly smaller back/top so any tumble reads cleanly
  const picSize = pw * 0.84;
  const picGeo = new THREE.PlaneGeometry(picSize, picSize);
  picGeo.rotateX(-Math.PI / 2);
  const picMat = new THREE.MeshPhysicalMaterial({
    map: photoTex,
    roughness: 0.18,
    metalness: 0.0,
    clearcoat: 0.45,
    clearcoatRoughness: 0.14,
    transparent: false,
  });
  const picFront = new THREE.Mesh(picGeo, picMat);
  picFront.position.set(0, pt * 0.5 + 0.001, -ph * 0.065);
  g.add(picFront);

  // Rear cream paper print backing
  const picBack = new THREE.Mesh(
    new THREE.PlaneGeometry(picSize, picSize),
    new THREE.MeshStandardMaterial({ color: 0xeee8dc, roughness: 0.9, side: THREE.FrontSide }),
  );
  picBack.rotation.x = Math.PI / 2;
  picBack.position.set(0, -pt * 0.5 - 0.001, -ph * 0.065);
  g.add(picBack);

  return g;
}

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
 * Create the opaque pastel notes + polaroids manager inside the Mason jar.
 * Automatically uses InstancedMesh (per-instance color) for folded paper notes.
 *
 * @param {{ physics: any, scene: THREE.Scene, loadingManager?: THREE.LoadingManager }} opts
 */
export function createNotes({ physics, scene, loadingManager }) {
  const geometry = createFoldedSquareGeometry();
  const maps = getPacketMaps();

  const paperMaterial = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    map: maps.albedoMap,
    normalMap: maps.normalMap,
    normalScale: new THREE.Vector2(0.55, 0.55),
    roughnessMap: maps.roughnessMap,
    roughness: 0.92,
    aoMap: maps.aoMap,
    aoMapIntensity: 0.55,
    metalness: 0.0,
    side: THREE.DoubleSide,
    transparent: false, // CRITICAL: must be opaque so Three.js transmission pass renders it!
  });

  const instancedMesh = new THREE.InstancedMesh(geometry, paperMaterial, MAX_VISIBLE);
  instancedMesh.name = 'jar-pastel-notes';
  instancedMesh.castShadow = true;
  instancedMesh.receiveShadow = true;
  instancedMesh.frustumCulled = false;
  instancedMesh.count = MAX_VISIBLE;

  const zeroMatrix = new THREE.Matrix4().makeScale(0, 0, 0);
  const tmpPos = new THREE.Vector3();
  const tmpPrevPos = new THREE.Vector3();
  const tmpQuat = new THREE.Quaternion();
  const tmpScale = new THREE.Vector3();
  const tmpMat = new THREE.Matrix4();

  const notesGroup = new THREE.Group();
  notesGroup.name = 'jar-notes-group';
  scene.add(notesGroup);

  for (let i = 0; i < MAX_VISIBLE; i++) {
    instancedMesh.setMatrixAt(i, zeroMatrix);
    instancedMesh.setColorAt(i, new THREE.Color(PAPER_COLORS[i % PAPER_COLORS.length]));
  }
  instancedMesh.instanceMatrix.needsUpdate = true;
  if (instancedMesh.instanceColor) instancedMesh.instanceColor.needsUpdate = true;
  notesGroup.add(instancedMesh);

  const activeMaterial = paperMaterial.clone();
  const activeMesh = new THREE.Mesh(geometry, activeMaterial);
  activeMesh.name = 'jar-note-active';
  activeMesh.castShadow = true;
  activeMesh.receiveShadow = true;
  activeMesh.visible = false;
  notesGroup.add(activeMesh);

  /** @type {Map<string, any>} */
  const records = new Map();
  /** @type {(string|null)[]} */
  const slotOwners = new Array(MAX_VISIBLE).fill(null);
  /** @type {Map<string, any>} */
  const liftedRecords = new Map();
  /** @type {THREE.Texture[]} */
  const ownedPhotoTextures = [];
  let orderCounter = 0;

  /** @type {any} */
  let activeDrop = null;
  /** @type {any[]} */
  let wokenBodies = [];
  let wakeElapsed = 0;
  let stirTime = 0;
  const stirDuration = 0.65;

  const texLoader = new THREE.TextureLoader(loadingManager);

  function clearPolaroids() {
    // Polaroids are no longer shown inside the jar (only folded white paper notes).
  }

  function createStaticPacketBody(rest, scale = 1.0) {
    if (!physics?.world || !physics?.RAPIER) return null;
    const { RAPIER, world } = physics;
    const body = world.createRigidBody(
      RAPIER.RigidBodyDesc.fixed()
        .setTranslation(rest.p[0], rest.p[1], rest.p[2])
        .setRotation({ x: rest.q[0], y: rest.q[1], z: rest.q[2], w: rest.q[3] }),
    );
    const p = JAR_PHYSICS.packetSize;
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(p.x * 0.5 * scale, p.y * 0.5, p.z * 0.5 * scale)
        .setFriction(0.8)
        .setRestitution(0.05),
      body,
    );
    return body;
  }

  function removeStaticBody(rec) {
    if (rec?.staticBody) {
      physics?.removeBody?.(rec.staticBody);
      rec.staticBody = null;
    }
  }

  function syncRecordInstance(rec, withJiggle = false) {
    if (rec.hidden) {
      instancedMesh.setMatrixAt(rec.slot, zeroMatrix);
      return;
    }
    tmpPos.set(rec.rest.p[0], rec.rest.p[1], rec.rest.p[2]);
    tmpQuat.set(rec.rest.q[0], rec.rest.q[1], rec.rest.q[2], rec.rest.q[3]);
    tmpScale.setScalar(rec.scale ?? 1.0);

    if (withJiggle && stirTime > 0) {
      const fade = stirTime / stirDuration;
      const ph = rec.slot * 1.9 + stirTime * 28;
      tmpPos.x += Math.sin(ph) * 0.015 * fade;
      tmpPos.y += Math.abs(Math.cos(ph * 1.2)) * 0.014 * fade;
      tmpPos.z += Math.cos(ph * 0.85) * 0.015 * fade;
    }

    tmpMat.compose(tmpPos, tmpQuat, tmpScale);
    instancedMesh.setMatrixAt(rec.slot, tmpMat);
    instancedMesh.setColorAt(rec.slot, rec.color);
  }

  function flushInstances() {
    let maxSlot = -1;
    for (let i = MAX_VISIBLE - 1; i >= 0; i--) {
      if (slotOwners[i] !== null) {
        maxSlot = i;
        break;
      }
    }
    instancedMesh.count = maxSlot + 1;
    instancedMesh.instanceMatrix.needsUpdate = true;
    if (instancedMesh.instanceColor) instancedMesh.instanceColor.needsUpdate = true;
  }

  function allocateSlot() {
    for (let i = 0; i < MAX_VISIBLE; i++) {
      if (slotOwners[i] === null) return i;
    }
    let oldest = null;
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

  function computeSafeRest() {
    let maxY = JAR_PHYSICS.floorY + 0.04;
    for (const rec of records.values()) {
      if (rec.rest.p[1] > maxY) maxY = rec.rest.p[1];
    }
    const r = Math.sqrt(Math.random()) * 0.30;
    const th = Math.random() * Math.PI * 2;
    const q = new THREE.Quaternion().setFromEuler(
      new THREE.Euler(randRange(-0.22, 0.22), randRange(0, Math.PI * 2), randRange(-0.22, 0.22)),
    );
    return {
      p: [Math.cos(th) * r, Math.min(1.42, maxY + 0.05), Math.sin(th) * r],
      q: [q.x, q.y, q.z, q.w],
    };
  }

  function sleepWokenBodies() {
    if (wokenBodies.length === 0) return;
    for (const item of wokenBodies) {
      const tr = item.body.translation();
      const rot = item.body.rotation();
      const radial = Math.hypot(tr.x, tr.z);
      const valid =
        Number.isFinite(tr.y) &&
        tr.y >= JAR_PHYSICS.floorY - 0.05 &&
        tr.y <= JAR_PHYSICS.mouthY &&
        radial <= JAR_PHYSICS.wallRadius;
      physics.removeBody(item.body);
      const rec = records.get(item.id);
      if (rec && !rec.hidden) {
        if (valid) rec.rest = { p: [tr.x, tr.y, tr.z], q: [rot.x, rot.y, rot.z, rot.w] };
        rec.staticBody = createStaticPacketBody(rec.rest, rec.scale);
        syncRecordInstance(rec);
      }
    }
    wokenBodies = [];
    wakeElapsed = 0;
    flushInstances();
  }

  function jostle(strength = 1.0) {
    stirTime = stirDuration;
    if (records.size === 0) return;
    sleepWokenBodies();
    const list = Array.from(records.values()).filter((r) => !r.hidden);
    list.sort((a, b) => b.rest.p[1] - a.rest.p[1]);
    const pick = list.slice(0, Math.min(10, list.length));
    for (const rec of pick) {
      removeStaticBody(rec);
      const s = strength * 0.4;
      const body = physics.addDynamicPacket(
        { x: rec.rest.p[0], y: rec.rest.p[1], z: rec.rest.p[2] },
        { x: rec.rest.q[0], y: rec.rest.q[1], z: rec.rest.q[2], w: rec.rest.q[3] },
        {
          linvel: {
            x: (Math.random() - 0.5) * 0.45 * s,
            y: (0.4 + Math.random() * 0.45) * s,
            z: (Math.random() - 0.5) * 0.45 * s,
          },
          angvel: {
            x: (Math.random() - 0.5) * 1.8 * s,
            y: (Math.random() - 0.5) * 1.4 * s,
            z: (Math.random() - 0.5) * 1.8 * s,
          },
        },
      );
      wokenBodies.push({ id: rec.id, body });
    }
    wakeElapsed = 0;
  }

  function settleActiveDrop() {
    if (!activeDrop) return;
    const { id, body, resolve } = activeDrop;
    activeDrop = null;
    const tr = body.translation();
    const rot = body.rotation();
    let rest = { p: [tr.x, tr.y, tr.z], q: [rot.x, rot.y, rot.z, rot.w] };
    if (
      !isValidRest(rest) ||
      rest.p[1] < JAR_PHYSICS.floorY - 0.05 ||
      rest.p[1] > JAR_PHYSICS.mouthY + 0.3 ||
      Math.hypot(rest.p[0], rest.p[2]) > JAR_PHYSICS.wallRadius
    ) {
      rest = computeSafeRest();
    }
    physics.removeBody(body);
    physics.setLidClosed?.(true);
    activeMesh.visible = false;
    commitRecord(id, rest);
    resolve(rest);
  }

  function commitRecord(id, rest, preferredSlot, scale) {
    const existing = records.get(id);
    if (existing) {
      removeStaticBody(existing);
      existing.rest = { p: [...rest.p], q: [...rest.q] };
      existing.hidden = false;
      existing.order = ++orderCounter;
      existing.staticBody = createStaticPacketBody(existing.rest, existing.scale);
      syncRecordInstance(existing);
      flushInstances();
      return existing;
    }
    const slot =
      preferredSlot !== undefined && slotOwners[preferredSlot] === null
        ? preferredSlot
        : allocateSlot();
    const h = hashString(id);
    const sc = scale ?? (0.88 + ((h >>> 16) & 0xff) / 255 * 0.24);
    const rec = {
      id,
      slot,
      rest: { p: [...rest.p], q: [...rest.q] },
      color: getPaperTint(id),
      scale: sc,
      hidden: false,
      staticBody: createStaticPacketBody(rest, sc),
      order: ++orderCounter,
    };
    records.set(id, rec);
    slotOwners[slot] = id;
    syncRecordInstance(rec);
    flushInstances();
    return rec;
  }

  function clearAll() {
    sleepWokenBodies();
    settleActiveDrop();
    clearPolaroids();
    for (const rec of records.values()) removeStaticBody(rec);
    records.clear();
    liftedRecords.clear();
    slotOwners.fill(null);
    for (let i = 0; i < MAX_VISIBLE; i++) instancedMesh.setMatrixAt(i, zeroMatrix);
    flushInstances();
  }

  /**
   * Deterministically pre-settle notes before frame 1 with Rapier physics so the pile
   * looks lush, natural, and grounded (zero raining down on load, zero floating!).
   */
  function preSettleEntries(slice) {
    physics.setLidClosed?.(false);
    let seed = 202612;
    const rng = () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };

    const active = [];
    const batchMax = 10;

    const freeze = (item) => {
      const tr = item.body.translation();
      const rot = item.body.rotation();
      const valid =
        Number.isFinite(tr.y) &&
        tr.y >= JAR_PHYSICS.floorY - 0.05 &&
        tr.y <= JAR_PHYSICS.mouthY &&
        Math.hypot(tr.x, tr.z) <= JAR_PHYSICS.wallRadius;
      const rest = valid
        ? { p: [tr.x, tr.y, tr.z], q: [rot.x, rot.y, rot.z, rot.w] }
        : computeSafeRest();
      physics.removeBody(item.body);

      const slot = allocateSlot();
      const rec = {
        id: item.entry.id,
        slot,
        rest,
        color: getPaperTint(item.entry.id),
        scale: item.scale,
        hidden: false,
        staticBody: createStaticPacketBody(rest, item.scale),
        order: ++orderCounter,
      };
      records.set(item.entry.id, rec);
      slotOwners[slot] = item.entry.id;
      syncRecordInstance(rec);
    };

    for (let i = 0; i < slice.length; i++) {
      const entry = slice[i];
      const scale = 0.96 + rng() * 0.28;
      const ang = rng() * Math.PI * 2;
      const rad = 0.04 + Math.sqrt(rng()) * 0.36;
      const y = Math.min(1.42, 0.28 + (i / Math.max(1, slice.length)) * 1.12);
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler((rng() - 0.5) * 1.45, rng() * Math.PI * 2, (rng() - 0.5) * 1.45),
      );
      const body = physics.addDynamicPacket(
        { x: Math.cos(ang) * rad, y, z: Math.sin(ang) * rad },
        { x: q.x, y: q.y, z: q.z, w: q.w },
        { scale: { x: scale, z: scale } },
      );
      active.push({ entry, body, scale, ticks: 0 });
      for (let k = 0; k < 8; k++) physics.world.step();
      for (let j = active.length - 1; j >= 0; j--) {
        active[j].ticks += 8;
        if (active.length > batchMax && (active[j].body.isSleeping() || active[j].ticks >= 180)) {
          freeze(active.splice(j, 1)[0]);
        }
      }
    }

    for (let k = 0; k < 240; k++) {
      physics.world.step();
      if (k > 60 && k % 15 === 0 && active.every((x) => x.body.isSleeping())) break;
    }
    while (active.length > 0) freeze(active.shift());

    physics.setLidClosed?.(true);
    flushInstances();
  }

  /** No polaroids are rendered inside the jar — only folded white paper notes. */
  function attachPolaroidsForEntries() {}

  /**
   * Build in-memory preview entries for `?demo=40` (never touches IndexedDB!).
   * @param {number} count
   */
  function buildDemoEntries(count = 40) {
    const snippets = [
      'Watched the sunset turn the rooftops peach from the upstairs window.',
      'Warm cinnamon coffee and quiet pages before everyone woke up.',
      'Friends laughing barefoot by the shore as the tide rolled in.',
      'Found a pressed fern leaf tucked inside an old paperback.',
      'Golden light spilled straight across the oak desk at five o’clock.',
      'Long walk home under bare winter branches and pale blue sky.',
    ];
    const snippetYear = new Date().getFullYear();
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push({
        id: `demo-${String(i + 1).padStart(3, '0')}`,
        dateKey: `${snippetYear}-${String(((i % 12) + 1)).padStart(2, '0')}-${String(((i % 27) + 1)).padStart(2, '0')}`,
        createdAt: Date.now() - (count - i) * 86400000,
        sealedAt: Date.now() - (count - i) * 86400000,
        text: snippets[i % snippets.length],
        photos: [],
        rest: null,
      });
    }
    return out;
  }

  function restore(entries = []) {
    clearAll();
    const valid = entries.filter((e) => e && e.id);
    if (valid.length === 0) return;

    valid.sort((a, b) => (a.sealedAt ?? a.createdAt ?? 0) - (b.sealedAt ?? b.createdAt ?? 0));
    const slice = valid.length > MAX_VISIBLE ? valid.slice(valid.length - MAX_VISIBLE) : valid;

    const needsSettle =
      slice.some((e) => String(e.id).startsWith('seed-') || String(e.id).startsWith('demo-') || !isValidRest(e.rest));

    if (needsSettle) {
      preSettleEntries(slice);
    } else {
      for (const entry of slice) {
        const rest = entry.rest;
        const slot = allocateSlot();
        const h = hashString(entry.id);
        const scale = 0.88 + ((h >>> 16) & 0xff) / 255 * 0.24;
        const rec = {
          id: entry.id,
          slot,
          rest: { p: [...rest.p], q: [...rest.q] },
          color: getPaperTint(entry.id),
          scale,
          hidden: false,
          staticBody: createStaticPacketBody(rest, scale),
          order: ++orderCounter,
        };
        records.set(entry.id, rec);
        slotOwners[slot] = entry.id;
        syncRecordInstance(rec);
      }
      flushInstances();
    }

    attachPolaroidsForEntries(slice);
  }

  function drop(id, opts = {}) {
    if (activeDrop) settleActiveDrop();
    const existing = records.get(id);
    if (existing) {
      removeStaticBody(existing);
      slotOwners[existing.slot] = null;
      instancedMesh.setMatrixAt(existing.slot, zeroMatrix);
      records.delete(id);
      flushInstances();
    }
    liftedRecords.delete(id);

    const startPos = opts.startPos ?? { x: randRange(-0.1, 0.1), y: 1.98, z: randRange(-0.1, 0.1) };
    const startQ = opts.startQuat ?? (() => {
      const q = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(randRange(-0.5, 0.5), randRange(0, Math.PI * 2), randRange(-0.5, 0.5)),
      );
      return { x: q.x, y: q.y, z: q.z, w: q.w };
    })();

    physics.setLidClosed?.(false);
    const body = physics.addDynamicPacket(startPos, startQ, {
      angvel: { x: randRange(-2, 2), y: randRange(-1.8, 1.8), z: randRange(-2, 2) },
    });
    const color = getPaperTint(id);
    activeMaterial.color.copy(color);
    activeMesh.position.set(startPos.x, startPos.y, startPos.z);
    activeMesh.quaternion.set(startQ.x, startQ.y, startQ.z, startQ.w);
    activeMesh.visible = true;

    return new Promise((resolve) => {
      activeDrop = {
        id,
        body,
        elapsed: 0,
        resolve,
        color,
        prevPos: new THREE.Vector3(startPos.x, startPos.y, startPos.z),
      };
    });
  }

  function lift(id) {
    if (activeDrop && activeDrop.id === id) settleActiveDrop();
    let rec = records.get(id);
    if (!rec) {
      const list = Array.from(records.values()).filter((r) => !r.hidden);
      if (list.length === 0) return null;
      rec = list[hashString(id) % list.length];
    }
    removeStaticBody(rec);
    rec.hidden = true;
    instancedMesh.setMatrixAt(rec.slot, zeroMatrix);
    flushInstances();

    liftedRecords.set(id, { slot: rec.slot, rest: { p: [...rec.rest.p], q: [...rec.rest.q] }, color: rec.color.clone() });
    const mat = paperMaterial.clone();
    mat.color.copy(rec.color);
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.position.set(...rec.rest.p);
    mesh.quaternion.set(...rec.rest.q);
    return mesh;
  }

  function settle(id, rest = null) {
    const lifted = liftedRecords.get(id);
    liftedRecords.delete(id);
    commitRecord(id, isValidRest(rest) ? rest : (lifted ? lifted.rest : computeSafeRest()), lifted?.slot);
  }

  /**
   * Permanently remove a note from the jar (whether currently lifted or resting inside).
   * @param {string} id
   */
  function remove(id) {
    if (!id) return;
    if (activeDrop && activeDrop.id === id) {
      const { body, resolve } = activeDrop;
      activeDrop = null;
      physics.removeBody(body);
      physics.setLidClosed?.(true);
      activeMesh.visible = false;
      resolve(null);
    }
    liftedRecords.delete(id);
    const rec = records.get(id);
    if (rec) {
      removeStaticBody(rec);
      slotOwners[rec.slot] = null;
      instancedMesh.setMatrixAt(rec.slot, zeroMatrix);
      records.delete(id);
      flushInstances();
    }
  }

  function update(dt) {
    if (activeDrop || wokenBodies.length > 0) {
      const alpha = physics.step(dt);
      if (activeDrop) {
        activeDrop.elapsed += dt;
        const tr = activeDrop.body.translation();
        const rot = activeDrop.body.rotation();
        tmpPrevPos.copy(activeDrop.prevPos);
        tmpPos.set(tr.x, tr.y, tr.z);
        activeMesh.position.lerpVectors(tmpPrevPos, tmpPos, Math.max(0.35, alpha));
        activeDrop.prevPos.copy(tmpPos);
        activeMesh.quaternion.set(rot.x, rot.y, rot.z, rot.w);

        // Respawn escaped note safely back above jar floor
        if (tr.y < JAR_PHYSICS.floorY - 0.5 || Math.hypot(tr.x, tr.z) > 1.2) {
          activeDrop.body.setTranslation({ x: 0, y: 1.5, z: 0 }, true);
          activeDrop.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        }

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
        if (!anyAwake || wakeElapsed >= 1.1) sleepWokenBodies();
      }
    }

    if (stirTime > 0) {
      stirTime = Math.max(0, stirTime - dt);
      for (const rec of records.values()) syncRecordInstance(rec, stirTime > 0);
      flushInstances();
    }
  }

  function createPacketMesh(id) {
    const rec = records.get(id);
    const mat = paperMaterial.clone();
    mat.color.copy(rec ? rec.color : getPaperTint(id));
    const mesh = new THREE.Mesh(geometry, mat);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    return mesh;
  }

  return {
    MAX_VISIBLE,
    buildDemoEntries,
    restore,
    drop,
    lift,
    createPacketMesh,
    settle,
    remove,
    stir: () => jostle(0.85),
    jostle,
    setWobble(angleZ) {
      notesGroup.rotation.z = angleZ;
    },
    update,
    isActive: () => Boolean(activeDrop) || wokenBodies.length > 0 || stirTime > 0,
    dispose() {
      settleActiveDrop();
      clearPolaroids();
      for (const rec of records.values()) removeStaticBody(rec);
      records.clear();
      instancedMesh.removeFromParent();
      activeMesh.removeFromParent();
      notesGroup.removeFromParent();
      geometry.dispose();
      paperMaterial.dispose();
      activeMaterial.dispose();
      disposePacketMaps();
    },
  };
}
