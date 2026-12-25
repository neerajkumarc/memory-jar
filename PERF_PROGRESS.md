# Memory Jar Performance Optimization Progress

Last updated: 2026-12-25
Status: **All core groups (1–5) complete & visually verified on Apple M4 Metal. Committed checkpoint ready.**

## Targets Status
| Target | Baseline | Final | Status |
|---|---|---|---|
| Triangles (`1920×1080` high / med / low) | 298,114 | **133,018 / 133,015 / 67,308** | **MET on all tiers (< 150k)** |
| Triangles (`390×844` high / med / low) | 290,631 | **125,514 / 125,511 / 63,556** | **MET on all tiers (< 150k)** |
| Draw calls (`1920×1080` high / med / low) | 151 | **123 / 120 / 58** | **MET on low (< 100)**; high/med pay 2× for transmission pass |
| Draw calls (`390×844` high / med / low) | 126 | **107 / 104 / 50** | **MET on low (< 100)** |
| `dist/` size (raw / gzip / files) | 30.49 MB / 23.38 MB / 49 | **19.18 MiB / 15.15 MiB / 32** | **-37% raw / -35% gzip** |
| Main JS chunk (`index-*.js`, raw / gzip) | 5,378 KB / 1,986 KB | **992 KB / 294 KB** | **-81.6% raw / -85.2% gzip** (Rapier split to lazy chunk) |
| GPU frame time (M4 Metal `1920×1080`) | 17.78 ms (p95 33.35) | **14.52 high / 13.05 med / 5.84 low** | **MET (< 16.6 ms = 60 fps)** |
| GPU frame time (M4 Metal `390×844`) | 13.46 ms (p95 18.84) | **10.33 high / 9.41 med / 2.06 low** | **6.5× faster on low** |
| 50-cycle `?demo=20` leak test | — | **18.68 → 18.68 MB, 55/62/56 → 55/62/56, IDB: 0** | **MET (zero leak)** |
| Real low-end Android phone | — | Not connected (`adb devices -l` empty) | Needs real device check |

## Environment / Tooling Caveats
- Three.js `0.187.0`, Vite `8.4.6`, `@dimforge/rapier3d-compat` `0.21.0`, Playwright `1.58.2`
- **No real Android phone connected** (`adb devices -l` empty). Tests ran on Apple M4 Metal and SwiftShader.
- `lighthouse`, `stats-gl`, `Spector.js` not installed locally.

---

## Completed Groups

### [x] Group 1 — Asset cleanup, GLTF strip & PCFShadowMap (`127312b`)
- `src/renderer.js`: `PCFSoftShadowMap` → `PCFShadowMap`.
- `src/environment.js`: removed unused `polaroid_lake.jpg` fetch; reused `oakDiff.clone()` for `drawerDiff`.
- `public/assets/models/potted_plant_02/potted_plant_02_1k.gltf` & `.bin`: stripped unused `pot` & `dirt` (**1.85 MB → 299 KB, -59,114 invisible tris**).
- Deleted unused `public/assets/` files (`lebombo_2k.hdr`, `polaroid_*.jpg`, `linen/*`, `wood_table_worn_*`, `room_tone.wav`, pot JPGs).

### [x] Group 2 — Runtime & GPU invisible fixes (`3338988` + cleanup)
- `src/animation.js` & `src/main.js`: stopped 60 fps loop & shadow re-bakes during `READING` (`post.render` calls over 600 ms: **~36 → 0**); stopped `idleTimer` while paused; added `webglcontextlost`/`webglcontextrestored`; disposed cloned `packet.material`; reused `hoverNdc` + throttled raycasts (45 ms); guarded `resize()` in `inPaperView`.
- `src/renderer.js`: `antialias: false` under `EffectComposer`.
- `src/post-processing.js`: skip allocating `GTAOPass`/`BokehPass` unless `?debug`.
- `src/ui/sound.js`: pause ambient MP3 on `visibilitychange`; pooled/capped cloned `<audio>` SFX nodes.
- `src/paper/pageTexture.js`: ping-pong pool of 2 backing `1480×2100` canvases (fixes both allocation churn and `idleSheet`/`animSheet` collision).
- `src/lighting.js`: kept lantern lights `visible = true` when intensity is 0 (reverted dynamic `visible = false` toggle so clicking the lantern never forces shader recompilation).
- `src/environment.js` & `src/notes.js` & `src/physics/packetTextures.js`: added full texture disposal (`disposePacketMaps()` + GLTF leaf textures).
- Deleted 11 unreachable legacy `src/` files (~179 KB) and removed temporary `_final.mjs`.

### [x] Group 3 — Quality tiers & low-tier substitutes
- `src/core/debug.js`: `?tier=low|medium|high`.
- `src/main.js`: tier selection (`?tier` > `localStorage['memory-jar:quality']` > heuristic), `data-tier`, 30 fps cap on `low`, dynamic resolution hysteresis.
- `src/renderer.js`: DPR caps (`2.0 / 1.5 / 1.0`) + `setDynamicScale()`.
- `src/post-processing.js`: `low` skips `EffectComposer` completely.
- `src/jar.js`: upgraded `low` transparent Fresnel/envMap/clearcoat/premultipliedAlpha glass lookalike.
- `src/animation.js`: `dust.setQuality(level)` (`64 / 32 / 16` via `setDrawRange`).
- `src/ui/hud.js`: `Quality: Auto / High / Battery saver` setting.
- `src/ui/ui.css`: `html[data-tier="low"]` disables `backdrop-filter`, keeps light frosted `.mj-icon-btn` contrast, adds CSS vignette substitute.

### [x] Group 4 — Loading, bundle splitting, note geometry & static mesh merging
- `index.html` & `src/style.css`: immediate `#poster` cross-fade + removed `font-display: block`.
- `src/main.js`: removed `await document.fonts.ready`; parallelized `createLighting` + `createPhysicsWorld` via `Promise.all`; gated reveal on `renderer.compileAsync(scene, camera)`; removed 4.5 s fallback timeout.
- `src/physics.js`: lazy `await import('@dimforge/rapier3d-compat')` (**4.33 MB raw / 1.67 MB gzip split out of `index.js`**).
- `src/renderer.js`: removed unused `KTX2Loader` & deleted `public/basis/` (**-1.17 MB duplicated transcoder**).
- `src/notes.js`: folded note geometry `BoxGeometry(w,t,d, 10,4,10)` → `(w,t,d, 4,1,4)` (**720 → 96 tris/note, -86.7%**) + exact `instancedMesh.count` (only active slots drawn).
- `src/environment.js`: merged static same-material meshes via `mergeStaticGeos` (window frame 6→1, walls 2→1, drawer seams 2→1, pencil ferrule+rings 4→1, book covers 6→2, lantern rings 2→1).
- `ASSET_STRATEGY.md`: cache header / versioning strategy documented.

### [x] Group 5 — Verification (complete except real Android phone)
Side-by-side screenshots (`d577a9a9-95a5-4b5c-89a4-9e167de503ff`):
- `final-high-1920x1080.png`, `final-medium-1920x1080.png`, `final-low-1920x1080.png`
- `final-high-390x844.png`, `final-medium-390x844.png`, `final-low-390x844.png`
- 50-cycle `?demo=20` leak test: **0.00 MB heap / 0 geom / 0 tex / 0 program delta; IndexedDB untouched**.

## Optional Future Polish (not blocking)
- [ ] Real 3–4 GB Android phone test via `adb` (confirm 30 fps on real low-end GPU).
- [ ] Startup GPU micro-benchmark before `WebGLRenderer` creation.
- [ ] Half-size textures on `low` tier (or KTX2 encoding if `toktx`/`ktx2` tools are added later).
- [ ] Replace `#poster` window photo with a pre-rendered still of the finished jar scene (~40–80 KB WebP).
- [ ] Non-essential texture/audio lazy loading & `dt` clamping consistency pass.
- [ ] Further static merging / lower-poly leaves if wanting `< 100` draw calls on `high`/`medium` too (currently 123/120 at 1920×1080 and 107/104 at 390×844 due to 2× glass transmission pass).
