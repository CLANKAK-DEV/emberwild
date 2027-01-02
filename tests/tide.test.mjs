import test from 'node:test';
import assert from 'node:assert/strict';
import { Boss } from '../game/src/bosses.js';
import { Player } from '../game/src/player.js';
import { B, generate, idx, reachable, T } from '../game/src/rules/worldgen.js';
import { Rng } from '../game/src/rules/rng.js';
import { makeWave, waveHits, WAVE } from '../game/src/rules/waves.js';
import * as S from '../game/src/rules/state.js';

const world = generate(), { main } = world;
const fresh = (more) => ({ ...S.newGame(world), ...more });
const reload = (s) => S.parseSave(JSON.stringify(s), world);
const HOME = { embers: [...S.EMBERS], king: true, won: true };
const RIM = 150;

test('waves: the gap can always be reached on foot before the wave arrives', () => {
  for (let turn = 0; turn < 4; turn++) for (let x = -140; x <= 140; x += 10) for (let y = -140; y <= 140; y += 10) for (const pick of [0, 0.3, 0.7, 0.999]) {
    if (Math.hypot(x, y) > 143) continue;
    const w = makeWave((turn * Math.PI) / 2, x, y, RIM, pick), u = x * Math.cos(w.a) + y * Math.sin(w.a), v = y * Math.cos(w.a) - x * Math.sin(w.a);
    const need = Math.max(0, Math.abs(v - w.gap) - (WAVE.half - 6)) / 94, time = WAVE.warn + Math.max(0, u - WAVE.thick + RIM * WAVE.from) / WAVE.fast;
    assert.ok(need + 0.25 < time, `${x},${y}: ${need.toFixed(2)} s to run, ${time.toFixed(2)} s left`); assert.ok(need > 0, 'standing still is never safe');
    assert.ok(Math.hypot(u, w.gap) < 148 || Math.abs(u) > 130, `gap inside the ring: ${u},${w.gap}`);
  }
});
test('waves: they hurt on the crest only, never in the gap, and a roll gets through', () => {
  const w = { ...makeWave(0, 0, 0, RIM, 0.5), at: 0 };
  assert.ok(waveHits(w, 0, w.gap + 60)); assert.ok(!waveHits(w, 0, w.gap)); assert.ok(!waveHits(w, 0, w.gap + WAVE.half - 6)); assert.ok(!waveHits(w, 20, w.gap + 60)); assert.ok(!waveHits(w, -20, w.gap + 60));
  assert.ok((WAVE.thick * 2) / WAVE.slow < 0.3, 'a roll keeps the hero safe for 0.3 s');
});
test('waves: every spot in the ring is crossed, right up to the fire', () => {
  for (let turn = 0; turn < 4; turn++) for (let d = 0; d < 360; d += 5) for (const r of [60, 120, 144]) {
    const x = Math.cos((d * Math.PI) / 180) * r, y = Math.sin((d * Math.PI) / 180) * r, w = makeWave((turn * Math.PI) / 2, x, y, RIM, 0.3); let hit = false;
    for (; w.at <= RIM * WAVE.from; w.at += 1.5) hit ||= waveHits(w, x, y); assert.ok(hit, `${turn}: ${d} degrees, ${r} px`);
  }
});

/** A court without a screen: enough of the scene to run a whole fight. */
function court(state, { level = 0, seed = 5 } = {}) {
  const r = new Rng(seed); Math.random = () => r.next(); const c = world.court, out = new Set(); let secured = 0;
  const sprite = () => { const s = { scaleX: 1 }; for (const k of ['setOrigin', 'setAlpha', 'setTint', 'setVisible', 'setFlipX', 'setScale']) s[k] = () => s; out.add(s); return s; };
  const G = {
    world, state, out, hits: 0, zones: 0, shots: [], enemies: [], kinds: new Set(), settings: { flash: true }, tokens: 0, time0: 0, ui: { title() {}, modal: null }, sound: { play() {}, music() {} }, shake() {}, freeze() {}, save() {}, grid: { solid: world.solid, w: 256, h: 256 }, flyGrid: { solid: world.solid, w: 256, h: 256 },
    take: sprite, takeDisc: sprite, give(s) { assert.ok(out.delete(s), 'given back once'); }, frame(s, f) { G.kinds.add(f); }, place() {}, setDisc() {}, tintFlash() {}, shoot(q) { G.shots.push(q); }, spawn(kind, x, y) { const e = { kind, x, y, mode: '', die() { this.gone = true; } }; G.enemies.push(e); return e; }, secure() { secured++; }, bossDown(id) { G.down = id; }, get secured() { return secured; },
    fx: { play() {}, burst() {}, drop() {}, clearZones() {}, pool() { G.pools = (G.pools || 0) + 1; }, zone(x, y, rr, delay, hit) { G.zones++; hit(); } },
    player: { x: c.x * 16 + 8, y: c.y * 16 + 90, vx: 0, vy: 0, hw: 5, hh: 4, inv: 0, dead: false, hurt() { if (this.inv > 0) return false; this.inv = 0.95; G.hits++; return true; } },
  };
  G.boss = new Boss(G, 'tide', level);
  G.run = (sec, done) => { for (let i = 0; i < sec * 60; i++) { G.player.inv = Math.max(0, G.player.inv - 1 / 60); G.boss.update(1 / 60); if (!G.boss.gone) G.boss.draw(); if (done?.()) return (i + 1) / 60; } return null; };
  return G;
}
test('Tide Queen: she wakes, sends waves, and every move runs in both halves of the fight', () => {
  const G = court(fresh({ ...HOME, level: 13, sword: 3 })), b = G.boss; G.run(0.1); assert.ok(b.awake); let waves = 0, last = null, most = 0;
  const watch = () => { const n = b.waves.length; most = Math.max(most, n); const w = b.waves[n - 1]; if (w && w !== last) { waves++; last = w; } assert.ok(Number.isFinite(b.x + b.y) && Math.hypot(b.x - b.cx, b.y - b.cy) <= RIM); };
  G.run(40, () => { watch(); }); assert.ok(waves >= 4, `${waves} waves`); assert.ok(most <= 3); assert.ok(G.zones > 4 && G.shots.length > 4); assert.ok(G.hits > 3, 'a hero who stands still is hit');
  for (const f of ['idle', 'walk', 'shoot', 'loop']) assert.ok([...G.kinds].some((k) => k.startsWith(`boss/tide/${f}/`)), f);
  const slow = Math.max(0, ...b.waves.map((w) => w.speed)); b.hp = b.maxHp * 0.4; const calm = waves; G.run(40, () => { watch(); for (const w of b.waves) if (w.hard) assert.equal(w.speed, WAVE.fast); }); assert.equal(b.phase, 2); assert.ok(waves - calm > calm * 0.9 && slow <= WAVE.fast);
});
test('Tide Queen: the waves never stay away for long', () => {
  for (let seed = 1; seed <= 8; seed++) for (const low of [false, true]) {
    const G = court(fresh({ ...HOME, level: 13 }), { seed }), b = G.boss; G.run(0.1); if (low) b.hp = b.maxHp * 0.4; let dry = 0;
    G.run(60, () => { dry = b.waves.length ? 0 : dry + 1 / 60; assert.ok(dry < 17, `seed ${seed}: ${dry.toFixed(1)} s without a wave`); });
  }
});
test('Tide Queen: the water that is drawn is the water that hurts', () => {
  const G = court(fresh({ ...HOME, level: 13 })), b = G.boss; G.run(0.1); let seen = 0;
  for (let k = 0; k < 80; k++) {
    b.calmSea(); G.player.x = b.cx + ((k * 37) % 200) - 100; G.player.y = b.cy + ((k * 53) % 200) - 100; b.wave((k % 4) * Math.PI / 2, false); const w = b.waves[0], drawn = []; w.wait = 0; w.at = 0;
    G.place = (s, x, y) => drawn.push(w.down ? x - b.cx : y - 4 - b.cy); b.drawSea(); const v = (q) => (q - w.gap * (w.down ? -Math.sin(w.a) : Math.cos(w.a))), half = w.down ? 8 : 7.5, body = w.down ? 5 : 4;
    for (const side of [-1, 1]) { const near = Math.min(...drawn.map((q) => v(q) * side).filter((q) => q > 0)) - half; if (Math.abs(near) > 90) continue; seen++; assert.ok(Math.abs(near - (WAVE.half - 5 + body)) <= 1.5, `${k}: water from ${near}`); }
  }
  assert.ok(seen > 100, `${seen}`);
});
test('Tide Queen: when she falls the waves stop at once and every drawing is given back', () => {
  const G = court(fresh({ ...HOME, level: 13 })), b = G.boss; assert.ok(G.run(60, () => b.waves.some((w) => w.wait <= 0)), 'a wave is rolling');
  assert.ok(b.hurt(1e9, 0, 0)); assert.equal(b.waves.length, 0); assert.equal(G.secured, 1); const hits = G.hits; G.run(4, () => G.down); assert.equal(G.down, 'tide'); assert.equal(G.hits, hits); assert.equal(G.out.size, 0, 'nothing left behind');
  const again = court(fresh(HOME), { level: 2 }); again.run(20); again.boss.remove(); assert.equal(again.out.size, 0, 'nor after leaving in the middle');
});
test('Tide Queen: a fair fight for a hero who comes from the King', () => {
  const s = fresh({ ...HOME, level: 13, sword: 3 }), q = S.bossStats('tide', 4), blows = q.maxHp / S.power(s), hits = S.maxHp(s) / q.dmg;
  assert.ok(blows >= 60 && blows <= 85, `${blows} blows`); assert.ok(hits >= 8 && hits <= 12, `${hits} hits`);
});
test('court: her place is the sixth shrine, the older five keep theirs', () => {
  assert.deepEqual(world.shrines.map((q) => q.id), ['forest', 'snow', 'desert', 'swamp', 'ash', 'tide']); assert.equal(main.shrines, 5); const q = world.shrines[5]; assert.deepEqual([q.x, q.y, q.biome], [world.court.x, world.court.y, B.COAST]);
});
test('tide: won only by a hero who finished the story; old saves simply have not met her', () => {
  assert.equal(reload(fresh({ ...HOME, tide: true })).tide, true); assert.equal(reload(fresh({ tide: true })).tide, false); assert.equal(reload(fresh({ ...HOME, tide: 1 })).tide, false);
  const old = fresh(HOME); delete old.tide; delete old.bottles; const s = reload(old); assert.equal(s.tide, false); assert.deepEqual(s.bottles, []);
  assert.ok(!S.canRematch(s, 'tide')); s.tide = true; assert.ok(S.canRematch(s, 'tide')); S.winRematch(s, 'tide', 1, 61); assert.deepEqual(reload(s).again, { tide: { n: 1, best: 61 } }); assert.deepEqual(reload({ ...s, tide: false }).again, {});
  assert.ok(S.hasGift(s, 'tide') && !S.hasGift(fresh(HOME), 'tide')); assert.deepEqual(s.embers, S.EMBERS, 'she holds no flame');
});
test('gift: rolls carry farther, by about a third', () => {
  const far = (tide) => { const s = fresh({ ...HOME, tide }), none = { solid: new Uint8Array(65536), w: 256, h: 256 }, sp = () => { const q = {}; for (const k of ['setOrigin', 'setAlpha', 'setRotation']) q[k] = () => q; return q; };
    const G = { state: s, grid: none, terrainAt: () => T.SAND, take: sp, sound: { play() {} }, fx: { play() {}, burst() {} }, calm: false, input: { axis: () => ({ x: 1, y: 0 }), take: (k) => k === 'roll' && !rolled && (rolled = true), isDown: () => false, mouse: {} } }; let rolled = false;
    const P = new Player(G); P.teleport(1000, 1000); for (let i = 0; i < 19; i++) P.update(1 / 60); return P.x - 1000; };
  const a = far(false), b = far(true); assert.ok(a > 40, `${a}`); assert.ok(b / a > 1.2 && b / a < 1.45, `${b / a}`);
});
test('bottles: three, on open ground near the water, on every island', () => {
  for (const seed of [undefined, 7919, 15838, 23757, 31676]) {
    const w = generate(seed), cook = w.npcs.at(-1); assert.equal(cook.id, 'sailor'); assert.equal(w.main.npcs, 6); assert.ok(w.reach[idx(cook.x, cook.y + 1)]); assert.equal(w.bottles.length, 3);
    for (const q of [cook, ...w.bottles]) assert.equal(w.biome[idx(q.x, q.y)], B.COAST); const shut = w.solid.slice(); for (const i of w.pierTiles) shut[i] = 1; const r = reachable(shut, w.spawn);
    w.bottles.forEach((q, i) => { assert.ok(w.reach[idx(q.x, q.y)] && !r[idx(q.x, q.y)]); for (const o of w.bottles.slice(0, i)) assert.ok(Math.hypot(o.x - q.x, o.y - q.y) >= 10); });
  }
});
test('bottles: the task is asked for, counted, paid once, and survives a save', () => {
  const s = fresh(HOME), st = () => S.questState(s, 'bottles'); assert.equal(st(), 'new'); S.startQuest(s, 'bottles'); assert.equal(st(), 'active'); s.bottles.push(0, 2); assert.equal(S.questCount(s, 'bottles'), 2);
  assert.deepEqual(reload(s).bottles, [0, 2]); assert.equal(S.finishQuest(s, 'bottles'), null); s.bottles.push(1); assert.equal(st(), 'ready'); const coins = s.coins; assert.ok(S.finishQuest(s, 'bottles')); assert.ok(s.coins > coins); assert.equal(S.finishQuest(s, 'bottles'), null);
  const back = reload(s); assert.equal(S.questState(back, 'bottles'), 'done'); assert.deepEqual(reload({ ...s, bottles: [0, 0, 7, -1, 'x', 1.5] }).bottles, [0]); const early = reload({ ...s, won: false }); assert.deepEqual([early.bottles, early.quests.bottles], [[], undefined]);
});
test('achievements: three new ones, shown only after the ending, and the village ones unchanged', () => {
  const before = S.goalsFor(fresh()), after = S.goalsFor(fresh(HOME)); assert.equal(before.length, 15); assert.deepEqual(after.slice(15).map((g) => g.id), ['tide', 'shore', 'bottles']);
  assert.ok(!before.some((g) => /coast|tide|sea/i.test(g.name + g.text)), 'no hint before the ending');
  const g = S.GOALS.find((q) => q.id === 'quests'), s = fresh(HOME); for (const id of ['horns', 'petals', 'cat']) s.quests[id] = { n: 9, done: true }; assert.deepEqual(S.goalCount(g, s, world, 0), [3, 3]); delete s.quests.cat; s.quests.bottles = { n: 0, done: true }; assert.deepEqual(S.goalCount(g, s, world, 0), [2, 3]);
});
