// The release build removes code that nothing calls directly. Expo creates the view of expo-gl by
// reflection, and expo-gl ships no rule for it: without this one the app closes when the 3D body opens.
// The debug build is not shrunk, so only a release APK shows the problem.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const RULE = '-keep class expo.modules.gl.** { *; }';

module.exports = (config) =>
  withDangerousMod(config, [
    'android',
    (cfg) => {
      const file = path.join(cfg.modRequest.platformProjectRoot, 'app/proguard-rules.pro');
      const rules = fs.readFileSync(file, 'utf8');
      if (!rules.includes(RULE)) fs.writeFileSync(file, `${rules.trimEnd()}\n\n# with-gl-keep\n${RULE}\n`);
      return cfg;
    },
  ]);
