import test from 'node:test';
import assert from 'node:assert/strict';
import { Foe } from '../game/src/foes.js';
import { Fx } from '../game/src/fx.js';
import { Player } from '../game/src/player.js';
import { generate, idx, T } from '../game/src/rules/worldgen.js';
import * as S from '../game/src/rules/state.js';
import { sim, open } from './foesim.mjs';

const ANGLE = [Math.PI / 2, -Math.PI / 2, Math.PI, 0]; // the way a foe looks: down, up, left, right
const from = (e, side) => ANGLE[e.dir] + Math.PI + side; // heading of a blow that lands `side` radians off its front
const shell = (at = [8, 6], hero = [12, 6]) => { const G = sim(Foe, open(24, 14), { hero }), e = G.spawn('shellback', ...at); e.set('hunt'); e.notice(G.player); return [G, e]; };

test('shellback: blows from the front do nothing, from the side and behind they land', () => {
  for (let dir = 0; dir < 4; dir++) for (const [side, lands] of [[0, false], [0.9, false], [-0.9, false], [1.6, true], [-1.6, true], [Math.PI, true]]) {
    const [, e] = shell(); e.dir = dir; assert.equal(e.hurt(10, from(e, side), 95), lands, `looking ${dir}, ${side}`); assert.equal(e.hp, e.maxHp - (lands ? 10 : 0));
  }
});
test('shellback: on its back after a charge, every blow lands until it is up again', () => {
  const [G, e] = shell(); e.cool = 0;
  assert.ok(G.run(6, () => e.mode === 'act'), 'it charges'); assert.equal(e.hurt(1, from(e, 0), 95), false, 'guarded while charging');
  assert.ok(G.run(3, () => e.mode === 'rest')); assert.ok(e.tipped); let time = 0;
  for (let i = 0; i < 3; i++) { assert.equal(e.hurt(1, from(e, 0), 95), true); G.run(0.2); } // hits do not put it back on its feet
  G.run(4, () => { time += e.tipped ? 1 / 60 : 0; return !e.tipped; }); assert.ok(time > 0.4 && time < 1.6, `open for ${time + 0.6}`); assert.equal(e.hurt(1, from(e, 0), 95), false);
});
test('shellback: a whirl tips it over, even from the front', () => {
  const [, e] = shell(); assert.equal(e.hurt(1, from(e, 0), 210), true); assert.ok(e.tipped); assert.equal(e.hp, e.maxHp - 1);
});
test('shellback: a hero who runs round it finds its side before it turns', () => {
  const [G, e] = shell([12, 7], [14, 7]); e.cool = 99; G.run(1); let sides = 0, n = 0, a = Math.atan2(G.player.y - e.y, G.player.x - e.x);
  G.run(3, () => { a += 94 / 24 / 60; G.player.x = e.x + Math.cos(a) * 24; G.player.y = e.y + Math.sin(a) * 24; n++; if (!e.guards(a + Math.PI)) sides++; });
  assert.ok(sides / n > 0.25, `${sides} of ${n} frames`);
  G.run(1.2); assert.ok(e.guards(a + Math.PI), 'a hero who stands still is faced again');
});
test('shellback: a stopped blow wakes it, and its camp', () => {
  const G = sim(Foe, open(24, 14), { hero: [22, 12] }), camp = {}, a = G.spawn('shellback', 4, 4, camp), b = G.spawn('shellback', 6, 4, camp);
  a.hurt(5, from(a, 0), 95); assert.equal(a.mode, 'hunt'); assert.equal(b.mode, 'hunt'); assert.equal(a.hp, a.maxHp);
});
test('octopus: it marks the hero\'s place first, then charged water stays there, wider in the shallows', () => {
  for (const [ground, r] of [[T.SAND, 20], [T.SHOAL, 30]]) {
    const G = sim(Foe, open(24, 14), { hero: [12, 6] }); G.world = { terrain: new Uint8Array(65536).fill(ground) };
    const e = G.spawn('octopus', 7, 6); assert.ok(G.run(8, () => G.zones.length), 'it attacks'); const [z] = G.zones, at = { x: G.player.x, y: G.player.y };
    assert.ok(Math.hypot(z.x - at.x, z.y - at.y) < 1); assert.equal(z.r, r); assert.ok(z.delay >= 0.6, 'time to leave'); assert.equal(G.pools.length, 0);
    z.hit(z); assert.equal(G.pools.length, 1); assert.equal(G.pools[0].r, r); assert.ok(Math.hypot(e.x - at.x, e.y - at.y) > 40, 'it keeps its distance');
  }
});
test('octopus: several never fill the ground with water faster than it dries', () => {
  const G = sim(Foe, open(24, 18), { hero: [12, 9] }); for (let i = 0; i < 3; i++) G.spawn('octopus', 7, 7 + i);
  G.run(20); assert.ok(G.zones.length >= 5 && G.zones.length <= 22, `${G.zones.length} in 20 s`);
});
test('charged water: hurts inside it, not outside, not for ever, and not on safe ground', () => {
  const s = { setOrigin() { return s; }, setRotation() { return s; }, setFlipX() { return s; }, setAlpha() { return s; }, setTint() { return s; } }, hits = []; let given = 0, safe = false;
  const G = { player: { x: 0, y: 0, hurt(d) { hits.push(d); return true; } }, take: () => s, takeDisc: () => s, give() { given++; }, frame() {}, place() {}, setDisc() {}, safeAt: () => safe, sound: { play() {} } }, fx = new Fx(G);
  const run = (sec) => { for (let i = 0; i < sec * 60; i++) fx.update(1 / 60); return hits.splice(0).length; };
  fx.pool(0, 0, 20, 3, 4); G.player.x = 24; assert.equal(run(0.5), 0); G.player.x = 15; assert.ok(run(0.5)); safe = true; assert.equal(run(0.5), 0); safe = false; run(1.7); assert.equal(run(1), 0, 'dry'); assert.equal(fx.pools.length, 0); assert.ok(given >= 1);
  for (let i = 0; i < 12; i++) fx.pool(i, 0, 20, 3, 4); assert.ok(fx.pools.length <= 6); fx.clear(); assert.equal(fx.pools.length, 0);
});
test('coast foes: numbers fit a hero who has finished the story', () => {
  const w = generate(), s = { ...S.newGame(w), level: 12, sword: 3 };
  for (const k of ['shellback', 'octopus']) { const e = S.ENEMIES[k], kill = Math.ceil(e.hp / S.power(s)), live = Math.ceil(S.maxHp(s) / e.dmg); assert.ok(kill >= 2 && kill <= 5, `${k}: ${kill}`); assert.ok(live >= 5 && live <= 12, `${k}: ${live}`); }
});
test('coast camps: both kinds live there on every island, octopuses nearer the shallows, no stand-ins left', () => {
  for (const seed of [undefined, 7919, 15838, 23757, 31676]) {
    const w = generate(seed), camps = w.camps.slice(w.main.camps), wet = (k) => { const l = camps.filter((c) => c.kind === k); assert.ok(l.length >= 2, `${k} on ${w.seed}`); let n = 0; for (const c of l) for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) if (w.terrain[idx(c.x + x, c.y + y)] === T.SHOAL) n++; return n / l.length; };
    assert.ok(camps.every((c) => ['shellback', 'octopus'].includes(c.kind) && c.count <= 2)); assert.ok(wet('octopus') > wet('shellback'));
  }
});
test('shellback: a real sword swing meets the same shell whichever way it looks', () => {
  for (let dir = 0; dir < 4; dir++) for (const side of [-1, 1]) for (const [off, lands] of [[1.0, false], [1.4, true]]) {
    const [G, e] = shell(); e.dir = dir; const a = ANGLE[dir] + side * off, s = { ...S.newGame(generate()), sword: 0 };
    const P = Object.assign(Object.create(Player.prototype), { G, x: e.x + Math.cos(a) * 14, y: e.y + Math.sin(a) * 14, aim: a + Math.PI, hitSet: new Set() });
    Object.assign(G, { state: s, targets: () => [e], cutArea() {} }); P.slash(26, 3.2, 1, 95);
    assert.equal(e.hp < e.maxHp, lands, `looking ${dir}, ${side * off} off its front`);
  }
});
test('shellback: it turns late after it gets up, too', () => {
  const [G, e] = shell([12, 7], [14, 7]); e.cool = 99; G.run(1); assert.equal(e.dir, 3);
  G.player.x = e.x; G.player.y = e.y - 30; G.run(0.2); e.hurt(1, from(e, 0), 210); assert.ok(e.tipped); G.run(3, () => !e.tipped); e.cool = 99;
  G.player.x = e.x; G.player.y = e.y - 30; const t = G.run(2, () => e.dir === 1); assert.ok(t > 0.3 && t < 1, `turned after ${t}`);
});
