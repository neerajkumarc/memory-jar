# Asset strategy notes (cache headers / versioning)

Notes for repeat visits and HTTP caching of the static assets.

- Vite hashes JS/CSS bundles (`dist/assets/index-<hash>.js`), so those are immutable
  and can be cached with `Cache-Control: public, max-age=31536000, immutable`.
- Files under `public/` (fonts, HDR, sounds, textures, models, poster) keep their
  original filenames; they are content-stable, so the same long-cache rule applies.
- `index.html` must stay revalidated (`Cache-Control: no-cache` or `max-age=0, must-revalidate`)
  because it references the (hashed) bundle names.
- The Rapier WASM/JS chunk (`dist/assets/rapier-*.js`) is loaded via dynamic
  `import()`, so it is only fetched after boot; cache it like the other assets.
- KTX2/Basis transcoder files were removed: no texture in the project uses KTX2Loader.

Recommended server header set:

```http
Cache-Control: public, max-age=31536000, immutable   # /assets/*, /dist/assets/*
Cache-Control: no-cache                                  # / (index.html)
```
