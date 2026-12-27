# Store Release Guide — Memory Jar (Capacitor 9)

This guide covers everything the owner needs to do once **App Name** and **App ID** (e.g., `com.yourname.memoryjar`) are decided.

## Prerequisites

- **Node.js**: 24+ (currently `v26.13.0`)
- **iOS**: macOS with Xcode (currently `27.2`), iOS **16+** deployment target, **Swift Package Manager (SPM)** (no CocoaPods)
- **Android**: Android Studio / **OpenJDK 21+** (Capacitor 9 requires Java 21; e.g. Android Studio's bundled JBR at `/Applications/Android Studio.app/Contents/jbr/Contents/Home`), `ANDROID_HOME` configured, Android **API 26+** (`minSdkVersion = 26`)

## 1. Initialize Capacitor 9 Projects

Create `capacitor.config.json` (do **not** set `server.url` to a live website in release builds):

```json
{
  "appId": "com.yourname.memoryjar",
  "appName": "Memory Jar",
  "webDir": "dist",
  "bundledWebRuntime": false
}
```

Then build and add native platforms:

```bash
npm run build
npx cap add ios --packagemanager SPM
npx cap add android
npm run build:mobile
```

## 2. iOS Configuration

1. Open Xcode: `npx cap open ios`
2. Set minimum deployment target to **iOS 16.0**.
3. In `ios/App/App/Info.plist`, add:
   ```xml
   <key>NSFaceIDUsageDescription</key>
   <string>Use Face ID to unlock Memory Jar and keep your notes private on this device.</string>
   ```
4. Copy [native-templates/PrivacyInfo.xcprivacy](native-templates/PrivacyInfo.xcprivacy) into `ios/App/App/PrivacyInfo.xcprivacy` and add it to the `App` target in Xcode.
5. Add app icons (`1024×1024`) and splash screen assets to `Assets.xcassets`.
6. Select your Apple Developer Team under **Signing & Capabilities**.

## 3. Android Configuration

1. Open Android Studio: `npx cap open android`
2. Verify `android/variables.gradle` sets `minSdkVersion = 26` (or higher).
3. Add app icons and splash screen assets.
4. Check `android/app/proguard-rules.pro` and test a **release build with R8 minification enabled**, as R8 can strip plugin classes (especially `@capacitor-community/sqlite` and `@aparajita/capacitor-biometric-auth`).
   - Run debug build first: `./gradlew assembleDebug`
   - Run release bundle: `./gradlew bundleRelease`
   - Install and smoke-test the release build on a physical Android device before uploading.

## 4. Release Verification Script

Before every store upload, run:

```bash
npm run build
npm run check:release
npm run test:backup
npm run test:storage
```

Confirm:
- `perfOverlay` / `mj-perf-overlay` is NOT present in `dist/`.
- No external `http://` / `https://` runtime fetches exist in `dist/`.
- `server.url` is NOT set in `capacitor.config.*`.

## 5. Archiving & Uploading

### iOS (App Store Connect)
1. In Xcode, select **Any iOS Device (arm64)**.
2. **Product → Archive**.
3. In Organizer, click **Distribute App → App Store Connect → Upload**.
4. Paste [APP_REVIEW_NOTES.md](APP_REVIEW_NOTES.md) into App Review Information and link your hosted privacy policy ([PRIVACY_POLICY.md](PRIVACY_POLICY.md)).

### Android (Google Play Console)
1. Generate or select your upload keystore (keep it backed up securely—never commit keys to Git).
2. In Android Studio: **Build → Generate Signed Bundle / APK → Android App Bundle (`.aab`)**.
3. Upload the `.aab` to Internal Testing first, verify on a real device, then promote to Production.

## 6. Real-Device Acceptance Checklist (Human Test Required)

- [ ] Web works in current Chrome, Safari, and Firefox; existing memories appear.
- [ ] Backup `.zip` exported from web imports into iOS and Android with every image in the exact right position, rotation, and stacking order.
- [ ] Notes and photos survive force-closing and updating the app.
- [ ] App works fully in **airplane mode** (everything except sharing to online services).
- [ ] Daily reminder fires at the chosen time, contains no note text, and tapping opens "Write today's note".
- [ ] App lock works with Face ID / Touch ID / fingerprint + passcode fallback, hides content in the app switcher, and does not loop.
- [ ] Haptics play a light tap on note drop/take-out and respect the off switch.
- [ ] Export opens the native share sheet and import opens the file picker.
- [ ] **10 minutes of real-phone use** stays comfortably cool and smooth.
- [ ] Release builds (including Android R8) run cleanly on both platforms.
