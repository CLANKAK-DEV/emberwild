// Downloads the one esbuild version that tools/build.mjs accepts, checks it, then saves it. Run: npm run get-esbuild
import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { gunzipSync } from 'node:zlib';

export const ESBUILD_SHA256 = 'c7bee37877d0aa6a046e52783fa0a2cf1a9ce5579d68bb3083bda99d4bff18ef';
const URL_TGZ = 'https://registry.npmjs.org/@esbuild/win32-x64/-/win32-x64-0.28.2.tgz';

// A tar file is a list of 512-byte headers, each followed by its file padded to 512 bytes.
export function fromTar(tar, wanted) {
  for (let i = 0; i + 512 <= tar.length && tar[i];) {
    const text = (at, n) => tar.toString('latin1', i + at, i + at + n).split('\0')[0].trim(), size = parseInt(text(124, 12), 8);
    if (text(0, 100) === wanted) return tar.subarray(i + 512, i + 512 + size);
    i += 512 + Math.ceil(size / 512) * 512;
  }
  throw new Error(`${wanted} is not in the download.`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const res = await fetch(URL_TGZ);
  if (!res.ok) throw new Error(`The download failed: ${res.status}`);
  const exe = fromTar(gunzipSync(Buffer.from(await res.arrayBuffer())), 'package/esbuild.exe');
  if (createHash('sha256').update(exe).digest('hex') !== ESBUILD_SHA256) throw new Error('The download is not the expected file. Nothing was saved.');
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'esbuild');
  mkdirSync(dir, { recursive: true }); writeFileSync(path.join(dir, 'esbuild.exe'), exe);
  console.log('esbuild 0.28.2 is checked and saved in tools/esbuild.');
}
