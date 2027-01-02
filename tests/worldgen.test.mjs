import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { generate, reachable, idx, W, H, DEFAULT_SEED, B, T, P, PROPS, terrainSolid } from '../game/src/rules/worldgen.js';
import { Rng } from '../game/src/rules/rng.js';
import { DECO, DECALS, propOffset } from '../game/src/rules/dress.js';

const digest = (w) => createHash('sha1').update(w.terrain).update(w.prop).update(JSON.stringify([w.fires, w.chests, w.camps])).digest('hex');

function check(w) {
  const near = (x, y) => w.reach[idx(x, y + 1)];
  for (const s of w.shrines) assert.ok(w.reach[idx(s.x, s.y + 3)], `shrine ${s.id} (seed ${w.seed})`);
  for (const f of w.fires) assert.ok(near(f.x, f.y), `fire ${f.name} (seed ${w.seed})`);
  for (const c of w.chests) assert.ok(near(c.x, c.y), `chest ${c.id} (seed ${w.seed})`);
  for (const p of w.npcs) assert.ok(near(p.x, p.y), `npc ${p.id} (seed ${w.seed})`);
  assert.ok(w.cat && w.reach[idx(w.cat.x, w.cat.y)], `cat (seed ${w.seed})`);
  assert.equal(w.solid[idx(w.spawn.x, w.spawn.y)], 0, 'spawn is free');
  // The throne can only be entered through the gate.
  const shut = w.solid.slice(); for (const i of w.gateTiles) shut[i] = 1;
  const ash = w.shrines[4], closed = reachable(shut, w.spawn);
  assert.equal(closed[idx(ash.x, ash.y)], 0, `gate can be bypassed (seed ${w.seed})`);
  for (const s of w.shrines.slice(0, 4)) assert.ok(closed[idx(s.x, s.y + 3)], `${s.id} needs the gate (seed ${w.seed})`);
  for (const q of [...w.fires, ...w.chests]) assert.ok(closed[idx(q.x, q.y + 1)], `poi behind gate (seed ${w.seed})`);
  for (const c of w.camps) {
    assert.ok(w.reach[idx(c.x, c.y)]);
    assert.ok(Math.hypot(c.x - 128, c.y - 128) >= 26, 'village is safe');
  }
  // The sea always closes the map, so the player can never leave it.
  for (let i = 0; i < W; i++) for (const [x, y] of [[i, 0], [i, H - 1], [0, i], [W - 1, i]]) assert.equal(w.solid[idx(x, y)], 1);
}

test('PRNG sequence is pinned', () => {
  const r = new Rng(1);
  assert.deepEqual([r.int(0, 999), r.int(0, 999), r.int(0, 999)], [627, 2, 527]);
});

test('shipped world: complete, reachable, deterministic', () => {
  const a = generate(DEFAULT_SEED);
  check(a);
  assert.equal(digest(a), digest(generate(DEFAULT_SEED)));
  assert.ok(a.fires.length >= 10, `fires ${a.fires.length}`);
  assert.ok(a.chests.length >= 36, `chests ${a.chests.length}`);
  assert.ok(a.ruins.length >= 8, `ruins ${a.ruins.length}`);
  assert.ok(a.camps.length >= 90, `camps ${a.camps.length}`);
  const count = (p) => a.prop.reduce((n, v, i) => n + (v === p && a.reach.length && [1, -1, W, -W].some((d) => a.reach[i + d]) ? 1 : 0), 0);
  assert.ok(count(P.glowcap) >= 20, 'enough reachable glowcaps for the herbalist quest');
  assert.ok(count(P.ore) >= 45, `enough reachable ore for every sword tier: ${count(P.ore)}`);
  const wolves = a.camps.filter((c) => c.kind === 'beast').length;
  assert.ok(wolves >= 5, `wolf camps ${wolves}`);
});

test('every biome has room to explore', () => {
  const w = generate(DEFAULT_SEED), n = {};
  for (let i = 0; i < W * H; i++) if (w.reach[i]) n[w.biome[i]] = (n[w.biome[i]] || 0) + 1;
  for (const b of [B.MEADOW, B.FOREST, B.SNOW, B.DESERT, B.SWAMP, B.ASH]) assert.ok(n[b] > 1500, `biome ${b}: ${n[b]}`);
});

test('solid grid matches terrain and props', () => {
  const w = generate(DEFAULT_SEED);
  for (let i = 0; i < W * H; i++) if (terrainSolid(w.terrain[i]) || PROPS[w.prop[i]]?.solid) assert.equal(w.solid[i], 1);
  assert.ok(w.terrain.includes(T.BRIDGE), 'roads bridge water');
});

test('seed sweep: 40 other islands are all completable', () => {
  const seen = new Set();
  for (let s = 1; s <= 40; s++) { const w = generate(s * 7919); check(w); seen.add(digest(w)); }
  assert.equal(seen.size, 40);
});

// Saves refer to these by position and id. The hash was taken before the scenery pass was written.
test('scenery moves no saved place', () => {
  const w = generate(DEFAULT_SEED);
  const places = [w.fires, w.chests, w.camps, w.shrines, w.houses, w.gate, w.gateTiles, w.npcs, w.cat, w.ruins];
  const keys = ['fires', 'chests', 'camps', 'shrines', 'houses', 'gate', 'gateTiles', 'npcs', 'cat', 'ruins'];
  const json = JSON.stringify(Object.fromEntries(keys.map((k, i) => [k, w.main[k] ? places[i].slice(0, w.main[k]) : places[i]]))); // the coast adds its own at the end
  assert.equal(createHash('sha1').update(json).digest('hex'), '010d7d6c592e3807c2731af7bc9a0d2dc06362cb');
});

test('drawing offsets are deterministic, small, and zero for walls', () => {
  for (let k = 0; k < 500; k++) {
    const x = (k * 7) % W, y = (k * 13) % H;
    for (const p of [P.tree, P.rock, P.flower]) {
      const [dx, dy] = propOffset(p, x, y);
      assert.deepEqual(propOffset(p, x, y), [dx, dy]);
      assert.ok(Math.abs(dx) <= 6 && Math.abs(dy) <= 5);
    }
    assert.ok(Math.abs(propOffset(P.tree, x, y)[0]) <= 4);
    assert.deepEqual(propOffset(P.ruin, x, y), [0, 0]);
  }
  const a = generate(DEFAULT_SEED), b = generate(DEFAULT_SEED);
  assert.deepEqual([a.deco, a.mark, a.prop, a.landmarks], [b.deco, b.mark, b.prop, b.landmarks]);
  assert.ok(a.deco.every((d) => d < DECO.length) && a.mark.every((m) => m < DECALS.length));
});

test('scenery and landmarks close no path and keep off the roads', () => {
  for (const seed of [DEFAULT_SEED, ...Array.from({ length: 12 }, (_, i) => (i + 1) * 7919)]) {
    const bare = generate(seed, { bare: true }), w = generate(seed);
    for (let i = 0; i < W * H; i++) {
      if (bare.reach[i] && !w.solid[i]) assert.ok(w.reach[i], `tile ${i % W},${(i / W) | 0} was cut off (seed ${seed})`);
      if (w.terrain[i] === T.PATH || w.terrain[i] === T.BRIDGE) assert.equal(w.solid[i], bare.solid[i], `road blocked (seed ${seed})`);
      if (w.deco[i] || w.mark[i]) assert.notEqual(w.terrain[i], T.PATH);
    }
    for (const m of w.landmarks) for (const q of m.pieces) {
      const t = w.terrain[idx(q.tx, q.ty)];
      assert.ok(t !== T.PATH && t !== T.BRIDGE, `${m.kind} stands on a road (seed ${seed})`);
      if (q.solid) for (let k = 0; k < q.w; k++) assert.equal(w.solid[idx(q.tx + k, q.ty)], 1, `${m.kind} can be walked through (seed ${seed})`);
    }
    for (const c of w.camps) if (!bare.solid[idx(c.x, c.y)]) assert.equal(w.solid[idx(c.x, c.y)], 0, 'a camp was built over');
  }
});

test('every region has landmarks and its own small props', () => {
  const w = generate(DEFAULT_SEED);
  for (const b of [B.MEADOW, B.FOREST, B.SNOW, B.DESERT, B.SWAMP, B.ASH]) {
    assert.ok(w.landmarks.filter((m) => m.biome === b).length >= 2, `biome ${b} landmarks`);
    const kinds = new Set();
    for (let i = 0; i < W * H; i++) if (w.biome[i] === b) { if (w.deco[i]) kinds.add(DECO[w.deco[i]].f); if (w.mark[i]) kinds.add(DECALS[w.mark[i]]); }
    assert.ok(kinds.size >= 6, `biome ${b} has ${kinds.size} small props`);
  }
});
