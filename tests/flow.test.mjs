import test from 'node:test';
import assert from 'node:assert/strict';
import { Field, FieldCache, FAR } from '../game/src/rules/flow.js';
import { boxSweep, moveBox } from '../game/src/rules/motion.js';

const grid = (rows) => ({ w: rows[0].length, h: rows.length, solid: Uint8Array.from(rows.join('').split('').map((c) => (c === '#' ? 1 : 0))) });
const build = (g, x, y) => { const f = new Field(); f.build(g, x, y); return f; };
/** Walks a small body down the field with the real mover; returns true when it reaches the goal tile. */
function walk(g, f, x, y, gx, gy) {
  const b = { x: x * 16 + 8, y: y * 16 + 8, hw: 5, hh: 4 }, wp = { x: 0, y: 0 };
  for (let i = 0; i < 2000; i++) {
    if (Math.floor(b.x / 16) === gx && Math.floor(b.y / 16) === gy) return true;
    if (!f.waypoint(b.x, b.y, b.hw, b.hh, wp)) return false;
    const d = Math.hypot(wp.x - b.x, wp.y - b.y) || 1, s = Math.min(1, d);
    moveBox(g, b, ((wp.x - b.x) / d) * s, ((wp.y - b.y) / d) * s, 0.7);
  }
  return false;
}

test('open ground: straight steps cost 10, diagonal steps 14', () => {
  const f = build(grid(['.....', '.....', '.....', '.....', '.....']), 0, 0);
  assert.equal(f.at(0, 0), 0); assert.equal(f.at(4, 0), 40); assert.equal(f.at(3, 3), 42); assert.equal(f.at(4, 1), 44);
});
test('walls are walked around by the shortest way', () => {
  const f = build(grid(['.....', '.###.', '.....']), 2, 0);
  assert.equal(f.at(2, 2), 10 + 10 + 10 + 10 + 10 + 10);
  assert.equal(f.at(2, 1), FAR);
});
test('no diagonal corner cutting past a solid tile', () => {
  const f = build(grid(['.#', '..']), 0, 0);
  assert.equal(f.at(1, 1), 20);
  assert.equal(build(grid(['.#', '#.']), 0, 0).at(1, 1), FAR);
});
test('a sealed tile is unreachable and gives no waypoint', () => {
  const g = grid(['...#.', '...#.', '...#.']), f = build(g, 0, 0);
  assert.equal(f.at(4, 1), FAR);
  assert.equal(f.waypoint(72, 24, 5, 4, {}), false);
});
test('hero in a one-tile corridor is reached', () => {
  const g = grid(['##########', '.........#', '##########', '..........']), f = build(g, 8, 1);
  assert.ok(walk(g, f, 0, 1, 8, 1));
});
test('a body follows the field around a U-shaped wall', () => {
  const g = grid(['..........', '..#####...', '......#...', '......#...', '......#...', '..#####...', '..........']), f = build(g, 8, 3);
  assert.ok(walk(g, f, 4, 3, 8, 3));
});
test('map edge: nothing outside the map is ever reachable', () => {
  const f = build(grid(['...', '...', '...']), 0, 0);
  assert.equal(f.at(-1, 0), FAR); assert.equal(f.at(3, 0), FAR); assert.equal(f.at(0, 3), FAR);
});
test('the field covers a limited radius around its goal', () => {
  const g = { w: 100, h: 100, solid: new Uint8Array(10000) }, f = build(g, 50, 50);
  assert.equal(f.at(70, 50), 200); assert.equal(f.at(71, 50), FAR);
});
test('the cache reuses fields, refreshes old ones and limits builds per frame', () => {
  const g = grid(['.....', '.....', '.....']), c = new FieldCache(4, 2);
  c.tick(0); const a = c.get(g, 1, 1, 0.3); assert.ok(a); assert.equal(c.get(g, 1, 1, 0.3), a); assert.equal(c.builds, 1);
  assert.ok(c.get(g, 2, 1, 0.3)); assert.equal(c.get(g, 3, 1, 0.3), null, 'budget used up');
  g.solid[2] = 1; c.tick(1); assert.equal(c.get(g, 1, 1, 0.3).at(2, 0), FAR, 'rebuilt after the ground changed');
  for (let i = 0; i < 20; i++) { c.tick(2 + i); assert.ok(c.get(g, i % 5, i % 3, 1)); }
  assert.ok(c.list.length <= 4);
});
test('a body sweep catches corners that a point line of sight misses', () => {
  const g = grid(['....', '.#..', '....']);
  assert.equal(boxSweep(g, 8, 8, 56, 40, 5, 4), false);
  assert.equal(boxSweep(g, 8, 8, 56, 8, 5, 4), true);
  const wall = grid(['.....', '...#.', '.....']);
  assert.equal(boxSweep(wall, 8, 24, 56, 24, 5, 4), false);
  assert.equal(boxSweep(wall, 8, 24, 56, 24, 5, 4, 16), true, 'stops short of the goal');
});
