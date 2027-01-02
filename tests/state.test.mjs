import test from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../game/src/rules/worldgen.js';
import * as S from '../game/src/rules/state.js';

const world = generate();
const fresh = () => S.newGame(world);

test('balance: hits to kill and hits to survive stay in range', () => {
  // [enemy, level and sword a player realistically has when meeting it]
  for (const [kind, level, sword] of [['slime', 1, 0], ['beast', 2, 0], ['mushling', 2, 0], ['crawler', 3, 0], ['frostjaw', 4, 1], ['stomper', 5, 1], ['toxic', 4, 1], ['imp', 8, 2], ['skull', 9, 2]]) {
    const s = { ...fresh(), level, sword }, e = S.ENEMIES[kind];
    const kill = Math.ceil(e.hp / S.power(s)), live = Math.ceil(S.maxHp(s) / e.dmg);
    assert.ok(kill >= 2 && kill <= 5, `${kind}: ${kill} hits to kill`);
    assert.ok(live >= 5 && live <= 12, `${kind}: ${live} hits to survive`);
  }
  for (const [id, n, level, sword] of [['forest', 0, 4, 0], ['snow', 1, 6, 1], ['desert', 2, 8, 2], ['swamp', 3, 10, 2], ['ash', 4, 12, 3]]) {
    const s = { ...fresh(), level, sword }, hits = Math.ceil(S.bossStats(id, n).maxHp / S.power(s));
    // Measured in play: 15-40 hits ended in about 10 seconds. 40-80 gives a real fight without becoming a slog.
    assert.ok(hits >= 40 && hits <= 80, `${id}: ${hits} hits`);
  }
});

test('levels: xp carries over, health refills, cap holds', () => {
  const s = fresh(); s.hp = 1;
  assert.equal(S.gainXp(s, S.xpToNext(1) + 3), 1);
  assert.deepEqual([s.level, s.xp, s.hp], [2, 3, S.maxHp(s)]);
  S.gainXp(s, 1e7);
  assert.deepEqual([s.level, s.xp], [S.MAX_LEVEL, 0]);
});

test('damage rounds once and never drops below 1', () => {
  assert.equal(S.damage(0.1, 1, 0, 1).amount, 1);
  assert.deepEqual(S.damage(10, 1, 0.5, 1), { crit: false, amount: 10 });
  assert.equal(S.damage(10, 1, 0.5, 0).amount, 18);
});

test('quests: accept, progress, hand in exactly once', () => {
  const s = fresh();
  assert.deepEqual(S.questEvent(s, 'kill', 'beast'), [], 'kills before accepting do not count');
  S.startQuest(s, 'horns');
  let ready = [];
  for (let i = 0; i < 9; i++) ready.push(...S.questEvent(s, 'kill', 'beast'));
  assert.deepEqual(ready, ['horns']);
  assert.equal(S.questState(s, 'horns'), 'ready');
  assert.ok(S.finishQuest(s, 'horns'));
  assert.equal(S.finishQuest(s, 'horns'), null);
  assert.equal(s.coins, 90);
  s.petals = 7; S.startQuest(s, 'petals');
  assert.ok(S.finishQuest(s, 'petals'));
  assert.equal(s.petals, 1);
});

test('shop and smith never overspend', () => {
  const s = fresh();
  assert.equal(S.buy(s, 'vessel'), false);
  s.coins = 5000; s.ore = 100;
  assert.ok(S.buy(s, 'vessel') && S.buy(s, 'vessel'));
  assert.equal(S.buy(s, 'vessel'), false, 'limited stock');
  while (S.upgradeSword(s));
  assert.equal(s.sword, S.SWORDS.length - 1);
  assert.ok(s.coins >= 0 && s.ore >= 0);
  assert.equal(S.buy(s, 'nope'), false);
});

test('potions: only when hurt, only when carried', () => {
  const s = fresh();
  assert.equal(S.drinkPotion(s), false);
  s.hp = 1; assert.ok(S.drinkPotion(s)); assert.equal(s.hp, 17);
  s.potions = 0; assert.equal(S.drinkPotion(s), false);
});

test('save round-trips mid-quest', () => {
  const s = fresh();
  Object.assign(s, { level: 5, xp: 12, coins: 77, ore: 3, embers: ['snow'], fires: [0, 2], lastFire: 2, chests: [1, 4], hp: 9, clock: 0.8, x: 130 * 16, y: 140 * 16 });
  S.startQuest(s, 'horns'); S.questEvent(s, 'kill', 'beast');
  const bits = new Uint8Array(4096); bits[5] = bits[4095] = 1; s.explored = S.encodeExplored(bits);
  assert.deepEqual(S.parseSave(JSON.stringify(s), world), s);
});

test('damaged and hostile saves are repaired or refused', () => {
  for (const bad of ['', '{', 'null', '[]', '42', '{"v":99}', JSON.stringify({ ...fresh(), seed: 5 })]) assert.equal(S.parseSave(bad, world), null);
  const s = S.parseSave(JSON.stringify({
    ...fresh(), hp: 1e99, level: -4, coins: 'lots', potions: 500, sword: 77, embers: ['forest', 'forest', 'x', { a: 1 }], fires: [99, -1, 1.5], lastFire: 42,
    x: 'NaN', y: null, quests: { horns: { n: 1e9, done: 'yes' }, evil: {} }, bought: { vessel: 99, __proto__: 1 }, explored: 'zz', clock: -3.25,
  }), world);
  assert.ok(s);
  assert.deepEqual([s.level, s.coins, s.sword, s.embers, s.fires, s.lastFire], [1, 0, 3, ['forest'], [0], 0]);
  assert.ok(s.hp <= S.maxHp(s) && s.potions <= S.maxPotions(s) && s.clock >= 0 && s.clock < 1);
  assert.deepEqual(Object.keys(s.quests), ['horns']);
  assert.ok(Number.isFinite(s.x) && Number.isFinite(s.y));
  const wall = S.parseSave(JSON.stringify({ ...fresh(), x: 3, y: 3 }), world);
  assert.equal(Math.floor(wall.x / 16), world.fires[0].x, 'a save inside the sea wakes at the hearth');
});

test('a save with every heart vessel keeps them all', () => {
  const s = fresh(); s.vessels = 5;
  assert.equal(S.parseSave(JSON.stringify(s), world).vessels, 5);
});

test('odd save values never throw', () => {
  const nasty = { toString: 1, valueOf: 1 };
  for (const k of Object.keys(fresh())) assert.doesNotThrow(() => S.parseSave(JSON.stringify({ ...fresh(), [k]: nasty }), world), k);
  assert.ok(S.parseSave(JSON.stringify({ ...fresh(), met: Array.from({ length: 9999 }, (_, i) => `t${i}`) }), world).met.length <= 64);
});

test('save: a position that scenery now covers moves to open ground close by, others stay exact', () => {
  const s = fresh(), base = { ...s, embers: [...S.EMBERS], king: true, won: true, x: 1845.3, y: 2140.7 }, ok = (q) => world.reach[Math.floor(q.y / 16) * 256 + Math.floor(q.x / 16)];
  assert.ok(ok(base), 'test position is open');
  const kept = S.parseSave(JSON.stringify(base), world); assert.deepEqual([kept.x, kept.y], [base.x, base.y]);
  let tried = 0;
  for (let i = 0; i < world.solid.length; i += 7) {
    const tx = i % 256, ty = (i / 256) | 0, beside = [i - 1, i + 1, i - 256, i + 256].some((j) => world.reach[j]);
    if (world.reach[i] || !beside || world.shrines.some((q) => Math.hypot(q.x - tx, q.y - ty) < 24)) continue;
    const q = S.parseSave(JSON.stringify({ ...base, x: tx * 16 + 3, y: ty * 16 + 3 }), world); tried++;
    assert.ok(ok(q), `${tx},${ty} is open`); assert.ok(Math.hypot(q.x / 16 - tx, q.y / 16 - ty) < 3, `${tx},${ty} stays close`);
  }
  assert.ok(tried > 200, `${tried} positions tried`);
});

test('save files: an adventure written to a file comes back the same', () => {
  const s = { ...fresh(), level: 6, coins: 345, day: 3, embers: ['forest'], fires: [0, 2] }, f = S.writeFile(s);
  assert.equal(f.name, 'emberwild-level-6-day-3.json'); assert.ok(f.text.length < S.FILE_MAX);
  assert.deepEqual(S.readFile(f.text, world).state, S.parseSave(JSON.stringify(s), world)); assert.equal(S.readFile(f.text, world).error, undefined);
  assert.deepEqual(S.readFile('\uFEFF' + f.text + '\r\n', world).state.coins, 345, 'some programs add a mark at the start');
});
test('save files: a wrong file gives a clear reason and no adventure', () => {
  const big = JSON.stringify({ ...fresh(), met: ['x'.repeat(S.FILE_MAX)] });
  for (const bad of ['', 'hello', '{', 'null', '[]', '7', '"x"', '{}', '\u0000\u0001PNG', big, null, undefined]) { const r = S.readFile(bad, world); assert.equal(r.state, undefined); assert.match(r.error, /not an Emberwild save/); }
  assert.match(S.readFile(JSON.stringify({ ...fresh(), v: S.SAVE_VERSION + 1 }), world).error, /newer version/);
  assert.match(S.readFile(JSON.stringify({ ...fresh(), seed: world.seed + 1 }), world).error, /another island/);
});
test('save files: an edited file is corrected, and cannot touch anything else', () => {
  const r = S.readFile(`{"v":1,"seed":${world.seed},"level":999,"coins":-5,"hp":1e99,"__proto__":{"hacked":1},"constructor":{"x":1},"bought":{"__proto__":{"hacked":1}},"evil":"<script>"}`, world).state;
  assert.equal(r.level, S.MAX_LEVEL); assert.equal(r.coins, 0); assert.ok(r.hp <= S.maxHp(r)); assert.equal({}.hacked, undefined); assert.equal(r.hacked, undefined); assert.ok(!('evil' in r)); assert.deepEqual(Object.keys(r), Object.keys(fresh()));
});
