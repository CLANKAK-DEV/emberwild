import test from 'node:test';
import assert from 'node:assert/strict';
import { B, generate } from '../game/src/rules/worldgen.js';
import { FISH, fishFor, held, landFish, sellFish, worthOf } from '../game/src/rules/fish.js';
import { cookFish, MEALS, mealPower, tickMeal } from '../game/src/rules/meals.js';
import * as S from '../game/src/rules/state.js';
import { mealText, TALK } from '../game/src/content.js';
import { Player } from '../game/src/player.js';

const world = generate(), fresh = (more) => ({ ...S.newGame(world), ...more }), reload = (s) => S.parseSave(JSON.stringify(s), world);
const WON = { embers: [...S.EMBERS], king: true, won: true }, by = (land, when) => FISH.find((f) => f.land === land && !!f.when === when);

test('basket: it knows each fish, and Tobias buys one kind or all of them', () => {
  const s = fresh(); landFish(s, 0, 'minnow'); landFish(s, 0, 'minnow'); landFish(s, 1, 'mooncarp'); assert.deepEqual(s.basket, { minnow: 2, mooncarp: 1 }); assert.equal(held(s), 3);
  const all = worthOf(s), two = worthOf(s, 'minnow'); assert.equal(two, 2 * FISH[0].worth); assert.equal(sellFish(s, 'minnow'), two); assert.deepEqual(s.basket, { mooncarp: 1 }); assert.equal(s.coins, two);
  assert.equal(sellFish(s), all - two); assert.equal(s.coins, all); assert.deepEqual(s.basket, {}); assert.equal(sellFish(s), 0); assert.equal(sellFish(s, 'koi'), 0); assert.equal(s.coins, all); assert.equal(s.fish.minnow, 2, 'the book remembers');
});
test('basket: a 1.9 save, which kept only the worth, is paid out once', () => {
  const back = reload({ ...fresh(), coins: 10, basket: 47 }); assert.equal(back.coins, 57); assert.deepEqual(back.basket, {}); assert.equal(reload(back).coins, 57);
  for (const bad of [-5, 'x', null, [3], NaN, { shark: 2, minnow: -1, koi: 'x', trout: 1.9, constructor: 4 }]) { const q = reload({ ...fresh(), coins: 10, basket: bad }); assert.equal(q.coins, 10); assert.deepEqual(q.basket, bad?.trout ? { trout: 1 } : {}); }
  assert.ok(reload({ ...fresh(), basket: 1e12 }).coins <= 999999); assert.ok(reload({ ...fresh(), basket: { minnow: 1e12 } }).basket.minnow <= 999);
  assert.deepEqual(reload({ ...fresh(), basket: { herring: 2 } }).basket, {}); assert.deepEqual(reload({ ...fresh(WON), basket: { herring: 2 } }).basket, { herring: 2 });
});
test('meals: every fish makes one, each land has its own kind, and the shy fish is stronger and lasts longer', () => {
  assert.deepEqual(Object.keys(MEALS).sort(), FISH.map((f) => f.id).sort()); const kinds = new Set();
  for (let land = B.MEADOW; land <= B.COAST; land++) { const a = MEALS[by(land, false).id], b = MEALS[by(land, true).id]; assert.equal(a.kind, b.kind); kinds.add(a.kind); assert.ok(b.n > a.n && b.time > a.time); assert.ok(a.time >= 120 && b.time <= 360); }
  assert.equal(kinds.size, 7); const words = FISH.map((f) => mealText(f.id)); assert.equal(new Set(words).size, 14); for (const w of words) assert.ok(w && !/undefined|NaN/.test(w), w);
});
test('meals: cooking uses one fish, a new meal replaces the old one, and it runs out once', () => {
  const s = fresh({ basket: { minnow: 1, koi: 2 } }); assert.equal(cookFish(s, 'trout'), false); assert.equal(s.meal, null); assert.equal(mealPower(s, 'heal'), 0);
  assert.ok(cookFish(s, 'minnow')); assert.deepEqual(s.basket, { koi: 2 }); assert.equal(mealPower(s, 'heal'), MEALS.minnow.n); assert.equal(mealPower(s, 'sword'), 0);
  assert.ok(cookFish(s, 'koi')); assert.deepEqual(s.basket, { koi: 1 }); assert.equal(mealPower(s, 'heal'), 0); assert.equal(mealPower(s, 'sword'), MEALS.koi.n);
  assert.equal(tickMeal(s, MEALS.koi.time - 1), false); assert.equal(tickMeal(s, 2), true); assert.equal(s.meal, null); assert.equal(tickMeal(s, 2), false);
});
test('meals: a save keeps the time left, and broken ones are cleaned', () => {
  const s = fresh({ basket: { koi: 1 } }); cookFish(s, 'koi'); tickMeal(s, 40.5); assert.deepEqual(reload(s).meal, { id: 'koi', t: MEALS.koi.time - 40.5 }); const old = fresh(); delete old.meal; assert.equal(reload(old).meal, null);
  for (const bad of [1, 'koi', [], {}, { id: 'koi' }, { id: 'koi', t: -3 }, { id: 'koi', t: 'x' }, { id: 'shark', t: 9 }, { id: 'constructor', t: 9 }, { id: 'starpike', t: 9 }]) assert.equal(reload({ ...fresh(), meal: bad }).meal, null, JSON.stringify(bad));
  assert.equal(reload({ ...fresh(), meal: { id: 'koi', t: 1e9 } }).meal.t, MEALS.koi.time); assert.equal(reload({ ...fresh(WON), meal: { id: 'starpike', t: 9 } }).meal.id, 'starpike');
});

/** The hero without a screen. */
function hero(more = {}) {
  const sp = () => new Proxy({}, { get: (t, k) => (k === 'then' ? undefined : () => sp()) }), nil = new Proxy({}, { get: () => () => {} });
  const G = { state: fresh({ hp: 20, ...more }), settings: { easy: false }, take: sp, frame() {}, place() {}, tint() {}, tintFlash() {}, sound: nil, fx: nil, ui: { float() {}, toast: (t) => G.said.push(t) }, said: [], hintText() {}, freeze() {}, shake() {}, terrainAt: () => G.ground || 0, grid: { solid: new Uint8Array(65536), w: 256, h: 256 }, targets: () => [], shots: [], died: 0, playerDied() { G.died++; }, save() {},
    input: { ax: { x: 0, y: 0 }, keys: new Set(), axis: () => G.input.ax, take: (...k) => k.some((q) => G.input.keys.delete(q)), isDown: () => false, mouse: {} } };
  G.player = new Player(G); G.player.x = G.player.y = 2000; return G;
}
const ate = (id) => ({ meal: { id, t: 100 } });
test('meals: the healing one works in a fight, and stops at full health', () => {
  const G = hero({ hp: 5, ...ate('mooncarp') }); for (let t = 0; t < 30; t += 0.05) { G.player.calm = 0; G.player.update(0.05); } const got = G.state.hp - 5; assert.ok(got >= 2 && got <= 6, `${got}`);
  const H = hero({ hp: 5 }); for (let t = 0; t < 30; t += 0.05) { H.player.calm = 0; H.player.update(0.05); } assert.equal(H.state.hp, 5);
});
test('meals: thick skin takes less, but never nothing', () => {
  const hit = (id, dmg) => { const G = hero(id ? ate(id) : {}); G.player.hurt(dmg, 0, 0); return 20 - G.state.hp; };
  assert.equal(hit(null, 4), 4); assert.equal(hit('trout', 4), 3); assert.equal(hit('silverfin', 4), 2); assert.equal(hit('silverfin', 1), 1);
});
test('meals: the coast one gets you up once, and only once', () => {
  const G = hero({ hp: 2, ...ate('starpike') }); G.player.hurt(5, 0, 0); assert.equal(G.died, 0); assert.ok(!G.player.dead); assert.equal(G.state.hp, MEALS.starpike.n * 4); assert.equal(G.state.meal, null); assert.ok(G.player.inv >= 1.5);
  G.player.inv = 0; G.state.hp = 1; G.player.hurt(5, 0, 0); assert.equal(G.died, 1); assert.equal(G.state.hp, 0);
});
test('meals: faster feet and sooner rolls', () => {
  const run = (id) => { const G = hero(id ? ate(id) : {}); G.input.ax = { x: 1, y: 0 }; for (let i = 0; i < 60; i++) G.player.update(1 / 60); return G.player.x; };
  assert.ok(run('mossback') > run(null) + 5); assert.ok(run('lantern') > run('mossback'));
  const cd = (id) => { const G = hero(id ? ate(id) : {}); G.input.keys.add('roll'); G.player.update(1 / 60); return Math.max(...G.player.rolls); }; assert.ok(cd('whisker') < cd(null)); assert.ok(cd('eel') < cd('whisker')); assert.ok(cd('eel') > 0.34, 'never one endless roll');
});
test('stall: selling one kind never moves the cursor to Sell them all, whatever is left', () => {
  const nil = new Proxy({}, { get: () => () => {} }), s = fresh({ met: ['merchant'], basket: { minnow: 1, trout: 2, koi: 1 } });
  const G = { state: s, sound: nil, save() {}, ui: { modal: null, toast() {}, close() {}, dialog() {}, menu(m) { this.modal = { ...m, sel: Math.min(m.sel || 0, m.items.length - 1) }; } } }, row = () => G.ui.modal.items[G.ui.modal.sel].label;
  TALK.merchant(G); G.ui.modal.items[4].pick(); assert.equal(G.ui.modal.items.length, 5);
  for (const next of ['Ember Koi x1', 'Back']) { G.ui.modal.sel = G.ui.modal.items.findIndex((q) => /Trout|Koi/.test(q.label)); G.ui.modal.items[G.ui.modal.sel].pick(); assert.equal(row(), next); } assert.deepEqual(s.basket, { minnow: 1 });
  G.ui.modal.items[1].pick(); assert.equal(row(), 'Sell my fish'); assert.deepEqual(s.basket, {});
});
