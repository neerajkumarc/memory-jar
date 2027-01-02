import * as THREE from 'three';
import { foldGeometry, tToCreases, SHEET_WIDTH, SHEET_HEIGHT } from './fold.js';
import { renderPage } from './pageTexture.js';

const DEFAULT_SEG_X = 90;
const DEFAULT_SEG_Y = 120;
const PAPER_REPEAT_X = 2.0;
const PAPER_REPEAT_Y = 2.0 * (SHEET_HEIGHT / SHEET_WIDTH);
const NORMAL_SCALE = new THREE.Vector2(0.12, 0.12);
const SHEEN_COLOR = new THREE.Color(0xfff4df);

/** @type {Promise<THREE.Texture | null> | null} */
let paperColorTexPromise = null;
/** @type {Promise<THREE.Texture | null> | null} */
let paperNormalTexPromise = null;
/** @type {Promise<THREE.Texture | null> | null} */
let paperRoughTexPromise = null;

/**
 * Load and cache a shared tiling paper PBR texture once across all sheets.
 * @param {string} url
 * @param {boolean} isSRGB
 * @returns {Promise<THREE.Texture | null>}
 */
function getSheetAnisotropy() {
  const tier = typeof document !== 'undefined' ? document.documentElement?.dataset?.tier : '';
  return tier === 'low' ? 1 : 4;
}

function loadSharedPaperTexture(url, isSRGB) {
  const loader = new THREE.TextureLoader();
  return new Promise((resolve) => {
    loader.load(
      url,
      (tex) => {
        if (isSRGB) {
          tex.colorSpace = THREE.SRGBColorSpace;
        }
        tex.wrapS = THREE.RepeatWrapping;
        tex.wrapT = THREE.RepeatWrapping;
        tex.repeat.set(PAPER_REPEAT_X, PAPER_REPEAT_Y);
        tex.anisotropy = getSheetAnisotropy();
        resolve(tex);
      },
      undefined,
      () => resolve(null),
    );
  });
}

function getSharedPaperColor() {
  if (!paperColorTexPromise) {
    paperColorTexPromise = loadSharedPaperTexture('/assets/paper/paper_color.jpg', true);
  }
  return paperColorTexPromise;
}

function getSharedPaperNormal() {
  if (!paperNormalTexPromise) {
    paperNormalTexPromise = loadSharedPaperTexture('/assets/paper/paper_normalgl.jpg', false);
  }
  return paperNormalTexPromise;
}

function getSharedPaperRoughness() {
  if (!paperRoughTexPromise) {
    paperRoughTexPromise = loadSharedPaperTexture('/assets/paper/paper_roughness.jpg', false);
  }
  return paperRoughTexPromise;
}

/**
 * Create the deformable A5 paper sheet mesh group.
 *
 * @param {HTMLCanvasElement} canvas
 * @param {{ segX?: number, segY?: number }} [opts]
 */
export function createSheet(canvas, opts = {}) {
  const segX = Math.max(12, Math.round(opts.segX ?? DEFAULT_SEG_X));
  const segY = Math.max(16, Math.round(opts.segY ?? DEFAULT_SEG_Y));

  const geometry = new THREE.PlaneGeometry(SHEET_WIDTH, SHEET_HEIGHT, segX, segY);
  const basePositions = new Float32Array(geometry.attributes.position.array);

  const frontTexture = new THREE.CanvasTexture(canvas);
  frontTexture.colorSpace = THREE.SRGBColorSpace;
  frontTexture.anisotropy = getSheetAnisotropy();

  const frontMat = new THREE.MeshPhysicalMaterial({
    map: frontTexture,
    roughness: 0.94,
    metalness: 0,
    ior: 1.5,
    specularIntensity: 0.14,
    sheen: 0.18,
    sheenRoughness: 0.94,
    sheenColor: SHEEN_COLOR.clone(),
    normalScale: NORMAL_SCALE.clone(),
    envMapIntensity: 0.26,
    side: THREE.FrontSide,
    transparent: false,
  });

  const backMat = new THREE.MeshPhysicalMaterial({
    color: 0xeae0cd,
    roughness: 0.95,
    metalness: 0,
    ior: 1.5,
    specularIntensity: 0.14,
    sheen: 0.18,
    sheenRoughness: 0.94,
    sheenColor: SHEEN_COLOR.clone(),
    normalScale: NORMAL_SCALE.clone(),
    envMapIntensity: 0.26,
    side: THREE.BackSide,
    transparent: false,
  });

  const front = new THREE.Mesh(geometry, frontMat);
  front.name = 'sheet-front';
  front.castShadow = true;
  front.receiveShadow = true;

  const back = new THREE.Mesh(geometry, backMat);
  back.name = 'sheet-back';
  back.castShadow = true;
  back.receiveShadow = true;

  const group = new THREE.Group();
  group.name = 'paper-sheet';
  group.add(front, back);

  // Attach shared cached cotton-paper PBR maps to front and back.
  let disposed = false;

  getSharedPaperColor().then((tex) => {
    if (disposed || !tex) return;
    backMat.map = tex;
    backMat.color.setHex(0xf1e8d6);
    backMat.needsUpdate = true;
  });

  getSharedPaperNormal().then((tex) => {
    if (disposed || !tex) return;
    frontMat.normalMap = tex;
    frontMat.normalScale.copy(NORMAL_SCALE);
    frontMat.needsUpdate = true;

    backMat.normalMap = tex;
    backMat.normalScale.copy(NORMAL_SCALE);
    backMat.needsUpdate = true;
  });

  getSharedPaperRoughness().then((tex) => {
    if (disposed || !tex) return;
    frontMat.roughnessMap = tex;
    frontMat.roughness = 0.94;
    frontMat.needsUpdate = true;

    backMat.roughnessMap = tex;
    backMat.roughness = 0.95;
    backMat.needsUpdate = true;
  });

  function setCreases(a, b, c) {
    foldGeometry(geometry, basePositions, [a, b, c]);
  }

  function setFold(t) {
    foldGeometry(geometry, basePositions, tToCreases(t));
  }

  /** @param {HTMLCanvasElement} nextCanvas */
  function updateCanvas(nextCanvas) {
    if (nextCanvas && nextCanvas !== frontTexture.image) {
      frontTexture.image = nextCanvas;
    }
    frontTexture.needsUpdate = true;
  }

  function dispose() {
    disposed = true;
    group.removeFromParent();
    geometry.dispose();
    frontMat.dispose();
    backMat.dispose();
    frontTexture.dispose();
  }

  return {
    mesh: group,
    width: SHEET_WIDTH,
    height: SHEET_HEIGHT,
    setFold,
    setCreases,
    updateCanvas,
    dispose,
  };
}

/**
 * Isolated demo for ?module=paper.
 * @param {any} ctx
 */
export async function demo(ctx) {
  const { scene, camera, rig } = ctx;

  // Hide the jar so the sheet sits cleanly in view.
  if (ctx.jar?.group) {
    ctx.jar.group.visible = false;
  }

  const sampleEntry = {
    id: 'demo-paper',
    dateKey: '2026-12-25',
    createdAt: Date.now(),
    sealedAt: null,
    text:
      'A quiet morning by the window.\n\n' +
      'The tea is still warm, and sunlight stretches across the wooden table. ' +
      'I wanted to keep this small moment — the sound of pages turning, ' +
      'the cool winter air outside, and the calm feeling of starting fresh.\n\n' +
      'Fold this note gently and tuck it into the jar for a future afternoon.',
    photos: [],
    rest: null,
  };

  const canvas = await renderPage(sampleEntry);
  const sheet = createSheet(canvas);
  sheet.mesh.position.set(0, 1.35, 0);
  scene.add(sheet.mesh);

  camera.position.set(0.55, 1.75, 3.6);
  camera.lookAt(0, 1.35, 0);
  rig?.setOrbit?.(true);

  const state = {
    t: 0,
    auto: false,
    bottom: 0,
    top: 0,
    right: 0,
  };

  const { default: GUI } = await import('lil-gui');
  const gui = new GUI({ title: 'Paper · ?module=paper' });

  const tCtrl = gui.add(state, 't', 0, 1, 0.005).name('fold t').onChange((v) => {
    state.auto = false;
    const [a, b, c] = tToCreases(v);
    state.bottom = a;
    state.top = b;
    state.right = c;
    sheet.setFold(v);
  });

  gui.add(state, 'auto').name('auto fold/unfold');

  const creaseFolder = gui.addFolder('creases');
  const applyManual = () => {
    state.auto = false;
    sheet.setCreases(state.bottom, state.top, state.right);
  };
  creaseFolder.add(state, 'bottom', 0, 1, 0.005).listen().onChange(applyManual);
  creaseFolder.add(state, 'top', 0, 1, 0.005).listen().onChange(applyManual);
  creaseFolder.add(state, 'right', 0, 1, 0.005).listen().onChange(applyManual);

  let rafId = 0;
  let last = performance.now();
  let dir = 1;
  let alive = true;

  function tick(now) {
    if (!alive) return;
    rafId = requestAnimationFrame(tick);
    const dt = Math.min((now - last) / 1000, 0.05);
    last = now;
    if (state.auto) {
      state.t += dir * dt * 0.35;
      if (state.t >= 1) {
        state.t = 1;
        dir = -1;
      } else if (state.t <= 0) {
        state.t = 0;
        dir = 1;
      }
      const [a, b, c] = tToCreases(state.t);
      state.bottom = a;
      state.top = b;
      state.right = c;
      sheet.setFold(state.t);
      tCtrl.updateDisplay();
    }
  }
  rafId = requestAnimationFrame(tick);

  return {
    dispose() {
      alive = false;
      cancelAnimationFrame(rafId);
      gui.destroy();
      sheet.dispose();
    },
  };
}
