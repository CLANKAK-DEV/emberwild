import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { generate, BIOME_NAMES } from '../game/src/rules/worldgen.js';
import * as S from '../game/src/rules/state.js';
import { FISH } from '../game/src/rules/fish.js';

const world = generate(), ids = S.GOALS.map((g) => g.id);
const fresh = (more) => ({ ...S.newGame(world), ...more });
const all = (n) => Array.from({ length: n }, (_, i) => i);
const names = (s, found = 0) => S.newGoals(s, world, found).map((g) => g.id);
// The smallest progress that earns each goal, and the same progress one step short.
const CASES = {
  fire: [{ fires: [0, 5] }, { fires: [0] }],
  fires: [{ fires: all(world.main.fires) }, { fires: all(world.main.fires - 1) }],
  lands: [{ met: BIOME_NAMES.slice(1).map((n) => 'z:' + n.slice(0, 18)) }, { met: ['elder', 'z:Hearthvale', ...BIOME_NAMES.slice(2).map((n) => 'z:' + n.slice(0, 18))] }],
  map: [{}, {}, 95, 94],
  chests: [{ chests: all(20) }, { chests: all(19) }],
  allchests: [{ chests: all(world.main.chests) }, { chests: all(world.main.chests - 1) }],
  cat: [{ quests: { cat: { n: 1, done: false } } }, { quests: { cat: { n: 0, done: false } } }],
  quests: [{ quests: { horns: { n: 6, done: true }, petals: { n: 0, done: true }, cat: { n: 1, done: true } } }, { quests: { horns: { n: 6, done: true }, petals: { n: 0, done: true }, cat: { n: 1, done: false } } }],
  kills: [{ kills: 100 }, { kills: 99 }],
  level: [{ level: 10 }, { level: 9 }],
  sword: [{ sword: 3 }, { sword: 2 }],
  flame: [{ embers: ['snow'] }, { embers: [] }],
  flames: [{ embers: [...S.EMBERS] }, { embers: S.EMBERS.slice(1) }],
  clean: [{ clean: true }, { clean: false }],
  won: [{ king: true, won: true }, { king: true, won: false }],
  fish: [{ fish: { minnow: 1 } }, { fish: {} }],
  allfish: [{ fish: Object.fromEntries(FISH.slice(0, 12).map((f) => [f.id, 1])) }, { fish: Object.fromEntries(FISH.slice(1).map((f) => [f.id, 1])) }],
  tide: [{ tide: true }, { tide: false }],
  shore: [{ chests: all(world.chests.length).slice(world.main.chests) }, { chests: all(world.chests.length - 1).slice(world.main.chests) }],
  bottles: [{ quests: { bottles: { n: 0, done: true } }, bottles: [0, 1, 2] }, { quests: { bottles: { n: 0, done: false } }, bottles: [0, 1, 2] }],
};

test('goals: there are twenty, and a new adventure has none', () => {
  assert.equal(ids.length, 20); assert.equal(new Set(ids).size, 20); assert.deepEqual(Object.keys(CASES).sort(), [...ids].sort());
  assert.deepEqual(names(fresh()), []); assert.deepEqual(fresh().goals, []);
});

test('goals: each is won at its exact number, not one step before', () => {
  for (const [id, [yes, no, a = 0, b = 0]] of Object.entries(CASES)) {
    assert.ok(names(fresh(yes), a).includes(id), `${id} should be won`); assert.ok(!names(fresh(no), b).includes(id), `${id} came too early`);
  }
});

test('goals: each is announced once and then kept, even when the number goes down', () => {
  const s = fresh({ level: 10 }); assert.deepEqual(names(s), ['level']); assert.deepEqual(names(s), []); s.level = 3; assert.deepEqual(names(s), []); assert.deepEqual(s.goals, ['level']);
});

test('goals: progress never shows more than is needed', () => {
  for (const g of S.GOALS) for (const s of [fresh(), fresh({ kills: 5000, level: 20, chests: all(44), fires: all(18), embers: [...S.EMBERS], sword: 3 })]) { const [n, need] = S.goalCount(g, s, world, 100); assert.ok(Number.isInteger(n) && n >= 0 && n <= need, `${g.id}: ${n}/${need}`); }
});

test('goals: a save keeps them, and an older save earns what it already did', () => {
  const s = fresh({ goals: ['cat', 'clean'], clean: true }), back = S.parseSave(JSON.stringify(s), world); assert.deepEqual(back.goals, ['cat', 'clean']); assert.equal(back.clean, true);
  const old = fresh({ level: 10, xp: 0, embers: ['snow'] }); delete old.goals; delete old.clean;
  const o = S.parseSave(JSON.stringify(old), world); assert.deepEqual(o.goals, []); assert.equal(o.clean, false); assert.deepEqual(names(o).sort(), ['flame', 'level']);
  for (const goals of ['cat', 5, null, {}, ['nope', 7, null, { id: 'cat' }, 'cat', 'cat', '__proto__']]) { const q = S.parseSave(JSON.stringify({ ...fresh(), goals, clean: 'yes' }), world); assert.ok(q.goals.every((g) => ids.includes(g)) && q.goals.length <= 1); assert.equal(q.clean, false); }
});

test('goals: every icon exists', () => {
  const f = JSON.parse(readFileSync(new URL('../game/assets/atlas.json', import.meta.url))).frames, have = new Set(Array.isArray(f) ? f.map((q) => q.filename) : Object.keys(f));
  for (const g of S.GOALS) assert.ok(have.has(g.icon), `${g.id}: ${g.icon}`);
});
