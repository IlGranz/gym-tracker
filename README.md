# Gym Tracker

A personal workout tracker for Android, built with Expo / React Native.
The app UI is in Italian; the code and docs are in English.

## Features

- Workout logging with weight, reps and **RIR** (reps in reserve) for every set
- Values from the previous session shown as hints while logging
- **Rest timer** that rings and vibrates even when the app is in the background
  (scheduled as an exact Android alarm, so battery savers do not delay it)
- **Personal records**: heaviest weight, estimated 1RM (RIR-adjusted), max reps
- **Calendar** of training days and full **workout history**
- **Body measurements** page with charts
- **Google Sheets sync** through a small Apps Script web app (see
  [google-apps-script/README.md](google-apps-script/README.md)), plus CSV export
- **Routines editor** (exercises, sets, target RIR, rest), preloaded with an
  upper/lower (Torso/Limbs) A/B split
- **Import of past workouts** from a JSON file (Altro → Importa allenamenti);
  [tools/sheet-import](tools/sheet-import/README.md) converts the original
  training spreadsheet into that format

All data is stored on the phone (SQLite), so the app works offline in the gym.

## Tech stack

- Expo SDK 58, React Native, TypeScript
- `expo-router` for navigation
- `expo-sqlite` for local storage
- `expo-notifications` for the rest timer
- `react-native-svg` for charts

## Development

```bash
npm install
npx expo run:android      # build and run a development build on a connected device
```

Release APK (local build, no EAS account needed):

```bash
npx expo prebuild --platform android
cd android && ./gradlew assembleRelease
```

The APK is written to `android/app/build/outputs/apk/release/app-release.apk`.

### Building on Windows

React Native's C++ build creates deeply nested paths that exceed 260 characters.
Two things are needed:

1. Keep the project in a short folder (for example `D:\dev\gym-tracker`) and
   enable Windows long paths (`LongPathsEnabled = 1`).
2. Use a CMake whose bundled ninja supports long paths (3.31 or newer; the
   SDK default 3.22.1 does not). Install it with
   `sdkmanager "cmake;3.31.6"` and point Gradle to it in
   `android/local.properties` (machine-local, not committed):

   ```properties
   cmake.dir=C\:/Users/<you>/AppData/Local/Android/Sdk/cmake/3.31.6
   ```

   Note: `npx expo prebuild --clean` deletes `android/`, so re-add this line
   after a clean prebuild.
