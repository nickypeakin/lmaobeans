// Serves Wobble Rumble on a local port: `npm start`.
// No dependencies, just Node's built-in modules, so `npm install` has nothing to download.
//
// Options (as environment variables or flags):
//   PORT=8000 / --port 8000   the port to try first (the next free one is used if it's taken)
//   HOST=0.0.0.0              also let other devices on your network play (default: this computer only)
//   --no-open                 don't open the browser

import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const flag = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const firstPort = Number(flag('--port') || process.env.PORT) || 8000;
const host = process.env.HOST || '127.0.0.1';
const openBrowser = !args.includes('--no-open') && !process.env.CI;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
};

function send(res, status, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, 'Method not allowed');
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch {
    return send(res, 400, 'Bad request');
  }
  if (pathname.endsWith('/')) pathname += 'index.html';
  // Never serve hidden files or folders (like .git), and never step outside the game folder.
  if (pathname.includes('\0') || pathname.split('/').some((part) => part.startsWith('.'))) return send(res, 404, 'Not found');
  const file = path.join(ROOT, pathname);
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return send(res, 404, 'Not found');
  fs.stat(file, (err, st) => {
    if (err || !st.isFile()) return send(res, 404, 'Not found');
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': st.size,
      // Always fetch fresh files, so edits show up on reload.
      'Cache-Control': 'no-store',
    });
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(file).pipe(res);
  });
});

function open(url) {
  const cmd = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['cmd', ['/c', 'start', '', url]] : ['xdg-open', [url]];
  try {
    const child = spawn(cmd[0], cmd[1], { stdio: 'ignore', detached: true });
    child.on('error', () => {}); // no browser opener here: the printed link still works
    child.unref();
  } catch {
    /* same */
  }
}

let port = firstPort;
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE' && port < firstPort + 20) {
    port++;
    server.listen(port, host);
  } else {
    console.error(`Couldn't start the server: ${err.message}`);
    process.exit(1);
  }
});
server.on('listening', () => {
  const url = `http://localhost:${port}/`;
  console.log(`\n  🍌 Wobble Rumble is running at ${url}\n`);
  if (host === '0.0.0.0' || host === '::') console.log('  Other devices on your network can join using this computer\'s address and the same port.\n');
  console.log('  Press Ctrl+C to stop.\n');
  if (openBrowser) open(url);
});
server.listen(port, host);
