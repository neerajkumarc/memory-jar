# Memory Jar — Phase 0 Audit & Baseline

Date: 2026-12-27

## 1. Environment & Build

- **Tooling**: Node `v26.13.0` (meets Capacitor 9 Node 24+), npm `11.20.0`, Xcode `27.2` (27B52), CocoaPods `1.16.2` (target is SPM), OpenJDK `17.0.20`, `ANDROID_HOME=/Users/neerajkumar/Library/Android/sdk`, global `gradle` missing, Python PIL `12.2.0`, Playwright `1.58.2` (devDep), Chrome & Safari installed.
- **Test runner**: No unit test runner or `test` script in `package.json` (`dev`, `build`, `preview` only).
- **Build**: `npm run build` passes in ~180–314 ms (no `vite.config.*`).
  - `dist/` total: **15 MB**
  - JS chunks: `rapier-Rw331lHh.js` **4.1 MB** (1.67 MB gzip), `index-*.js` **982 KB** (297.5 KB gzip), `lil-gui.esm-*.js` **30 KB** (7.9 KB gzip)
  - CSS/HTML: `index-*.css` **20 KB** (5.4 KB gzip), `index.html` **634 B**
  - Largest public assets: `sound/bg_music.mp3` (1.5 MB), `hdri/lebombo_1k.hdr` (1.4 MB), `twine/*_1k.jpg` (~2.9 MB), `wood/light_oak_*_1k.jpg` (~2.4 MB), `env/outdoor_golden_hour.jpg` (911 KB), `models/potted_plant_02/` (~683 KB), `paper/*` (~257 KB), `fonts/*` (~110 KB)
  - Build warnings: chunks >500 kB and 3 `INEFFECTIVE_DYNAMIC_IMPORT` warnings (`reader.js`, `hud.js`, `sound.js` dynamically imported by `editor.js` but statically imported by `animation.js`).

## 2. Render Pipeline & Performance Audit

- **Render loop** (`src/main.js`, `src/animation.js`): Single adaptive `requestAnimationFrame` + `setTimeout` loop (`dt` clamped to `0.08s`). **0 fps** when `document.hidden`, when `!activeAnim && (WRITING || READING)`, or idle under `prefers-reduced-motion`. **~18 fps** idle (`IDLE_FRAME_MS = 56`), **~30 fps** active on `low`, up to **60 fps** active on `med`/`high` (1200 ms activity window). Dynamic resolution scaling `[0.65, 1.0]`. Rapier physics lazy-loaded, fixed `1/60s` (`substeps: 2`, `maxSubsteps: 6`).
- **Renderer** (`src/renderer.js`): `antialias: false`, `SRGBColorSpace`, `NeutralToneMapping` (`exposure: 0.88`), DPR cap `low: 1.0` / `med: 1.5` / `high: 2.0` (initial `1.25` mobile / `1.5` desktop). `shadowMap.enabled = true`, `PCFShadowMap`, `autoUpdate = false` (baked on demand). `webglcontextlost`/`restored` handled in `src/main.js`.
- **Lights & shadows** (`src/lighting.js`): **7 real-time light objects** + HDRI PMREM (`lebombo_1k.hdr`): `goldenHourKey` (`DirectionalLight`, `1024×1024` shadow, `512×512` on `low`), `skyOakFill` (`HemisphereLight`), `windowGlowFill`, `frontBounceFill`, `jarRimLight` (`DirectionalLight`), `lanternPointLight` (`PointLight`), and 2 `SpotLight`s with procedural `512×512` `latticeMap`.
- **Materials & post-processing** (`src/jar.js`, `src/post-processing.js`): Jar glass uses `transmission: 1.0` on `med`/`high` (2× render pass) and swaps to cheap transparent + LOD meshes on `low`. `EffectComposer` (`HalfFloatType`, `samples: 0`): `RenderPass`, quarter-res `UnrealBloomPass`, `OutputPass`, `WarmGradeVignetteShader`, `SMAAPass`. `low` skips `EffectComposer` completely.
- **Geometry, instancing, particles, audio**:
  - Notes: `InstancedMesh`, `MAX_VISIBLE = 120` opaque `BoxGeometry` (`96 tris/note`).
  - Particles: GPU `sunbeamDustMotes` (`THREE.Points`), `64` high / `32` med / `16` low.
  - Static meshes already merged in `src/environment.js`.
  - Audio (`src/ui/sound.js`): `bg_music.mp3` (1.5 MB) + 9 SFX MP3s (2.3–10 KB), pauses on `visibilitychange` when hidden, mute stored in `localStorage['memory-jar:muted']`.

## 3. Data, Storage, Image Layout & Backup Audit

- **IndexedDB** (`src/data/db.js`, `idb`): DB `'memory-jar'` (`'memory-jar-seed'` when `?seed=N`), version `1`. Stores: `entries` (`keyPath: 'id'`, index `dateKey`) and `meta` (`keyPath: 'key'`).
- **Settings**: Direct `localStorage` in `src/ui/sound.js` (mute) and `src/main.js` (quality: `auto`/`high`/`low`).
- **Image layout flow**:
  - Already **relative (0..1)** to A5 `.mj-page` (`1480×2100`), center-anchored via `--px`, `--py`, `--pw`, `--tilt`.
  - Preserved fields: `x, y, scale, rot` (plus blob `width, height` pixel dimensions).
  - **Missing**: no explicit `z` (stacking order is implicit array index order); no `id` or `mime` on photo objects; `contracts.js` JSDoc omits `x, y, scale, rot`.
  - `src/paper/pageTexture.js` honors `x, y, scale, rot` (slices to 8 photos; falls back to grid if missing). `src/paper/sheet.js` just binds the canvas texture.
- **Export / Import gaps** (`src/data/journal.js`):
  - Single JSON file with base64 `dataUrl` photos (no `.zip`, no `images/` folder, no `settings`, no zip library in `package.json`).
  - Numeric validation missing for `x, y, scale, rot, width, height`, and `rest` arrays.
  - Duplicate IDs silently overwrite (`store.put`); no skip vs replace prompt.
- **Mobile UI gaps**:
  - On `max-width: 767px`, `ui.css` turns `.mj-photos-layer` into a horizontal strip and hides `.mj-tape` / `.mj-photo-resize` — users cannot drag/resize photos by touch on phones.
  - Touch targets < 44px on calendar nav (`32×32`), photo remove/resize (`22×22` / `20×20`), mobile action bar (`38px`).
  - No `user-select: none` on `html, body` / `#stage`.
  - Android back button not yet handled.

## 4. Dev-Only Performance Overlay

- Added [src/core/perfOverlay.js](file:///Users/neerajkumar/coding/fun/memory-jar/src/core/perfOverlay.js), dynamically imported in [src/main.js](file:///Users/neerajkumar/coding/fun/memory-jar/src/main.js) only when `import.meta.env.DEV` is true.
- Shows FPS, avg frame time (ms), `renderer.info.render.calls`, `triangles`, and `memory.textures`, updated at most every `250ms` with zero per-frame allocations.
- Temporarily disables `renderer.info.autoReset` and resets per frame so multi-pass `EffectComposer` totals are accurate.
- Toggle with `Ctrl+Shift+P` / `Cmd+Shift+P`; disable with `?no-perf`. Verified completely stripped from production `dist/`.

## 5. Baseline Metrics (`scripts/perf-baseline.mjs`)

Recorded to `scripts/baseline-phase0.json` using Playwright + SwiftShader software WebGL2 (reference for before/after diffs, not real phone hardware).

| Scenario | Viewport | Load (ms) | Idle FPS | Avg Frame (ms) | Draw Calls | Triangles | Textures | Geometries | DB Notes | Visible Instanced | JS Heap (MB) |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `empty-desktop` | 1920x1080 | 14,891 | 3.9 | 259.5 | 121 | 125,338 | 62 | 55 | 0 | 0 | 22.03 |
| `empty-mobile` | 390x844 | 9,097 | 19.2 | 52.1 | 104 | 117,879 | 58 | 52 | 0 | 0 | 23.37 |
| `seed365-desktop` | 1920x1080 | 11,907 | 5.3 | 187.0 | 123 | 148,378 | 62 | 55 | 365 | 120 | 31.57 |
| `seed365-mobile` | 390x844 | 11,507 | 12.3 | 81.6 | 106 | 140,919 | 58 | 52 | 365 | 120 | 28.04 |
| `seed365-mobile-low` | 390x844 (`?tier=low`) | 5,891 | 19.0 | 52.7 | 51 | 71,260 | 44 | 51 | 365 | 120 | 29.75 |

## 6. Prioritized Plan (Phases 1–7)

1. **Phase 1 (Import/Export)**: Add `.zip` backup (`fflate` or similar) with `data.json` (`schemaVersion`) + `images/` + settings + explicit `z` order, strict validation, transactional import, duplicate ID prompt, keep legacy JSON import, and automated round-trip tests.
2. **Phase 2 (Storage Layer)**: Unify storage behind one interface (web IndexedDB preserving DB name; native `@capacitor-community/sqlite` v9 + `@capacitor/filesystem` + `@capacitor/preferences`), numbered migrations, relative paths, file cleanup on delete.
3. **Phase 3 (Performance)**: Default mobile to cheap glass / no bloom or tune `Auto` tier so mobile stays `<100` draw calls; compress textures (KTX2 or resized twine/wood JPGs) and audit 7 real-time lights; re-measure with `scripts/perf-baseline.mjs`.
4. **Phase 4 (Mobile Layout & Interaction)**: Restore touch drag/resize on mobile (no flat horizontal strip), bump touch targets to >=44px, add `user-select: none` on scene, Android back button handling, portrait camera framing.
5. **Phase 5 (Capacitor 9 Setup)**: Install Capacitor 9 (SPM for iOS 16+, Android API 26+), `build:mobile` script, icons/splash/status bar, confirm app name & ID with owner.
6. **Phase 6 (Native Features)**: Daily reminder (`@capacitor/local-notifications`), biometric app lock (`@aparajita/capacitor-biometric-auth`), haptics, share/file picker.
7. **Phase 7 (Store Readiness)**: Privacy policy matching actual behavior, iOS privacy manifest & permission strings, remove debug tools from release, App Review notes & signing guide.
