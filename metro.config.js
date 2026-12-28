// Metro config. It checks that node_modules matches package-lock.json (see scripts/check-installed-deps.js).
// It is also needed to preview the app on the web:
// expo-sqlite's web worker uses a .wasm file and SharedArrayBuffer, which needs a
// cross-origin isolated page (COOP/COEP headers on the dev server).
const { getDefaultConfig } = require('expo/metro-config');
const { checkInstalledDeps } = require('./scripts/check-installed-deps');

checkInstalledDeps(__dirname);

const config = getDefaultConfig(__dirname);

// The muscle map's 3D model (assets/muscles/body.bin).
config.resolver.assetExts.push('bin');

if (!config.resolver.assetExts.includes('wasm')) {
  config.resolver.assetExts.push('wasm');
}

const enhanceMiddleware = config.server.enhanceMiddleware;
config.server.enhanceMiddleware = (middleware, metroServer) => {
  const enhancedMiddleware = enhanceMiddleware ? enhanceMiddleware(middleware, metroServer) : middleware;
  return (req, res, next) => {
    res.setHeader('Cross-Origin-Embedder-Policy', 'credentialless');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin');
    return enhancedMiddleware(req, res, next);
  };
};

module.exports = config;
