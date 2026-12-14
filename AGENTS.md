This is an Expo/React Native mobile application. Prioritize mobile-first patterns, performance, and cross-platform compatibility.

## Expo has changed — do not trust your training data

Expo ships breaking changes every SDK release. APIs you remember are likely renamed, moved, or removed. Before writing any code that touches an Expo, EAS, or React Native API:

1. Read the major version of the `expo` package in `package.json`.
2. Fetch the matching versioned docs: `https://docs.expo.dev/versions/v<major>.0.0/`
3. For anything else, fetch https://docs.expo.dev/llms.txt — an index of all Expo docs with corrections to common LLM misconceptions. Follow its links to the specific page you need; never answer from memory.

## Commands

Use `bunx` instead of `npx` if the project uses bun (`bun.lock` present).

```bash
npx expo install <package>  # ALWAYS use instead of npm/yarn/pnpm/bun add — resolves SDK-compatible versions
npx expo start              # start the dev server
npx expo lint               # lint
npx tsc --noEmit            # typecheck
npm test                    # unit tests (Jest)
npx expo-doctor             # diagnose dependency and config issues
npx expo install --fix      # fix incompatible package versions
```

Run lint, typecheck and `npm test` before declaring any task done.

### Unit tests

Tests live in `__tests__` folders next to the code (`src/lib/__tests__/`), never in `src/app/`, where every file is a route. In tests, `expo-sqlite` is replaced by `test/sqlite-node.ts`, an in-memory database on Node's built-in SQLite, so tests run the app's real migrations, seed data and queries: call `freshDb()` from `test/helpers.ts` in `beforeEach`, and use `logWorkout()` to write finished workouts. Add a test when changing the logic in `src/lib/` (database, stats, import, Sheets rows). Modules that need native code (notifications, `timer.ts`, `workoutLive.ts`) are not covered.

## Navigation & Routing

- Use **Expo Router** for all navigation. Routes live in `src/app/` — every file there is a screen, `_layout.tsx` files define navigators. Keep non-route code (components, hooks, utils) outside `src/app/`.
- Import `Link`, `router`, and `useLocalSearchParams` from `expo-router`.
- Docs: https://docs.expo.dev/router/introduction.md

## Building with EAS

Use EAS to build, sign, and submit the app in the cloud (`eas build`, `eas submit`) and to ship over-the-air updates (`eas update`) — no local Xcode or Android Studio required. Run EAS CLI as `bunx eas-cli <command>` in Bun projects, or `npx eas-cli@latest <command>` otherwise; substitute that for bare `eas` in docs examples.
Docs: https://docs.expo.dev/eas/index.md

## Rules

- If `ios/` and `android/` directories do not exist, they are generated (Continuous Native Generation). Never create or edit them by hand — configure native behavior in `app.json` and config plugins.
- Expo Go only includes its bundled native modules. After adding a library with native code, the app needs a development build: `npx expo run:ios|android` locally, or `eas build --profile development`.
- Prefer recommended Expo modules over third-party libraries, and check your available skills before adding dependencies. Docs: https://docs.expo.dev/versions/latest/index.md

## Building the APK on this PC (Windows)

The app reaches the phone as a local release APK (`assembleRelease` + `adb install -r`), not Expo Go or EAS.

The native libraries (Reanimated, Skia) generate paths longer than 260 characters. Windows long paths are enabled, but the default CMake 3.22.1 in the Android SDK ships ninja 1.10, which cannot handle them: the build fails after ~6 minutes in `buildCMakeRelWithDebInfo` with `ninja: error: mkdir(...): No such file or directory`. Use CMake 3.31.6 (ninja 1.12), which is installed. **Before every build**, especially right after `npx expo prebuild --clean` (it deletes `android/local.properties`), write `android/local.properties` with forward slashes (backslashes need escaping in this file):

```properties
sdk.dir=C:/Users/edogr/AppData/Local/Android/Sdk
cmake.dir=C:/Users/edogr/AppData/Local/Android/Sdk/cmake/3.31.6
```

Then build for the phone's CPU only (it is `arm64-v8a`). Without the flag the C++ of every native library is compiled four times, once per Android CPU type (`armeabi-v7a`, `arm64-v8a`, `x86`, `x86_64`), which is most of the build time:

```bash
cd android && ./gradlew assembleRelease -PreactNativeArchitectures=arm64-v8a   # run in the background
adb install -r app/build/outputs/apk/release/app-release.apk
```

### Keeping builds short

1. **Do not rebuild for JavaScript-only changes.** Screens, styles and texts are JavaScript; only native dependencies, `app.json`, icons and permissions need a new APK. Use the development build instead:
   - The **debug** variant is the dev build: a separate app, "Diario Palestra Dev" (`com.gymtracker.app.dev`), made by `plugins/with-dev-variant.js`. It installs next to the real app and has its own, empty database. The **release** variant is the real app, unchanged (expo-dev-client is disabled in release builds).
   - Build it only when native code changed: `./gradlew assembleDebug -PreactNativeArchitectures=arm64-v8a`, then `adb install -r app/build/outputs/apk/debug/app-debug.apk`.
   - For JS changes: start Metro (`preview_start` with name `metro`, i.e. `npx expo start`), run `adb reverse tcp:8081 tcp:8081`, and open the dev app; it loads the JS from Metro and reloads on save.
   - Ship to the real app only when the user wants the change for the gym, and for JS-only changes with EAS Update, not a new APK (see "Shipping updates" below).
2. **Always pass `-PreactNativeArchitectures=arm64-v8a`** (see above). Do not edit `reactNativeArchitectures` in `android/gradle.properties`: that folder is generated.
3. **Avoid `prebuild --clean` unless it is needed.** It deletes `android/` with its Gradle and CMake caches (and `local.properties`), so the next build starts from zero; builds on an existing `android/` reuse earlier work and are much faster. Run plain `npx expo prebuild --platform android` when `app.json`, icons or a newly added native dependency changed; use `--clean` only after removing a native dependency or when the generated project looks stale. Do not leave a shell sitting inside `android/` when running either (the folder gets locked: `EBUSY`), and run `./gradlew --stop` first.
4. **Gradle uses all 16 CPU threads by default**, so the PC is at 100% during a build. If the user is working on the PC meanwhile, add `--max-workers=8`: a bit slower, but the PC stays usable.

The release build is signed with `android/app/debug.keystore` from the Expo template. It must stay the same, or `adb install -r` fails and the app would have to be uninstalled (losing its data). Back it up before `prebuild --clean` and compare afterwards.

Note: `npx expo prebuild --platform android` may still clear and regenerate `android/` (it did when `expo-updates` was added), so check the keystore after any prebuild, not only `--clean`.

## Shipping updates (EAS Update)

The release APK contains `expo-updates`, linked to the EAS project `@ilgranzs-team/gym-tracker` (owner and `updates.url` in `app.json`). It asks the `production` channel (`updates.requestHeaders` in `app.json`) for new JavaScript at every launch, downloads it in the background and runs it from the next start. The database on the phone is not touched by an update.

- **JS-only change** (screens, styles, texts, logic): publish an update, no APK:
  ```bash
  npx eas-cli@latest update --channel production --environment production --message "<what changed>"
  ```
  In PowerShell use `npx.cmd`: script execution is disabled, so `npx` (npx.ps1) fails. On the phone, close and reopen the app twice: the first start downloads the update, the second runs it.
- **Native change** (a new native dependency, native settings in `app.json`, icons, permissions, an SDK upgrade): raise `expo.version` and `android.versionCode` in `app.json`, then build and install a new release APK. `runtimeVersion` uses the `appVersion` policy, so the version keeps updates for the new native code away from older APKs. Never publish an update that needs native code the installed APK does not have.
- The debug variant (the dev build) loads its JS from Metro and ignores updates.
- Logging in to Expo (`eas login`) is the user's step; check with `npx eas-cli@latest whoami`.
