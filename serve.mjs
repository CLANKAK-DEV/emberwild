// Zero-dependency static server for Emberwild.
// Loopback only, GET/HEAD only, serves nothing outside ./game. `npm start` also runs it under Node's
// permission model, which limits file reads to the game and blocks writing files and starting programs.
import http from 'node:http';
import { pipeline } from 'node:stream';
import { createReadStream, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), 'game');
const PORT = Number(process.env.PORT) || 5177;
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg', '.wav': 'audio/wav', '.md': 'text/plain; charset=utf-8',
};
// connect-src 'self' lets the loader fetch local files; the page cannot load from or connect to other hosts.
export const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self' 'unsafe-inline'", "img-src 'self' data: blob:",
  "media-src 'self' blob:", "connect-src 'self'", "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'",
].join('; ');

/** Maps a request URL to a file inside root, or null when it is not allowed. */
export function resolveFile(url, root = ROOT) {
  let p;
  try { p = decodeURIComponent(url.split(/[?#]/)[0]); } catch { return null; }
  if (!p.startsWith('/') || /[\0\\:]/.test(p)) return null;
  if (p.endsWith('/')) p += 'index.html';
  const file = path.resolve(root, '.' + p);
  if (!file.startsWith(root + path.sep)) return null;
  return TYPES[path.extname(file).toLowerCase()] ? file : null;
}

export function handler(req, res) {
  const send = (code, msg) => { res.writeHead(code, { 'Content-Type': 'text/plain' }); res.end(msg); };
  // Refuse foreign Host headers so a hostile site cannot reach this server through DNS rebinding.
  const host = (req.headers.host || '').replace(/:\d+$/, '');
  if (host !== '127.0.0.1' && host !== 'localhost') return send(403, 'Forbidden');
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'Method not allowed');
  const file = resolveFile(req.url);
  if (!file) return send(404, 'Not found');
  let st;
  try { st = statSync(file); } catch { return send(404, 'Not found'); }
  if (!st.isFile()) return send(404, 'Not found');
  const headers = {
    'Content-Type': TYPES[path.extname(file).toLowerCase()], 'Cache-Control': 'no-cache', 'Accept-Ranges': 'bytes',
    'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
    'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
    'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), usb=(), serial=()',
  };
  // Byte ranges let the browser stream and loop music.
  let start = 0, end = st.size - 1, code = 200;
  const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
  if (m) {
    start = Number(m[1]); end = m[2] ? Math.min(Number(m[2]), end) : end; code = 206;
    if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }); return res.end(); }
    headers['Content-Range'] = `bytes ${start}-${end}/${st.size}`;
  }
  res.writeHead(code, { ...headers, 'Content-Length': end - start + 1 });
  if (req.method === 'HEAD' || !st.size) return res.end();
  pipeline(createReadStream(file, { start, end }), res, () => {}); // also closes the file when a download is cancelled
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  http.createServer(handler)
    .on('error', (e) => {
      console.error(e.code === 'EADDRINUSE' ? `Port ${PORT} is busy. Is the game already running? Open http://localhost:${PORT}` : e.message);
      process.exit(1);
    })
    .listen(PORT, '127.0.0.1', () => console.log(`Emberwild is running: http://localhost:${PORT}   (Ctrl+C to stop)`));
}
