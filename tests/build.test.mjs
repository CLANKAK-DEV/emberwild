import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { preview } from '../tools/preview.mjs';

const skip = process.platform !== 'win32' || !existsSync('tools/esbuild/esbuild.exe');

test('the online build is complete, holds nothing private and sends its security rules', { skip }, async () => {
  const tmp = mkdtempSync(path.join(tmpdir(), 'emberwild-')), out = path.join(tmp, 'dist');
  try {
    execFileSync(process.execPath, ['tools/build.mjs', '--out', out], { stdio: 'pipe' });
    const js = readdirSync(path.join(out, 'js')), read = (...p) => readFileSync(path.join(out, ...p), 'utf8');
    assert.equal(js.length, 2);
    const [main, painter] = [js.find((f) => f.startsWith('game.')), js.find((f) => f.startsWith('ground.'))], code = read('js', main);
    assert.ok(read('index.html').includes(`src="js/${main}"`)); assert.ok(code.includes(`./${painter}`), 'the game loads this painter');
    for (const bad of ['window.ember', 'sourceMappingURL', 'gametest', 'Swaps the plain ground', '// ---']) assert.ok(!code.includes(bad) && !read('js', painter).includes(bad), bad);
    assert.deepEqual(readdirSync(out).sort(), ['404.html', '_headers', 'assets', 'index.html', 'js', 'licenses.txt', 'style.css']);
    assert.ok(read('_headers').split('\n').every((l) => l.length < 2000));
    // Online, the only outside addresses are the two of Cloudflare's visitor count, and it learns the site's name but no more.
    const rules = Object.fromEntries(read('_headers').match(/Content-Security-Policy: (.*)/)[1].split('; ').map((r) => [r.split(' ')[0], r.split(' ').slice(1)]));
    assert.deepEqual(rules['script-src'], ["'self'", 'https://static.cloudflareinsights.com/beacon.min.js', 'https://static.cloudflareinsights.com/beacon.min.js/']); assert.deepEqual(rules['connect-src'], ["'self'", 'https://cloudflareinsights.com/cdn-cgi/rum']);
    for (const [k, v] of Object.entries(rules)) if (k !== 'script-src' && k !== 'connect-src') assert.ok(v.every((q) => !/[.*]|https?:/.test(q)), `${k} ${v}`);
    assert.match(read('_headers'), /^  Referrer-Policy: strict-origin$/m);
    const srv = preview(out); await new Promise((r) => srv.listen(0, '127.0.0.1', r));
    try {
      const url = `http://127.0.0.1:${srv.address().port}`;
      for (const p of ['/', `/js/${painter}`, '/nothing-here']) {
        const r = await fetch(url + p); await r.arrayBuffer(); assert.equal(r.status, p === '/nothing-here' ? 404 : 200);
        assert.match(r.headers.get('content-security-policy'), /default-src 'none'.*frame-ancestors 'none'/); assert.doesNotMatch(r.headers.get('content-security-policy'), /unsafe-eval|\*/);
        assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.equal(r.headers.get('x-frame-options'), 'DENY'); assert.match(r.headers.get('strict-transport-security'), /max-age=31536000/);
      }
    } finally { srv.closeAllConnections(); srv.close(); }
    // A folder this script did not make is never replaced.
    const mine = path.join(tmp, 'mine'); mkdirSync(mine); writeFileSync(path.join(mine, 'photo.png'), 'x');
    assert.throws(() => execFileSync(process.execPath, ['tools/build.mjs', '--out', mine], { stdio: 'pipe' })); assert.ok(existsSync(path.join(mine, 'photo.png')));
  } finally { rmSync(tmp, { recursive: true, force: true }); }
});
