import * as THREE from 'three';
import { parseDebug } from './core/debug.js';
import { createBus } from './core/events.js';
import { createRenderer } from './core/renderer.js';
import { createRoom } from './scene/room.js';
import { createLights } from './scene/lights.js';
import { createCameraRig } from './scene/camera.js';
import { createPost } from './scene/post.js';
import { createJar } from './jar/jar.js';
import { createPhysicsWorld } from './physics/world.js';
import { createNotes } from './physics/notes.js';
import { createJournal } from './data/journal.js';
import { createDirector } from './director.js';

/** @type {Record<string, string>} */
const DEMO_MODULES = {
  room: './scene/room.js',
  light: './scene/lights.js',
  jar: './jar/jar.js',
  paper: './paper/sheet.js',
  physics: './physics/notes.js',
  journal: './ui/editor.js',
};

async function boot() {
  const flags = parseDebug();
  const canvas = /** @type {HTMLCanvasElement} */ (document.getElementById('stage'));
  const root = /** @type {HTMLElement} */ (document.getElementById('ui-root'));
  await document.fonts.ready;

  const { renderer } = createRenderer(canvas);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.05, 120);
  const bus = createBus();

  const post = createPost(renderer, scene, camera);
  const rig = createCameraRig(camera, canvas);
  const lights = await createLights(scene, renderer);
  const room = createRoom(scene, renderer);
  const jar = createJar();
  scene.add(jar.group);
  const physics = await createPhysicsWorld();
  const notes = createNotes({ physics, scene });
  const journal = createJournal({ dateKey: flags.dateKey, seed: flags.seed, bus });

  const ctx = { flags, renderer, scene, camera, bus, post, rig, lights, room, jar, physics, notes, journal, root, canvas };

  if (flags.module) {
    const path = DEMO_MODULES[flags.module];
    if (path) {
      const mod = await import(/* @vite-ignore */ path);
      if (typeof mod.demo === 'function') {
        await mod.demo(ctx);
      } else {
        root.innerHTML = `<div class="debug-badge">Module demo pending: ${flags.module}</div>`;
      }
      startLoop(ctx, post, room, rig);
      return;
    }
  }

  const director = createDirector(ctx);
  await director.start();
  startLoop(ctx, post, room, rig);

  if (flags.debug) {
    const badge = document.createElement('div');
    badge.className = 'debug-badge';
    badge.textContent = `BOOT · ?debug`;
    document.body.appendChild(badge);
    bus.on('state:change', (s) => { badge.textContent = `${s} · ?debug`; });
    const { default: GUI } = await import('lil-gui');
    const gui = new GUI({ title: 'Memory Jar · debug' });
    gui.add({ state: () => director.state?.get?.() ?? 'BOOT' }, 'state').name('state').listen().disable();
    window.__memoryJar = { ...ctx, director, gui };
  } else {
    window.__memoryJar = { ...ctx, director };
  }
}

/** @param {any} ctx */
function startLoop(ctx, post, room, rig) {
  const clock = new THREE.Clock();
  let running = false;

  function frame() {
    if (!running) return;
    requestAnimationFrame(frame);
    const dt = Math.min(clock.getDelta(), 1 / 20);
    room.update?.(dt);
    rig.breathe?.(dt);
    ctx.notes?.update?.(dt);
    post.render(dt);
  }

  function syncVisibility() {
    if (document.hidden) {
      running = false;
    } else if (!running) {
      running = true;
      clock.getDelta();
      frame();
    }
  }

  document.addEventListener('visibilitychange', syncVisibility);
  window.addEventListener('resize', () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    ctx.camera.aspect = w / h;
    ctx.camera.updateProjectionMatrix();
    ctx.renderer.setSize(w, h);
    post.resize?.(w, h);
    rig.resize?.(w, h);
  });
  syncVisibility();
}

boot().catch((err) => {
  console.error('[memory-jar] boot failed', err);
  const root = document.getElementById('ui-root');
  if (root) root.innerHTML = `<div class="debug-badge">Boot error: ${String(err?.message ?? err)}</div>`;
});
