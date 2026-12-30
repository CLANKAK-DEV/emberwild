import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { closeSync, openSync, readFileSync, readdirSync } from 'node:fs';
import { handler, resolveFile } from '../serve.mjs';

const get = (port, p, opt = {}) => new Promise((ok, no) => {
  const q = http.request({ port, host: '127.0.0.1', path: p, ...opt }, (r) => { const b = []; r.on('data', (d) => b.push(d)); r.on('end', () => ok({ code: r.statusCode, h: r.headers, body: Buffer.concat(b) })); });
  q.on('error', no); q.end();
});

test('nothing outside the game folder is ever resolved', () => {
  const root = path.resolve('game');
  for (const u of ['/../serve.mjs', '/%2e%2e/serve.mjs', '/..%2fserve.mjs', '/..%5cserve.mjs', '/C:/Windows/win.ini', '//server/share/x.js', '/a%00.js', '/%', '/src/../../package.json', '/x.exe', '/.env']) {
    const f = resolveFile(u, root);
    assert.ok(f === null || f.startsWith(root + path.sep), `${u} -> ${f}`);
  }
  assert.equal(resolveFile('/', root), path.join(root, 'index.html'));
});

test('server headers, methods, hosts and ranges', async () => {
  const srv = http.createServer(handler);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address();
  try {
    const a = await get(port, '/assets/atlas.json');
    assert.equal(a.code, 200);
    assert.match(a.h['content-security-policy'], /default-src 'none'/);
    assert.doesNotMatch(a.h['content-security-policy'], /unsafe-eval|https?:|\*/);
    assert.equal((await get(port, '/package.json')).code, 404);
    assert.equal((await get(port, '/', { method: 'POST' })).code, 405);
    assert.equal((await get(port, '/', { headers: { host: 'evil.example' } })).code, 403);
    const full = (await get(port, '/assets/font.png')).body, part = await get(port, '/assets/font.png', { headers: { range: 'bytes=4-9' } });
    assert.equal(part.code, 206);
    assert.deepEqual(part.body, full.subarray(4, 10));
    assert.equal((await get(port, '/assets/font.png', { headers: { range: 'bytes=99999999-' } })).code, 416);
  } finally { srv.close(); }
});

test('the only third-party code is the reviewed Phaser build', () => {
  const hash = createHash('sha256').update(readFileSync('game/vendor/phaser.esm.min.js')).digest('hex');
  assert.equal(hash, '5d4b22d425d03eca0dddca625c1eaf064e0fc531b988f915f8f2ffe485bc98b3');
  assert.deepEqual(readdirSync('game/vendor').sort(), ['LICENSE.md', 'phaser.esm.min.js']);
});

test('cancelled downloads do not leave files open', async () => {
  const srv = http.createServer(handler);
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const { port } = srv.address(), lowest = () => { const fd = openSync('package.json'); closeSync(fd); return fd; };
  try {
    const before = lowest();
    for (let i = 0; i < 60; i++) await new Promise((ok) => { const q = http.get({ port, host: '127.0.0.1', path: '/assets/music/boss.ogg', agent: false }, (r) => { r.once('data', () => { r.destroy(); ok(); }); }); q.on('error', ok); });
    await new Promise((r) => setTimeout(r, 300));
    assert.ok(lowest() - before < 10, `file handles grew by ${lowest() - before}`);
  } finally { srv.close(); srv.closeAllConnections(); }
});
