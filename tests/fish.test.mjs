import test from 'node:test';
import assert from 'node:assert/strict';
import { B, T, generate, idx, reachable } from '../game/src/rules/worldgen.js';
import { bites, castable, FISH, fishAt, fishFor, FULL, isNight, landFish, sellFish, spotLeft } from '../game/src/rules/fish.js';
import * as S from '../game/src/rules/state.js';
import { Angler } from '../game/src/angler.js';

const world = generate(), LANDS = [B.MEADOW, B.FOREST, B.SNOW, B.DESERT, B.SWAMP, B.ASH, B.COAST];
const fresh = (more) => ({ ...S.newGame(world), ...more }), reload = (s) => S.parseSave(JSON.stringify(s), world);
const WON = { embers: [...S.EMBERS], king: true, won: true };

test('spots: three in every land, on free shore the hero can reach, clear of everything else', () => {
  for (const seed of [undefined, 7919, 15838, 23757, 31676]) {
    const w = generate(seed), shut = w.solid.slice(); for (const i of [...w.gateTiles, ...w.pierTiles]) shut[i] = 1; const early = reachable(shut, w.spawn);
    for (const land of LANDS) assert.equal(w.spots.filter((q) => q.land === land).length, 3, `land ${land}, seed ${seed}`);
    for (const q of w.spots) {
      const i = idx(q.x, q.y); assert.equal(w.biome[i], q.land); assert.ok(!w.solid[i] && (q.land === B.COAST ? w.reach : early)[i], `reach, seed ${seed}`);
      for (const k of [1, 2]) assert.ok([T.WATER, T.DEEP].includes(w.terrain[idx(q.x + q.dx * k, q.y + q.dy * k)]), 'water in front');
      for (const o of [...w.fires, ...w.chests, ...w.npcs, ...w.bottles, w.cat]) assert.ok(Math.hypot(o.x - q.x, o.y - q.y) >= 4, 'two prompts never fight for one key');
      for (const o of w.shrines) assert.ok(Math.hypot(o.x - q.x, o.y - q.y) >= 17, 'no guardian wakes'); for (const o of w.spots) assert.ok(o === q || Math.hypot(o.x - q.x, o.y - q.y) >= 9);
    }
  }
  assert.ok(Math.min(...world.spots.map((q) => Math.hypot(q.x - 128, q.y - 128))) < 40, 'one is close to the village');
});
test('fish: each land has one for any time and one for its own time, and both can be caught', () => {
  assert.equal(FISH.length, 14); assert.equal(new Set(FISH.map((f) => f.id)).size, 14);
  for (const land of LANDS) {
    const own = FISH.filter((f) => f.land === land); assert.equal(own.length, 2); assert.equal(own.filter((f) => !f.when).length, 1); const shy = own.find((f) => f.when), good = shy.when === 'night' ? 0.9 : 0.5, bad = shy.when === 'night' ? 0.5 : 0.9;
    const all = (clock) => new Set(Array.from({ length: 100 }, (_, i) => fishAt(land, clock, i / 100).id)); assert.equal(all(good).size, 2); assert.deepEqual([...all(bad)], [own.find((f) => !f.when).id]);
    assert.ok(shy.worth > own.find((f) => !f.when).worth);
  }
  assert.ok(isNight(0.9) && isNight(0.1) && !isNight(0.3) && !isNight(0.7));
});
test('bites: small tugs first, then one long enough to answer', () => {
  for (let i = 0; i < 200; i++) { const r = (i * 0.618) % 1, p = bites(r, (i * 0.377) % 1); assert.ok(p.at >= 1.4 && p.at <= 5, `${p.at}`); assert.ok(p.nibbles.length <= 2); for (const n of p.nibbles) assert.ok(n > 0.5 && n < p.at - 0.5); assert.ok(p.hold >= 0.8); }
});
test('spots: three fish a day each, and a save does not fill them again', () => {
  const s = fresh(); assert.equal(spotLeft(s, 4), FULL); for (let k = FULL; k > 0; k--) { assert.ok(castable(s, 4)); landFish(s, 4, 'minnow'); assert.equal(spotLeft(s, 4), k - 1); }
  assert.ok(!castable(s, 4) && castable(s, 5)); const back = reload(s); assert.ok(!castable(back, 4)); back.day++; assert.equal(spotLeft(back, 4), FULL);
});
test('catch: the first of a kind is new, all are counted, and Tobias pays once', () => {
  const s = fresh(), worth = FISH.find((f) => f.id === 'minnow').worth; assert.equal(landFish(s, 0, 'minnow').first, true); assert.equal(landFish(s, 1, 'minnow').first, false);
  assert.equal(s.fish.minnow, 2); assert.deepEqual(s.basket, { minnow: 2 }); assert.equal(sellFish(s), worth * 2); assert.equal(s.coins, worth * 2); assert.deepEqual(s.basket, {}); assert.equal(sellFish(s), 0); assert.equal(s.fish.minnow, 2, 'the book remembers');
  for (let i = 0; i < 2000; i++) landFish(s, 2, 'minnow'); assert.equal(s.basket.minnow, 999); assert.equal(reload(s).basket.minnow, 999);
});
test('fish saves: older ones start empty, and broken ones are cleaned', () => {
  const old = fresh(); delete old.fish; delete old.basket; delete old.spots; const s = reload(old); assert.deepEqual([s.fish, s.basket, s.spots], [{}, {}, {}]);
  const raw = { ...fresh(), fish: { minnow: 3.7, shark: 4, trout: -2, perch: 'x', __proto__: null }, basket: -5, spots: { 0: [1, 9], 1: [7, 1], 2: 'x', 99: [1, 1], 3: [1, -4], x: [1, 1] } };
  const t = reload(raw); assert.deepEqual(t.fish, { minnow: 3 }); assert.deepEqual(t.basket, {}); assert.deepEqual(t.spots, { 0: [1, FULL] });
  for (const bad of [null, 7, 'x', [1, 2], { minnow: {} }]) { const q = reload({ ...fresh(), fish: bad, spots: bad, basket: bad }); assert.deepEqual([q.fish, q.basket, q.spots], [{}, {}, {}]); }
  const sea = FISH.find((f) => f.land === B.COAST).id; assert.deepEqual(reload({ ...fresh(), fish: { [sea]: 1 } }).fish, {}); assert.deepEqual(reload({ ...fresh(WON), fish: { [sea]: 1 } }).fish, { [sea]: 1 });
});
test('book: the coast and its fish stay a secret until the ending', () => {
  assert.equal(fishFor(fresh()).length, 12); assert.equal(fishFor(fresh(WON)).length, 14); assert.ok(!fishFor(fresh()).some((f) => f.land === B.COAST));
});

/** The world without a screen, as far as fishing needs it. */
function shore(seed = 0.5) {
  const real = Math.random; Math.random = () => seed; const out = new Set(), keys = new Set(), q = world.spots[0], sp = () => { const s = {}; for (const k of ['setOrigin', 'setAlpha', 'setVisible', 'setTint', 'setScale', 'setFlipX']) s[k] = () => s; out.add(s); return s; };
  const G = { world, state: fresh(), out, axis: { x: 0, y: 0 }, got: [], tips: [], time0: 0, take: sp, give(s) { assert.ok(out.delete(s), 'given back once'); }, frame() {}, place() {}, tint() {}, sound: { play() {} }, fx: { play() {}, burst() {} }, ui: { float() {}, toast(t) { G.got.push(t); } }, hintText(t) { G.tips.push(t); }, teach() {}, save() { G.saved = true; }, levelUp() {},
    input: { axis: () => G.axis, take: (...a) => a.some((k) => keys.delete(k)), say: (a) => a }, press: (k) => keys.add(k), player: { x: q.x * 16 + 8, y: q.y * 16 + 8, mode: 'walk', dir: 0, hold(i) { this.mode = 'item'; this.icon = i; } } };
  G.angler = new Angler(G); G.run = (sec, done) => { for (let t = 0; t < sec; t += 1 / 60) { G.angler.update(1 / 60); G.angler.draw(); if (done?.()) return true; } return false; }; G.end = () => { Math.random = real; }; return G;
}
test('angler: pulling on the bite lands a fish; too soon or too late does not, and nothing is left on screen', () => {
  for (const [when, caught] of [['bite', 1], ['soon', 0], ['late', 0]]) {
    const G = shore(), A = G.angler; G.press('attack'); A.start(0); assert.ok(A.on); G.run(0.5); assert.ok(A.on, 'the key that started it does not pull');
    if (when === 'bite') { assert.ok(G.run(8, () => A.biting)); G.press('interact'); } else if (when === 'soon') G.press('attack'); else { G.run(8, () => A.biting); G.run(2); }
    G.run(0.2); assert.equal(Object.values(G.state.fish).reduce((a, b) => a + b, 0), caught, when); assert.ok(!A.on); assert.equal(G.out.size, 0); assert.equal(spotLeft(G.state, 0), FULL - caught, 'a lost fish costs nothing'); assert.equal(G.player.mode, caught ? 'item' : 'walk'); G.end();
  }
});
test('angler: walking, a hit, or leaving stops it', () => {
  for (const stop of [(G) => { G.axis = { x: 1, y: 0 }; }, (G) => { G.player.mode = 'hurt'; }, (G) => G.angler.stop()]) {
    const G = shore(), A = G.angler; A.start(0); G.run(0.6); assert.ok(A.on); stop(G); G.run(0.1); assert.ok(!A.on); assert.equal(G.out.size, 0); assert.notEqual(G.player.mode, 'fish'); A.stop(); G.end();
  }
});
test('angler: a sword charge held from before does not fire after the cast', () => {
  const G = shore(); G.player.charge = 0.7; G.angler.start(0); assert.equal(G.player.charge, 0); G.angler.stop(); G.end();
});
test('spots: on the real island none sits beside a camp', () => {
  for (const q of world.spots) for (const c of world.camps) assert.ok(Math.hypot(c.x - q.x, c.y - q.y) >= 5.5, `spot ${q.x},${q.y}`);
});
test('angler: walking keys held from before do not end the cast at once', () => {
  const G = shore(); G.axis = { x: 0, y: 1 }; G.angler.start(0); G.run(0.2); assert.ok(G.angler.on); G.end();
});
