// Builds the online version of Emberwild into dist/. Run: node tools/build.mjs
// The code is packed into two files with short names and no comments or source maps. The original stays in game/.
// Options for testing: --out <folder>, --debug (keeps the ?debug hook that the test scripts use).
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { CSP } from '../serve.mjs';
import { ESBUILD_SHA256 } from './get-esbuild.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..'), at = (...p) => path.join(ROOT, ...p);
const args = process.argv.slice(2), opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : null), debug = args.includes('--debug');
const OUT = path.resolve(opt('--out') || at('dist'));

// esbuild 0.28.2 for Windows, from the npm package @esbuild/win32-x64. Its npm signature was checked on 2026-12-27.
const ESBUILD = at('tools/esbuild/esbuild.exe');
const hash = (f) => createHash('sha256').update(readFileSync(f)).digest('hex');
if (!existsSync(ESBUILD)) throw new Error('esbuild is missing. Run this first: npm run get-esbuild');
if (hash(ESBUILD) !== ESBUILD_SHA256) throw new Error('tools/esbuild/esbuild.exe is not the checked version. Not running it.');

// Only ever replace a folder that this script made.
if (existsSync(OUT)) {
  if (readdirSync(OUT).length && !existsSync(path.join(OUT, '_headers'))) throw new Error(`${OUT} holds something else. Not touching it.`);
  rmSync(OUT, { recursive: true });
}
mkdirSync(path.join(OUT, 'js'), { recursive: true });

const NOTICE = '/*! Emberwild. Copyright (c) 2026 CLANKAK-DEV. MIT licence. Third-party licences: licenses.txt */';
function pack(entry, name, define = {}) {
  const tmp = path.join(OUT, 'js', `${name}.js`);
  execFileSync(ESBUILD, [entry, '--bundle', '--minify', '--format=esm', '--target=es2022', '--charset=utf8', '--legal-comments=none', '--log-level=warning',
    `--banner:js=${NOTICE}`, `--outfile=${tmp}`, ...Object.entries(define).map(([k, v]) => `--define:${k}=${JSON.stringify(v)}`)], { cwd: at('game/src'), stdio: 'inherit' });
  const file = `${name}.${hash(tmp).slice(0, 10)}.js`; // a new name for every change, so browsers can keep each file for good
  renameSync(tmp, path.join(OUT, 'js', file)); return file;
}
const painter = pack('ground.worker.js', 'ground');
const main = pack('main.js', 'game', { 'import.meta.painter': `./${painter}`, ...(debug ? {} : { 'import.meta.release': true }) });

const once = (s, a, b) => { if (s.split(a).length !== 2) throw new Error(`Expected once: ${a}`); return s.replace(a, b); };
writeFileSync(path.join(OUT, 'index.html'), once(readFileSync(at('game/index.html'), 'utf8'), 'src/main.js', `js/${main}`));
cpSync(at('game/style.css'), path.join(OUT, 'style.css'));
for (const f of ['atlas.png', 'atlas.json', 'font.png', 'icon.png', 'preview.png', 'music', 'sfx']) cpSync(at('game/assets', f), path.join(OUT, 'assets', f), { recursive: true });
writeFileSync(path.join(OUT, '404.html'), '<!DOCTYPE html>\n<html lang="en">\n<head><meta charset="utf-8"><title>Not found</title></head>\n<body><h1>Page not found</h1><p><a href="/">Play Emberwild</a></p></body>\n</html>\n');
writeFileSync(path.join(OUT, 'licenses.txt'), `Emberwild\nThe game's own code and text: Copyright (c) 2026 CLANKAK-DEV. MIT licence.\nSource and full licence: https://github.com/CLANKAK-DEV/emberwild\n\nArt, music and sounds: from "Ninja Adventure" by Pixel-Boy and AAA, CC0 1.0 (public domain).\nhttps://pixel-boy.itch.io/ninja-adventure-asset-pack\n\nGame engine: Phaser 4.3.0\n\n${readFileSync(at('game/vendor/LICENSE.md'), 'utf8')}`);

// The same browser rules as serve.mjs, plus what only matters online. Cloudflare Web Analytics counts visits, without
// cookies: Cloudflare adds its script when it is turned on in the dashboard (the address may end in /version), and it
// needs the site's name as Referer. Nothing else outside this site is allowed.
const COUNT = 'https://static.cloudflareinsights.com/beacon.min.js';
const RULES = once(once(CSP, "script-src 'self'", `script-src 'self' ${COUNT} ${COUNT}/`), "connect-src 'self'", "connect-src 'self' https://cloudflareinsights.com/cdn-cgi/rum");
writeFileSync(path.join(OUT, '_headers'), `/*
  Content-Security-Policy: ${RULES}; upgrade-insecure-requests
  Strict-Transport-Security: max-age=31536000
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin
  Cross-Origin-Opener-Policy: same-origin
  Cross-Origin-Resource-Policy: same-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), usb=(), serial=(), payment=()
  ! Access-Control-Allow-Origin
`);

// Nothing that belongs only on this computer may be in the result.
const files = readdirSync(OUT, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath, e.name)); let size = 0;
for (const f of files) {
  size += statSync(f).size; const rel = path.relative(OUT, f);
  if (!/\.(html|css|js|json|png|ogg|wav)$|^(_headers|licenses\.txt)$/.test(rel) || /\.map$/.test(rel)) throw new Error(`Unexpected file: ${rel}`);
  if (/\.(html|css|js|json)$/.test(rel) && /sourceMappingURL|[A-Z]:\\{1,2}Users|gametest/.test(readFileSync(f, 'utf8'))) throw new Error(`Private text in ${rel}`);
  if (statSync(f).size > 25 * 1024 * 1024) throw new Error(`Too big for Cloudflare: ${rel}`);
}
if (!debug && /window\.ember/.test(readFileSync(path.join(OUT, 'js', main), 'utf8'))) throw new Error('The debug hook is still in the build.');
console.log(`${OUT}: ${files.length} files, ${(size / 1048576).toFixed(1)} MB, js/${main}, js/${painter}`);
