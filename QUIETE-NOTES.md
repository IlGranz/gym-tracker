# Quiete design system: notes

The app now uses the Quiete design system with the fixed `gymYellow` theme (background `#0c0c0d`, accent `#f2cf3c`). Only the look changed: screens, data, flows and Italian UI copy are the same, apart from the small exceptions listed under "Choices made".

This work was done without the owner at the PC, so every choice below was made alone and is open to review.

## What changed

- **Design system files**: `src/ui/quiete/quiete.tokens.js` and `src/ui/quiete/quiete_native.tsx`, copied from `D:\Quiete\design-system\assets\Code` (commit 176b777). The tokens file is unchanged. The components file has a few annotated changes (see "Fixes to the Quiete file").
- **Dependencies** (installed with `npx expo install`): `react-native-reanimated`, `react-native-worklets`, `@shopify/react-native-skia`, `expo-blur`, `expo-font`, `@expo-google-fonts/manrope`, and `react-dom` + `react-native-web` for the web preview. No Babel config is needed: `babel-preset-expo` adds the worklets plugin by itself when the package is installed (checked in `node_modules/babel-preset-expo/build/configs/expo.js`). `expo install` also added the `expo-font` config plugin to `app.json`.
- **Root**: `src/app/_layout.tsx` loads Manrope with `useFonts(quieteFonts)` (blank `bg` screen until it is ready) and wraps the app in `<QuieteProvider theme="gymYellow">`. Headers use the theme background, no shadow, Manrope titles.
- **Theme**: `src/lib/theme.ts` now reads every color from the Quiete tokens (`C = qTokens.themes.gymYellow`), plus `S` (spacing), `R` (radii) and `clay` (the clay shadows as `boxShadow`). The old hand-made palette is gone.
- **`app.json`**: `backgroundColor` and the adaptive icon background are `#0c0c0d`; the notification color is the accent `#f2cf3c`.
- **Components used**:
  - `QFloatingTabBar` replaces the bottom tab bar, with the same Ionicons outline icons and no labels (custom `tabBar` in `src/app/(tabs)/_layout.tsx`). It floats over the page with no strip behind the oval, so the content scrolls behind and around it; each tab screen ends its scroll content with `qTabBarSpace(insets.bottom)`, and the Altro toast sits just above the bar.
  - `QFinishWave` on finishing a workout: after confirming "Termina", the wave rolls out from the button that ended the workout ("Fine" in the header, or "Termina allenamento" at the bottom once every set is done) and shows a short summary (name, duration, sets, volume) with a "Fatto" button that opens the workout summary, as before.
  - `QDeleteButton` (the Melt) for definitive deletions: "Scarta allenamento", "Elimina allenamento", "Elimina scheda", and "Rimuovi" an exercise from a workout.
  - `QLoadingButton` for saves: "Salva misure" and "Sincronizza ora" (errors appear in its status line).
  - `QBreathe` replaces the spinner while "Prova" / "Reinvia tutto" run.
  - `QSheet` for the exercise "⋯" menu in a workout (move up/down, rest ±15 s, remove).
  - `QHalo` behind an exercise card in a workout once all its sets are done: the accent glow breathes in once, then stays faint; it fades if a set is unchecked.
  - `QField` for the text fields (settings, measurements, routine name, searches), `QSwitch` for both switches, `QChip` for the chart field picker in Misure, `QCard` for cards, `QButton` (through the existing `Button` in `src/components/ui.tsx`), `QToast` for the success messages in Altro, `QPressable` for small round buttons.
  - Lists enter with the Breath (`FadeInDown` with Quiete timing, `breath()` in `ui.tsx`).
- **Text**: all text uses `qText` (Manrope) and `qFont`; important numbers use `numberMd` with tabular figures.

## Choices made

- **Static colors**: StyleSheets are created at module level, so they read colors from `qTokens.themes.gymYellow` directly instead of `useQ().c`. The theme is fixed, so the values are the same.
- **Home cards**: each routine card shows name, counts and a full-width yellow "Inizia" button at the bottom; the list of exercise names is gone (asked by the user, against Quiete's "one filled accent per screen"). In the rest timer "Salta" is a ghost button. The selected day in the calendar and a completed set use `accent-soft`, not the filled accent.
- **Titles in ink**: exercise names were yellow; Quiete wants titles in `ink`, so they are white now. Record numbers (previously gold) use `accent-ink`.
- **Routine colors**: the colored left border on routine and workout cards became a small colored dot next to the name (a left border does not work on rounded clay cards). The first three routine colors now come from the Quiete palette (sun, sky) and the theme's success green.
- **Glyphs to icons**: text glyphs became Ionicons (`⋯ ↑ ↓ ✕ − + ‹ › ✓`), and the leading "+" in "+ Aggiungi esercizio", "+ Aggiungi serie", "+ Nuova scheda", "+ Crea" became a plus icon. The "🏆" emoji in the new-record banner became a trophy icon (Quiete: no emoji in the interface).
- **Long field labels split**: Quiete field labels must be short, so "Indirizzo dello script (URL che finisce con /exec)" became label "Indirizzo dello script" with help "URL che finisce con /exec", and the secret code label likewise. Former placeholders are now field hints (shown on focus).
- **Confirmations**: the three deletions that used an alert now confirm with the Melt (tap, then "Conferma"); the alert text for deleting a routine is shown as a line above the button. Long-press to delete a set or a measurement, removing an exercise from a routine, and the finish/discard alerts are unchanged.
- **Feedback**: "Salva misure" used to show an alert; now the loading button shows "Misure del … salvate." (or the error "Inserisci almeno una misura."). In Altro, success messages of "Prova" and "Reinvia tutto" appear as a toast; errors still use an alert. The import flow keeps its alerts.
- **Exercise menu**: the inline row of chips under "⋯" is now a bottom sheet that stays open, so rest can be changed several times.
- **Rest timer**: a floating clay card above the bottom edge; the countdown is `numberMd` enlarged to 32 px.
- **Exercise picker**: stays a full-screen modal (a long scrolling list does not belong in a sheet), restyled.
- **Tab bar without labels**: icons only (asked by the user); the names stay as accessibility labels.
- **"Fine" moves down**: once every set of the workout is done, "Fine" leaves the header and a big yellow "Termina allenamento" button appears at the bottom of the workout screen.
- **Alerts on the web**: React Native Web's `Alert.alert` does nothing, so every alert goes through `showAlert` in `src/lib/alert.ts`: `Alert.alert` on the phone, the browser's own `alert` / `confirm` on the web.
- **Lint**: the React Compiler rules in `eslint-config-expo` flag Reanimated shared value writes (`sv.value = …`) in the Quiete file as errors. They are false positives, so those rules are turned off for `src/ui/quiete/**` only, in `eslint.config.js`.

## Fixes to the Quiete file

None left: `src/ui/quiete/quiete_native.tsx` is again an unchanged copy of `D:\Quiete\design-system\assets\Code\quiete_native.tsx` (Quiete commit 3dde1ea, which adds `QHalo`; ab91fb2 before it added `QFloatingTabBar` and `qTabBarSpace`). The changes first made here (label shrink, `iconOnly`, Fluid blur) were ported to Quiete, together with a stronger tab bar blur, the Melt edges no longer cut and a real blur behind the finish wave on Android.

## Web preview

The web is only for previewing; the real app is the Android APK.

- **To look at it on the PC**: run `npm run web:preview` and open http://localhost:8090 (not 8081). Close other tabs of the preview first: only one tab at a time can open the browser database.
- `index.js` is the native entry (`expo-router/entry`); `package.json` `main` is now `index`. `index.web.js` waits for Skia's CanvasKit and for the SQLite web worker before loading the app.
- Copy CanvasKit once: `npx setup-skia-web public` (`public/canvaskit.wasm` is gitignored).
- `metro.config.js` adds the `.wasm` asset type and COOP/COEP headers, as the expo-sqlite docs say. In this Expo version the dev server does not add those headers to the HTML page, so the page is not cross-origin isolated and expo-sqlite fails with "SharedArrayBuffer is not defined". `tools/web-preview.js` (`npm run web:preview`) works around it with a small local proxy on port 8090 that adds the headers. This is a web-only limit of the data layer, not of the styling.

## Verified

- `npm run lint`: no errors, no warnings.
- `npx tsc --noEmit`: passes.
- Web (through the preview proxy, phone-sized viewport): home, Storico, Record (empty state), Misure, Altro, Schede, routine editor, exercise detail and a live workout all render with no console errors. Tried: the tab bar, the field Rise animation, the loading button error, completing a set (row highlight, rest timer card), the exercise sheet (rest ±15 s), arming and cancelling the Melt, and discarding a workout with the Melt.

## Not verified

- **The real phone and the native build.** The new libraries are native modules: Expo Go is not enough, the APK must be rebuilt. The local `android/` folder was generated before these modules existed, so regenerate it first: `npx expo prebuild --clean --platform android`, then build the release APK and install it with adb as usual.
- **The finish wave on the phone** (`QFinishWave`): seen on the web, starting from "Termina allenamento" with the summary; not yet on the phone.
- **The tab bar blur on the phone**: seen on the web; on Android it depends on the `filter` style (Android 12+).
- `QToast`, `QBreathe` and `QLoadingButton` success paths in Altro (they need a configured Google Sheets script).
- `expo-blur` (the haze of the finish wave) and the clay `boxShadow` rendering on Android (needs the New Architecture, which this SDK uses by default).
- Keyboard behavior with the new field heights and the floating rest timer card.
