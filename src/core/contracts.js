/**
 * Memory Jar — shared contracts.
 *
 * Scale: 1 world unit = 10 cm.
 * Table top: y = 0. Jar at origin: 2.0 tall, 1.3 wide.
 * Flat sheet: 1.48 x 2.10 (A5).
 *
 * Only director.js changes application state.
 * Changes to these contracts go through the lead.
 */

/**
 * Photo placement contract:
 * - Coordinates (`x`, `y`) are relative (0..1) to the A5 note paper sheet (1480x2100).
 * - Anchor point is the center of the photo frame (`translate(-50%, -50%)`).
 * - `scale` is the frame width as a fraction (0..1) of the paper width.
 * - `rot` is rotation in degrees.
 * - `z` is the integer stacking order (higher renders on top).
 *
 * @typedef {{
 *  id?: string, blob: Blob, mime?: string, width: number, height: number,
 *  x?: number, y?: number, scale?: number, rot?: number, z?: number,
 *  rawLayout?: { x?: number, y?: number, scale?: number, rot?: number, z?: number }
 * }} PhotoAttachment
 */

/** @typedef {{
 *  id: string, dateKey: string, createdAt: number, sealedAt: number|null,
 *  text: string, style?: any, photos: PhotoAttachment[],
 *  rest: null | {p: number[], q: number[]}
 * }} Entry */

/** @typedef {{ p: number[], q: number[] }} Rest */

/** @typedef {{
 *  debug: boolean, seed: number|null, dateKey: string|null, module: string|null
 * }} DebugFlags */

/** @typedef {{ position: import('three').Vector3, radius: number, y: number }} JarMouth */

/**
 * journal.getDraft(dateKey) -> Promise<Entry>
 * journal.saveDraft(entry), journal.seal(id) -> Promise
 * journal.pickRandom() -> Promise<Entry|null>
 * renderPage(entry) -> Promise<HTMLCanvasElement>
 * createSheet(canvas) -> { mesh, setFold(t), dispose() }   t: 0 flat, 1 folded
 * createJar() -> { group, mouth, openLid(), closeLid() }   lid calls return GSAP timelines
 * notes.restore(entries), notes.drop(id) -> Promise<rest>, notes.lift(id) -> Object3D
 */

/**
 * Additional agreed signatures (supersets of the contract above):
 *
 * createRenderer(canvas) -> { renderer, render(), resize(), dispose() }
 * createRoom(scene, renderer) -> { group, update(dt), dispose() }
 * createLights(scene, renderer) -> { key, environment, dispose() }
 * createCameraRig(camera, domElement) -> {
 *   camera, goTo(view, opts?), setOrbit(enabled), breathe(dt), resize(), dispose()
 * }
 * createPost(renderer, scene, camera) -> {
 *   composer, render(), resize(), setQuality(level), dispose()
 * }
 * createLid() -> { group, open(), close(), dispose() }  open/close return gsap.core.Timeline
 * foldGeometry(geometry, creases) -> void  (CPU vertex deformation + computeVertexNormals)
 * getPageCapacity(photoCount) -> number   (max characters that fit)
 * createPhysicsWorld() -> Promise<{ world, step(dt), dispose() }>
 * createNotes({ physics, scene }) -> {
 *   restore(entries), drop(id) -> Promise<Rest>, lift(id) -> Object3D|null,
 *   settle(id, rest), hide(id), update(dt), setVisible(ids), dispose()
 * }
 * createJournal(opts) -> {
 *   getDraft(dateKey), saveDraft(entry), seal(id), pickRandom(),
 *   discard(id), getActiveDraft(), todayKey(), countSealed(),
 *   exportBackup(), importBackup(data), seedInfo(), dispose()
 * }
 * createEditor({ root, journal, onChange, onSeal, onDiscard }) -> {
 *   open(entry), close(), getEntry(), setEnabled(bool), dispose()
 * }
 * createReader({ root }) -> { open(entry), close(), dispose() }
 * createHud({ root, onPick, onWrite, onSeal, onDiscard, onMute, onExport, onImport }) -> {
 *   setState(state, ctx), toast(msg), dispose()
 * }
 *
 * Demo contract for ?module=<name>:
 *   export async function demo({ scene, camera, renderer, root, debug }) -> { dispose? }
 */

/** @type {Readonly<Record<string, string>>} */
export const STATES = Object.freeze({
  BOOT: 'BOOT',
  IDLE: 'IDLE',
  WRITING: 'WRITING',
  SEALING: 'SEALING',
  PICKING: 'PICKING',
  READING: 'READING',
  RETURNING: 'RETURNING',
});

/** @type {Readonly<Record<string, readonly string[]>>} */
export const TRANSITIONS = Object.freeze({
  BOOT: ['IDLE'],
  IDLE: ['WRITING', 'SEALING', 'PICKING'],
  WRITING: ['IDLE', 'SEALING', 'RETURNING'],
  SEALING: ['IDLE'],
  PICKING: ['READING', 'WRITING', 'IDLE'],
  READING: ['WRITING', 'RETURNING'],
  RETURNING: ['IDLE'],
});

/** @type {Readonly<Record<string, string>>} */
export const EVENTS = Object.freeze({
  STATE_CHANGE: 'state:change',
  DRAFT_SAVED: 'draft:saved',
  NOTE_SEALED: 'note:sealed',
  NOTE_PICKED: 'note:picked',
  NOTE_RETURNED: 'note:returned',
  NOTE_FORGOTTEN: 'note:forgotten',
  TOAST: 'ui:toast',
  MUTE_CHANGED: 'audio:mute',
});
