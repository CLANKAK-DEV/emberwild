import test from 'node:test';
import assert from 'node:assert/strict';
import { moveBox, boxFree, clearLine } from '../game/src/rules/motion.js';
import { Rng } from '../game/src/rules/rng.js';

const grid = (rows) => ({ w: rows[0].length, h: rows.length, solid: Uint8Array.from(rows.join('').split('').map((c) => (c === '#' ? 1 : 0))) });
const room = grid(['#####', '#...#', '#...#', '#...#', '#####']);
const body = (x, y) => ({ x, y, hw: 5, hh: 4 });

test('walls stop movement on one axis only', () => {
  const b = body(40, 40), hit = moveBox(room, b, 200, 5);
  assert.ok(hit.hitX && !hit.hitY);
  assert.ok(b.x > 50 && b.x <= 59 && b.y > 40);
});
test('a huge step cannot tunnel through a wall', () => {
  const b = body(40, 40); moveBox(room, b, -5000, 0);
  assert.ok(b.x >= 21);
});
test('random walks never end inside a wall', () => {
  const r = new Rng(3), b = body(40, 40);
  for (let i = 0; i < 20000; i++) { moveBox(room, b, r.range(-20, 20), r.range(-20, 20), 0.7); assert.ok(boxFree(room.solid, 5, 5, b.x, b.y, 5, 4)); }
});
test('corner sliding guides the body into a one-tile gap', () => {
  const g = grid(['#######', '#.....#', '###.###', '#.....#', '#######']), b = body(54 - 3, 24);
  for (let i = 0; i < 60; i++) moveBox(g, b, 0, 1.5, 0.8);
  assert.ok(b.y > 48, `y=${b.y}`);
});
test('line of sight is blocked by walls', () => {
  const g = grid(['.....', '..#..', '.....']);
  assert.equal(clearLine(g, 8, 24, 72, 24), false);
  assert.equal(clearLine(g, 8, 8, 72, 8), true);
});
