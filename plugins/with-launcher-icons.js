// Two launcher icons on Android: one at rest and one while a workout is in
// progress. Each is an <activity-alias> with its own icon; only one is enabled
// at a time, and LauncherIcon.kt (in the workout-notification module) swaps
// them when the app goes to the background. MainActivity itself no longer has
// the LAUNCHER category.
//
// The aliases open LauncherTrampolineActivity (same module), which starts
// MainActivity explicitly: Android removes the tasks started from an alias
// when it is disabled, so the app's task must not be rooted at one.
//
// At rest the alias uses the app's normal icon (expo.android.adaptiveIcon).
// Extra icons: assets/launcher/<name>-foreground.png (432x432, the 108dp
// adaptive canvas, opaque) and <name>-legacy.png (192x192, for Android 7).
const fs = require('fs');
const path = require('path');
const { withAndroidManifest, withDangerousMod } = require('expo/config-plugins');

/**
 * Alias name suffix -> icon. `file` is the name in assets/launcher; without it
 * the alias uses Expo's ic_launcher. The first one is enabled at install.
 */
const ICONS = [
  { alias: '.LauncherIdle', icon: 'ic_launcher', round: 'ic_launcher_round' },
  { alias: '.LauncherWorkout', icon: 'ic_launcher_workout', file: 'workout' },
];

const LAUNCHER = 'android.intent.category.LAUNCHER';
const MAIN = 'android.intent.action.MAIN';
const TRAMPOLINE = 'expo.modules.workoutnotification.LauncherTrampolineActivity';

function withIconResources(config) {
  return withDangerousMod(config, [
    'android',
    (cfg) => {
      const root = cfg.modRequest.projectRoot;
      const res = path.join(cfg.modRequest.platformProjectRoot, 'app/src/main/res');
      const nodpi = path.join(res, 'drawable-nodpi');
      const anydpi = path.join(res, 'mipmap-anydpi-v26');
      const legacy = path.join(res, 'mipmap-xxxhdpi');
      for (const dir of [nodpi, anydpi, legacy]) fs.mkdirSync(dir, { recursive: true });
      for (const { icon, file } of ICONS) {
        if (!file) continue;
        const src = path.join(root, 'assets/launcher');
        fs.copyFileSync(path.join(src, `${file}-foreground.png`), path.join(nodpi, `${icon}_foreground.png`));
        fs.copyFileSync(path.join(src, `${file}-legacy.png`), path.join(legacy, `${icon}.png`));
        fs.writeFileSync(
          path.join(anydpi, `${icon}.xml`),
          `<?xml version="1.0" encoding="utf-8"?>
<adaptive-icon xmlns:android="http://schemas.android.com/apk/res/android">
    <background android:drawable="@color/iconBackground"/>
    <foreground android:drawable="@drawable/${icon}_foreground"/>
    <monochrome android:drawable="@mipmap/ic_launcher_monochrome"/>
</adaptive-icon>
`,
        );
      }
      return cfg;
    },
  ]);
}

function isLauncherFilter(filter) {
  return (
    (filter.action ?? []).some((a) => a.$['android:name'] === MAIN) &&
    (filter.category ?? []).some((c) => c.$['android:name'] === LAUNCHER)
  );
}

function withAliases(config) {
  return withAndroidManifest(config, (cfg) => {
    const app = cfg.modResults.manifest.application?.[0];
    const main = app?.activity?.find((a) => a.$['android:name'] === '.MainActivity');
    if (!app || !main) throw new Error('with-launcher-icons: .MainActivity not found in AndroidManifest.xml');
    main['intent-filter'] = (main['intent-filter'] ?? []).filter((f) => !isLauncherFilter(f));
    // An alias's target must be declared before it, so the trampoline goes in
    // the app manifest (activities are written before the aliases), not in the module's.
    app.activity = [
      ...app.activity.filter((a) => a.$['android:name'] !== TRAMPOLINE),
      {
        $: {
          'android:name': TRAMPOLINE,
          'android:exported': 'true',
          'android:excludeFromRecents': 'true',
          'android:noHistory': 'true',
          'android:taskAffinity': '',
          'android:theme': '@android:style/Theme.NoDisplay',
        },
      },
    ];
    const others = (app['activity-alias'] ?? []).filter(
      (a) => !ICONS.some(({ alias }) => a.$['android:name'] === alias),
    );
    app['activity-alias'] = [
      ...others,
      ...ICONS.map(({ alias, icon, round }, i) => ({
        $: {
          'android:name': alias,
          'android:targetActivity': TRAMPOLINE,
          'android:enabled': i === 0 ? 'true' : 'false',
          'android:exported': 'true',
          'android:icon': `@mipmap/${icon}`,
          'android:roundIcon': `@mipmap/${round ?? icon}`,
        },
        'intent-filter': [
          {
            action: [{ $: { 'android:name': MAIN } }],
            category: [{ $: { 'android:name': LAUNCHER } }],
          },
        ],
      })),
    ];
    return cfg;
  });
}

module.exports = (config) => withAliases(withIconResources(config));
