// Shows dist/ on this computer the way the online host will: same headers, same 404 page. Run: node tools/preview.mjs
import http from 'node:http';
import { readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveFile } from '../serve.mjs';

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.ogg': 'audio/ogg', '.wav': 'audio/wav' };
export function preview(root) {
  const rules = readFileSync(path.join(root, '_headers'), 'utf8').split('\n').slice(1).filter((l) => l.includes(': ')).map((l) => [l.trim().slice(0, l.trim().indexOf(':')), l.slice(l.indexOf(': ') + 2)]);
  return http.createServer((req, res) => {
    if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host || '')) { res.writeHead(403); return res.end(); }
    let file = resolveFile(req.url, root), code = 200;
    try { if (!file || !statSync(file).isFile()) throw 0; } catch { file = path.join(root, '404.html'); code = 404; }
    const body = readFileSync(file), h = Object.fromEntries(rules); let part = body;
    const m = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');
    if (m && code === 200) { const a = +m[1], b = m[2] ? Math.min(+m[2], body.length - 1) : body.length - 1; part = body.subarray(a, b + 1); code = 206; h['Content-Range'] = `bytes ${a}-${b}/${body.length}`; }
    res.writeHead(code, { ...h, 'Content-Type': TYPES[path.extname(file)], 'Cache-Control': 'public, max-age=0, must-revalidate', 'Accept-Ranges': 'bytes', 'Content-Length': part.length }); res.end(part);
  });
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), '../dist')), port = Number(process.env.PORT) || 5178;
  preview(root).listen(port, '127.0.0.1', () => console.log(`Online version, on this computer only: http://localhost:${port}   (Ctrl+C to stop)`));
}
