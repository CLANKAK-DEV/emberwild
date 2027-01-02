import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generate, reachable, idx, W, H, B, T } from '../game/src/rules/worldgen.js';
import { DECO, DECALS } from '../game/src/rules/dress.js';
import * as S from '../game/src/rules/state.js';

const world = generate(), { main } = world;
const sha = (v) => createHash('sha1').update(JSON.stringify(v)).digest('hex');
const closed = (w) => { const shut = w.solid.slice(); for (const i of w.pierTiles) shut[i] = 1; return reachable(shut, w.spawn); };
const fresh = (more) => ({ ...S.newGame(world), ...more });
const reload = (s) => S.parseSave(JSON.stringify(s), world);
const HOME = { embers: [...S.EMBERS], king: true, won: true };

// Taken from version 1.7.0, before the coast existed: every tile outside the south-east corner, and every numbered place.
test('coast: the old island is exactly as it was', () => {
  const out = []; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (x < 180 || y < 180) { const i = idx(x, y); out.push([world.terrain[i], world.biome[i], world.prop[i], world.solid[i], world.reach[i], DECO[world.deco[i]]?.f || '', DECALS[world.mark[i]] || ''].join()); }
  assert.equal(sha(out), 'f202f6bd194a04478c4dd52e07a749c4d1d00933');
  assert.deepEqual(main, { fires: 18, chests: 44, camps: 226, shrines: 5, npcs: 6 });
  assert.equal(sha([world.fires.slice(0, main.fires), world.chests.slice(0, main.chests), world.camps.slice(0, main.camps)]), 'cd45091d040369c492bdfef0dd14904c31239a34');
});
test('coast: the pier is the only way in, on every island', () => {
  for (const seed of [undefined, ...Array.from({ length: 24 }, (_, i) => (i + 1) * 7919)]) {
    const w = generate(seed), shut = closed(w), at = (i) => w.biome[i] === B.COAST;
    let land = 0; for (let i = 0; i < W * H; i++) if (at(i)) { if (w.reach[i]) land++; assert.equal(shut[i], 0, `tile ${i % W},${(i / W) | 0} without the pier (seed ${w.seed})`); }
    assert.ok(land > 900, `room to explore: ${land} (seed ${w.seed})`);
    for (const q of [...w.fires.slice(0, w.main.fires), ...w.chests.slice(0, w.main.chests)]) assert.ok(shut[idx(q.x, q.y + 1)], 'the old places never need the pier');
    for (const i of w.pierTiles) assert.ok(w.reach[i] && w.terrain[i] === T.BRIDGE);
  }
});
test('coast: two fires, five chests, foes and a clear court', () => {
  const on = (q) => world.biome[idx(q.x, q.y)] === B.COAST, fires = world.fires.slice(main.fires), chests = world.chests.slice(main.chests), camps = world.camps.slice(main.camps);
  assert.equal(fires.length, 2); assert.equal(chests.length, 5); assert.ok(camps.length >= 6, `camps ${camps.length}`);
  for (const q of [...fires, ...chests]) assert.ok(on(q) && world.reach[idx(q.x, q.y + 1)]);
  for (const c of camps) { assert.ok(on(c) && world.reach[idx(c.x, c.y)]); for (const f of fires) assert.ok(Math.hypot(f.x - c.x, f.y - c.y) >= 8); }
  for (const list of [world.fires, world.chests, world.camps]) list.forEach((q, i) => assert.equal(q.id, i));
  const { court } = world; for (let y = -8; y <= 8; y++) for (let x = -8; x <= 8; x++) if (Math.hypot(x, y) < 6) assert.equal(world.solid[idx(court.x + x, court.y + y)], 0, 'nothing stands in the court');
  assert.ok(camps.every((c) => Math.hypot(c.x - court.x, c.y - court.y) >= 14));
});
test('coast: it looks like a coast', () => {
  const kinds = new Set(), terrain = new Set();
  for (let i = 0; i < W * H; i++) if (world.biome[i] === B.COAST) { terrain.add(world.terrain[i]); if (world.deco[i]) kinds.add(DECO[world.deco[i]].f); if (world.mark[i]) kinds.add(DECALS[world.mark[i]]); }
  for (const t of [T.SAND, T.SHOAL, T.STONE]) assert.ok(terrain.has(t)); assert.ok(kinds.size >= 8, `${kinds.size} small props`);
  const marks = world.landmarks.filter((m) => m.biome === B.COAST).map((m) => m.kind); assert.ok(marks.includes('ship') && marks.length >= 2, marks.join());
});
test('coast: achievements still mean the main island', () => {
  const g = (id) => S.GOALS.find((q) => q.id === id), lands = ['Hearthvale Meadows', 'Whisperwood', 'Frostpeak', 'Sunscar Desert', 'Mirefen'].map((n) => 'z:' + n.slice(0, 18));
  const s = fresh({ met: [...lands, 'z:The Sunken Coast'] }); assert.deepEqual(S.goalCount(g('lands'), s, world, 0), [5, 6]);
  s.fires = [0, 18, 19]; assert.deepEqual(S.goalCount(g('fires'), s, world, 0), [1, 18]); s.chests = [1, 44, 45]; assert.deepEqual(S.goalCount(g('allchests'), s, world, 0), [1, 44]);
});
test('coast: a save may use the coast only once the flame is home', () => {
  const f = world.fires[main.fires], there = { x: f.x * 16 + 8, y: (f.y + 2) * 16 + 8, fires: [0, 1, 18], lastFire: 18, chests: [3, 44] };
  const yes = reload(fresh({ ...there, ...HOME })); assert.deepEqual([yes.fires, yes.lastFire, yes.chests, yes.x, yes.y], [[0, 1, 18], 18, [3, 44], there.x, there.y]);
  for (const more of [{}, { ...HOME, won: false }]) { const no = reload(fresh({ ...there, ...more })); assert.deepEqual([no.fires, no.lastFire, no.chests], [[0, 1], 0, [3]]); assert.ok(no.x < 180 * 16, 'not left behind the pier'); }
});
