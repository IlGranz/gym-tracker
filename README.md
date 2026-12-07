# Gym Tracker

A personal workout tracker for Android, built with Expo / React Native.
The app UI is in Italian; the code and docs are in English.

## Planned features

- Workout logging with weight, reps and **RIR** (reps in reserve) for every set
- Values from the previous session shown as hints while logging
- **Rest timer** that rings and vibrates even when the app is in the background
  (scheduled as an exact Android alarm, so battery savers do not delay it)
- **Personal records**: heaviest weight, estimated 1RM (RIR-adjusted), max reps
- **Calendar** of training days and full **workout history**
- **Body measurements** page
- **Google Sheets sync** through a small Apps Script web app, plus CSV export
- Routines editor, preloaded with an upper/lower (Torso/Limbs) A/B split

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
