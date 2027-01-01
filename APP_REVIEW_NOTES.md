# App Review Notes — Memory Jar

Thank you for reviewing Memory Jar. No account or login is required. All data is stored locally on the device and the app works completely offline.

## Features to Test

1. **Core 3D Scene & Daily Note (Offline)**
   - Launch the app to see the 3D desk and glass jar (bundled offline—no network needed).
   - Tap **Write today's note**, type text, optionally tap the photo icon, drag/resize the photo on the paper, and tap **Fold it away** to drop it into the jar.
   - Tap **Take one out** to retrieve a saved note.

2. **Daily Reminder (Optional, Local Notification)**
   - Open **Settings** (gear icon) → toggle **Daily reminder** ON.
   - The app requests notification permission only when enabled.
   - Choose a reminder time. Notifications never contain note content—only the generic message: *"A quiet moment for today's note."*
   - Tapping the notification opens "Write today's note".

3. **App Lock (Optional, Biometric / Passcode Screen Lock)**
   - Open **Settings** → toggle **App lock** ON.
   - The app verifies Face ID / Touch ID / fingerprint (with device passcode fallback).
   - Force-close or background the app for ~30 seconds and return: an opaque privacy shield hides the scene until unlocked.
   - Note: This is explicitly described to users as a **screen lock**, not database encryption.

4. **Haptics**
   - A light haptic tap plays on buttons/icons and 3D interactions such as opening the jar, taking a note out, or dropping one in. Haptics are on by default with no toggle.

5. **Backup Export / Share & Import**
   - Open **Settings** → **Export backup**: generates a `.zip` archive (`data.json` + `images/`) and opens the native system share sheet.
   - Open **Settings** → **Import backup**: accepts `.zip` (v2) or legacy `.json` (v1), validates the full archive before writing, and prompts whether to skip or replace duplicate IDs.

6. **Privacy Policy**
   - Accessible inside **Settings** → **Privacy Policy** on both web and mobile.
