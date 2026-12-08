/* global __dirname */
// Web preview on the PC: `npm run web:preview`, then open http://localhost:8090.
//
// expo-sqlite on the web needs a cross-origin isolated page (SharedArrayBuffer), which
// takes COOP/COEP headers on the HTML page too. The Expo dev server in this SDK does not
// add them to the page, so this script starts Expo on port 8081 and a small proxy on
// port 8090 that adds the headers to every response.
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');

const root = path.join(__dirname, '..');
const EXPO_PORT = 8081;
const PREVIEW_PORT = 8090;

// Skia's CanvasKit must be served from the site root.
if (!fs.existsSync(path.join(root, 'public', 'canvaskit.wasm'))) {
  console.log('Copying canvaskit.wasm into public/ ...');
  const setup = spawn('npx', ['setup-skia-web', 'public'], { cwd: root, stdio: 'inherit', shell: true });
  setup.on('exit', start);
} else {
  start();
}

function start() {
  const expo = spawn('npx', ['expo', 'start', '--port', String(EXPO_PORT)], { cwd: root, stdio: 'inherit', shell: true });
  expo.on('exit', (code) => process.exit(code ?? 0));

  const server = http.createServer((req, res) => {
    const upstream = http.request(
      { host: 'localhost', port: EXPO_PORT, path: req.url, method: req.method, headers: { ...req.headers, host: `localhost:${EXPO_PORT}` } },
      (r) => {
        res.writeHead(r.statusCode ?? 502, {
          ...r.headers,
          'cross-origin-embedder-policy': 'credentialless',
          'cross-origin-opener-policy': 'same-origin',
        });
        r.pipe(res);
      },
    );
    upstream.on('error', () => {
      res.writeHead(502, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('Expo is still starting: reload in a few seconds.');
    });
    req.pipe(upstream);
  });

  // WebSockets (reload on save, dev tools) go straight through to Expo.
  server.on('upgrade', (req, socket, head) => {
    const upstream = net.connect(EXPO_PORT, 'localhost', () => {
      const headers = Object.entries({ ...req.headers, host: `localhost:${EXPO_PORT}` })
        .map(([k, v]) => `${k}: ${v}`)
        .join('\r\n');
      upstream.write(`${req.method} ${req.url} HTTP/1.1\r\n${headers}\r\n\r\n`);
      upstream.write(head);
      socket.pipe(upstream).pipe(socket);
    });
    upstream.on('error', () => socket.destroy());
    socket.on('error', () => upstream.destroy());
  });

  server.listen(PREVIEW_PORT, () => {
    console.log(`\nWeb preview: open http://localhost:${PREVIEW_PORT} (not ${EXPO_PORT}).\n`);
  });
}
