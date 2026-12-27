# Privacy Policy — Memory Jar

Last updated: December 27, 2026

Memory Jar is designed to keep your personal memories private and on your own device.

## What Data Memory Jar Stores

Everything you create in Memory Jar stays **locally on your device**:

- **Notes & dates**: stored in IndexedDB in your browser (web) or a local SQLite database inside the app's private data directory (iOS and Android).
- **Photos you attach to notes**: stored locally alongside your note data in IndexedDB (web) or as image files inside the app's private data directory (iOS and Android).
- **App preferences**: small settings such as sound mute, graphics quality, daily reminder time, haptics toggle, and app lock toggle are stored in `localStorage` (web) or device preferences (iOS and Android).

## What Memory Jar Does Not Collect

- **No accounts or logins**
- **No servers or cloud sync**
- **No analytics, telemetry, or crash-reporting trackers**
- **No advertising or third-party tracking SDKs**
- **No network requests required to run the app** (fonts, 3D models, textures, and audio are bundled inside the app)

## Optional Native Features (iOS & Android)

- **Daily reminder**: Off by default. If you turn it on, the app requests local notification permission and schedules a daily reminder directly on your device. Notifications **never include note text or photos**—only a generic prompt ("A quiet moment for today's note.").
- **App lock (Face ID / Touch ID / fingerprint / device passcode)**: Off by default. Uses your device's built-in biometric/passcode prompt to hide the app when opening it or returning after 30 seconds in the background. **This is a screen lock only, not database encryption.**
- **Haptics**: Optional tactile feedback when dropping a note into the jar or taking one out. Does not collect or share any data.

## Backups & Sharing

Memory Jar includes user-initiated **Export** and **Import** using a `.zip` backup file (`data.json` + `images/`). On iOS and Android, tapping Export opens your device's system share sheet so you choose where to save or send the file. Memory Jar never uploads backups on its own.

## Deleting Your Data

You can delete individual notes or drafts inside the app. Uninstalling the app (or clearing browser site data on web) removes all locally stored notes, photos, and settings unless you saved a backup copy elsewhere.

## Contact

If you have questions about this privacy policy, please contact the app developer via the App Store or Google Play support link.
