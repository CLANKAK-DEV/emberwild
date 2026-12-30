import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { buildFont, FONT_H } from '../game/src/font.js';

const font = buildFont();

test('font: every glyph is a clean rectangle that fits its cell', () => {
  for (const [ch, art] of Object.entries(font.glyphs)) {
    const rows = art.trim().split(' ');
    assert.ok(rows.length <= FONT_H, `${ch}: ${rows.length} rows`);
    assert.equal(new Set(rows.map((r) => r.length)).size, 1, `${ch}: uneven rows`);
    assert.match(art, /^[#. ]+$/, ch);
  }
});

test('font: no two letters or digits look the same', () => {
  const seen = new Map();
  for (const [ch, art] of Object.entries(font.glyphs)) if (/[A-Za-z0-9]/.test(ch)) { assert.ok(!seen.has(art), `${ch} looks like ${seen.get(art)}`); seen.set(art, ch); }
});

test('font: covers all of ASCII and every character used in the game text', () => {
  for (let i = 32; i < 127; i++) assert.ok(font.at[String.fromCharCode(i)], `missing ${String.fromCharCode(i)}`);
  for (const file of ['content.js', 'scenes/world.js', 'rules/state.js', 'rules/worldgen.js', 'ui.js']) for (const ch of readFileSync(`game/src/${file}`, 'utf8').replace(/\/\*[^]*?\*\/|\/\/.*$/gm, '')) if (ch >= ' ') assert.ok(font.at[ch], `${file} uses ${ch}`);
});
