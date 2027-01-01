// What other sites show when someone shares the game's link.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const html = readFileSync('game/index.html', 'utf8');
const meta = (name) => { const m = [...html.matchAll(/<meta (?:name|property)="([^"]+)" content="([^"]*)">/g)].filter((x) => x[1] === name); assert.equal(m.length, 1, name); return m[0][2]; };

test('a shared link has a title, a short description and a large picture', () => {
  assert.match(meta('og:title'), /^Emberwild/); assert.equal(meta('og:type'), 'website'); assert.equal(meta('twitter:card'), 'summary_large_image');
  assert.equal(meta('og:description'), meta('description')); assert.ok(meta('description').length >= 50 && meta('description').length <= 160);
  const site = meta('og:url'), image = meta('og:image'); assert.match(site, /^https:\/\/[^/]+\/$/); assert.ok(image.startsWith(site), 'the picture needs a full address on the same site'); assert.ok(meta('og:image:alt'));
  const png = readFileSync(`game/${image.slice(site.length)}`); assert.equal(png.toString('latin1', 1, 4), 'PNG');
  assert.equal(png.readUInt32BE(16), 1200); assert.equal(png.readUInt32BE(20), 630); assert.equal(meta('og:image:width'), '1200'); assert.equal(meta('og:image:height'), '630');
  assert.ok(png.length < 300 * 1024, 'some chat apps skip heavy pictures');
  assert.ok(readFileSync('tools/build.mjs', 'utf8').includes("'preview.png'"), 'the online build carries the picture');
});
