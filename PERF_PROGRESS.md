# Memory Jar Performance Optimization Progress

Last updated: 2026-12-25
Status: **Groups 1 & 2 (core) complete & visually verified. Next up: Group 2 remaining (minor items) or Group 3 (Quality tiers).**

## Targets
- Low-end (3–4 GB Android / old laptop iGPU): steady 30 fps (including interactions)
- Mid-range and up: 60 fps
- Still preview ≤ 1.5 s, usable app ≤ 5 s on typical 4G
- Initial download < 5 MB, < 100 draw calls, < 150k triangles
- Memory flat across 50 "Take one out" cycles (`?demo=20`, no IndexedDB writes)
- Look, UX, animations, features, storage format, daily limit, sound, settings unchanged on capable devices

## Environment / Tooling Caveats
- Three.js `0.187.0`, Vite `8.4.6`, `@dimforge/rapier3d-compat` `0.21.0`, Playwright `1.58.2`
- **No real Android phone connected** (`adb devices -l` empty). Tests ran on Apple M4 Metal and SwiftShader.
- `lighthouse`, `stats-gl`, `Spector.js` not installed locally.
- Note: When calling `page.screenshot()` after inspecting `renderer.info`, take the screenshot *before* any manual `post.render()` call inside `page.evaluate()` (drawing buffer isn't preserved).

## Baseline (Before Any Changes)
- `dist/`: **49 files**, **30.49 MB raw** (31,974,916 B) / **23.38 MB gzip** (24,512,853 B)
- Startup (`?demo=40`, gzip wire / decoded): **25 reqs**, **11.71 MB** / **16.08 MB**
- `1920×1080 DPR1 (high)`: **151 calls / 298,114 tris** (19 passes), w/ shadow update **186 / 433,234**; 67 geoms / 63 tex / 40 programs
- `390×844 DPR1 (med)` & `DPR2 (capped 1.25)`: **126 calls / 290,631 tris** (16 passes), w/ shadow update **161 / 425,751**; 63 geoms / 59 tex / 35 programs
- **Apple M4 Metal** GPU timer avg / p95: **17.78 / 33.35 ms** (1920×1080), **13.46 / 18.84 ms** (390×844 DPR2)
- **SwiftShader** active drag: ~0.6–0.9 fps (1920×1080), 3.8 fps / 307.6 ms GPU (390×844 DPR1), 3.2 fps / 392.4 ms GPU (390×844 DPR2)
- Time to `IDLE` (Metal cold / warm): **7.04 s** / **1.04 s**
- Heap check (Metal 1920×1080, 1 reader cycle): 28.81 → 24.61 → 23.44 MB (**67/63 → 68/64 geoms/tex**)
- Reference screenshots (artifact dir `cc92f4f2-adfc-488e-ab55-68882508ec22`):
  - `baseline-metal-1920x1080-idle.png`, `baseline-metal-1920x1080-reader.png`, `baseline-metal-390x844-dpr2-idle.png`
  - `baseline-desktop-1920x1080-idle.png`, `baseline-mobile-390x844-dpr1-idle.png`, `baseline-mobile-390x844-dpr2-idle.png`
  - `baseline-desktop-1920x1080-drag.webm`

---

## Step-by-Step Checklist

### [x] Group 1 — Asset cleanup, GLTF strip & PCFShadowMap (invisible)
Changes made:
- `src/renderer.js:36`: switched removed `THREE.PCFSoftShadowMap` → `THREE.PCFShadowMap` (eliminated warning).
- `src/environment.js:665-667,1206`: stopped loading unused `/assets/env/polaroid_lake.jpg`.
- `src/environment.js:702`: reused `oakDiff.clone()` for `drawerDiff` instead of fetching `light_oak_diff_1k.jpg` twice.
- `public/assets/models/potted_plant_02/potted_plant_02_1k.gltf` & `.bin`: stripped unused `pot` & `dirt` nodes/meshes/bufferViews/textures (`potted_plant_02.bin` **1,852,244 → 299,288 B**, **-83.8%**, **-59,114 invisible tris**).
- Deleted unused `public/assets/` files (recoverable from git): `lebombo_2k.hdr`, `polaroid_lake.jpg`, `polaroid_sunset_friends.jpg`, `linen/*`, `wood_table_worn_*`, `room_tone.wav`, `potted_plant_02_pot_*.jpg`.

Measured before → after:
- `dist/` files: **49 → 35**
- `dist/` raw: **30.49 MB → 20.35 MiB (21,334,634 B)** (**-10.64 MB / -33.3%**)
- `dist/` gzip: **23.38 MB → 15.67 MiB (16,433,519 B)** (**-8.08 MB / -33.0%**)
- Startup requests (`?demo=40`): **25 → 21**
- Startup wire (gzip): **11.71 MB → 9.88 MiB (10,355,653 B)** (**-1.83 MB**)
- Startup decoded: **16.08 MB → 13.66 MiB (14,318,919 B)** (**-2.42 MB**)
- Textures / Programs: **63 / 40 → 62 / 37** (`calls: 151`, `tris: 298,114` unchanged as expected; visually verified identical)
- Screenshot: `/Users/neerajkumar/.gemini/antigravity/brain/d577a9a9-95a5-4b5c-89a4-9e167de503ff/group1-metal-1920x1080-idle.png`

---

### [x] Group 2 — Runtime & GPU invisible fixes (core done)
Changes made:
- `src/animation.js:922-928`: removed `jar.isLidOpen` from `isActive()`, added `needsShadowUpdate()` (`inSequence || notes.isActive?.() || sm.isTransitioning?.()`).
- `src/main.js:133-146`: stopped re-arming the 56 ms `idleTimer` during `WRITING`/`READING` pause (wakes on `state:change` / activity); only calls `requestShadowUpdate()` when `animation.needsShadowUpdate()` is true.
- `src/main.js`: added `webglcontextlost` / `webglcontextrestored` listeners (cleaned up on `pagehide`).
- `src/animation.js:724`: disposed cloned `packet.material` after `packet.removeFromParent()` (fixes 1 material leak per "Take one out").
- `src/animation.js:828`: reused `hoverNdc` (`Vector2`) and throttled `onPointerMove` raycasts to 45 ms.
- `src/animation.js`: guarded `resize()` so resizing during `WRITING`/`READING` does not snap camera back to hero pose.
- `src/renderer.js:18`: set `antialias: false` (redundant under `EffectComposer` + `SMAAPass`).
- `src/post-processing.js`: skip allocating full-res `GTAOPass` & `BokehPass` unless `?debug` is present.
- `src/ui/sound.js`: pause/resume ambient MP3 on `visibilitychange`.

Measured before → after (Apple M4 Metal, `?demo=40`):
- `READING` state `isActive` / `needsShadowUpdate`: **`true` / `true` (60 fps + shadow re-bake every frame) → `false` / `false`**
- `post.render()` calls over 600 ms in `READING`: **~36 → `0`**
- `calls: 151`, `tris: 298,114`, `geoms: 67`, `tex: 62`, `programs: 37` (unchanged in idle, visually verified).
- Screenshot: `/Users/neerajkumar/.gemini/antigravity/brain/d577a9a9-95a5-4b5c-89a4-9e167de503ff/group2-metal-1920x1080-idle.png`

Remaining optional Group 2 cleanup items (not yet done):
- [ ] `src/lighting.js:162-187`: set `visible = false` on lantern lights when intensity is 0 (check shader recompilation trade-off first).
- [ ] `src/paper/pageTexture.js:580`: reuse backing `1480×2100` canvas(es) (~12.4 MB RGBA per render).
- [ ] `src/environment.js:1195` & `src/notes.js:740`: dispose GLTF textures & cached `getPacketMaps()` textures on `dispose()`.
- [ ] `src/ui/sound.js:118`: pool/cap cloned `<audio>` SFX nodes.
- [ ] Consistent `dt` clamping across `main.js`/`lighting.js`/`jar.js`/`physics.js`.
- [ ] Delete 11 unreachable legacy files in `src/` (~179 KB) and dead helpers inside `src/environment.js` & `src/jar/textures.js`.

---

### [ ] Group 3 — Quality tiers & low-tier substitutes
- [ ] Startup micro-benchmark *before* creating `WebGLRenderer` (no `navigator.deviceMemory` reliance).
- [ ] Support `?tier=low|medium|high` URL flag and Settings `"Auto / High / Battery saver"` option.
- [ ] Tiers table: DPR cap (`2` / `1.5` / `1`), glass (full transmission / lower-res transmission / transparent Fresnel+envMap+premultipliedAlpha lookalike), shadows (on-demand / smaller map / baked), post (current / bloom+vignette / none w/ CSS vignette, glow sprite, pre-blurred bg), ambient fps (`60` / `30–60` / `30`), textures (full / full / half), dust (`full` / `half` / `quarter`).
- [ ] Dynamic resolution scaling from measured frame time with hysteresis in both directions.
- [ ] On `low`, replace `backdrop-filter: blur(...)` in `src/ui/ui.css` (9 rules, incl. `.mj-overlay` at line 341) with matching semi-transparent fills.
- [ ] Side-by-side screenshots of `low`, `medium`, `high`.

---

### [ ] Group 4 — Loading, bundle size, textures & draw-call reduction
- [ ] Show poster image immediately, cross-fade to live canvas.
- [ ] Remove boot stall `await document.fonts.ready` (`src/main.js:21`) / `font-display: block` (`src/style.css:6,13`); parallelize HDRI/environment/jar loads.
- [ ] Dynamic `import()` for `@dimforge/rapier3d-compat` (cuts **~5 MB raw / ~1.8 MB gzip** from initial `index.js`!) and non-essential audio/assets; keep dependent buttons in loading state until ready.
- [ ] Run `renderer.compileAsync(scene, camera)` and upload key textures before revealing scene (prevents first "Take one out" stutter).
- [ ] Decide on KTX2: either convert heavy active textures (`twine_*_1k.jpg` 3.0 MB, `light_oak_*_1k.jpg` 2.4 MB, `outdoor_golden_hour.jpg` 0.9 MB) to KTX2 and fix duplicate `dist/basis/`, **OR** remove unused `KTX2Loader` (`src/renderer.js:44-46`) + `public/basis/` (-1.17 MB in `dist/`).
- [ ] Reduce triangles (**298k → <150k**) and draw calls (**151 → <100**): check leaf clones (32k tris), jar lathe/tube segments, static mesh merging where materials match, pack ORM maps if worthwhile.
- [ ] Cache headers / versioned asset strategy notes for repeat visits.
- [ ] Clear safety `setTimeout(markLoaded, 4500)` (`src/main.js:34`) once loaded.

---

### [ ] Group 5 — Final Verification
- [ ] 50-cycle `?demo=20` automated memory leak test (heap, geometries, textures, programs flat; IndexedDB untouched; `localStorage['memory-jar:muted']` preserved).
- [ ] Verify every feature & animation works on `low`, `medium`, `high` ("Take one out", "Come back tomorrow", sound, settings).
- [ ] Final side-by-side screenshots (`390×844` & `1920×1080`) for all 3 tiers + before/after summary table.
- [ ] Real low-end Android phone test (or note exact blocker if no device available).
