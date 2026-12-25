# Memory Jar

A calm 3D journal. Each day you get one sheet of paper, write on it, attach up to three photos, and fold it away into a glass jar. Later you can take one note out at random.

## Run

```sh
npm install
npm run dev
```

Open the printed local URL. `package-lock.json` is committed.

```sh
npm run build
npm run preview
```

## Debug flags

- `?debug` — lil-gui tuning panel and live state badge.
- `?seed=60` — populate a separate fake database with 60 sealed notes (never touches your real notes).
- `?date=YYYY-MM-DD` — override the local calendar date (e.g. tomorrow for a fresh page).
- `?module=paper` (also `room`, `light`, `jar`, `physics`, `journal`) — run one module in isolation.

## Storage

Notes and photos live only in IndexedDB on this device. There are no accounts, servers or analytics. Use the settings menu to export a backup file and import it into another browser profile.
