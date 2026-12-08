// Web entry (used only to preview the app in a browser; the real app is Android).
// - Skia needs CanvasKit loaded before any module that uses it is evaluated.
//   canvaskit.wasm is served from the site root (copy it with `npx setup-skia-web public`).
// - src/lib/db.ts opens the database synchronously at import; on the web the SQLite worker
//   must have finished loading first, so it is opened once asynchronously here.
// Only then is the Expo Router entry required.
import { LoadSkiaWeb } from '@shopify/react-native-skia/lib/module/web';
import { openDatabaseAsync } from 'expo-sqlite';

Promise.all([LoadSkiaWeb({ locateFile: (file) => `/${file}` }), openDatabaseAsync('gym-tracker.db')]).then(() => {
  require('expo-router/entry');
});
