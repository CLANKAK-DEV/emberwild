import test from 'node:test';
import assert from 'node:assert/strict';
import { Foe } from '../game/src/foes.js';
import { mayAttack, spreadPush, Buckets } from '../game/src/rules/pack.js';
import { boxFree } from '../game/src/rules/motion.js';
import { sim, open, U } from './foesim.mjs';

const dist = (G, e) => Math.hypot(G.player.x - e.x, G.player.y - e.y);
const inWall = (e) => !boxFree(e.grid.solid, e.grid.w, e.grid.h, e.x, e.y, e.hw, e.hh);
const ALL = ['slime', 'beast', 'stomper', 'mushling', 'kappa', 'bat', 'shellback', 'octopus'];

test('a foe gets round a U-shaped wall to the hero', () => {
  for (const kind of ['slime', 'beast', 'stomper']) {
    const G = sim(Foe, U, { hero: [13, 5] }), e = G.spawn(kind, 8, 5);
    e.set('hunt'); e.notice(G.player); // it saw where the hero went
    const t = G.run(8, () => { assert.ok(!inWall(e)); return dist(G, e) < 20 || e.mode === 'tell'; });
    assert.ok(t, `${kind} still ${dist(G, e) | 0} px away`);
  }
});
test('foes squeeze through a one-tile gap without wedging each other', () => {
  const rows = open(16, 11); for (let y = 1; y < 10; y++) if (y !== 5) rows[y] = '#......T.......#';
  const G = sim(Foe, rows, { hero: [12, 5] }), through = new Set();
  for (let i = 0; i < 3; i++) { const e = G.spawn('slime', 4, 4 + i); e.set('hunt'); e.notice(G.player); }
  G.run(12, () => { for (const e of G.enemies) if (e.x > 8 * 16) through.add(e); return through.size === 3; });
  assert.equal(through.size, 3);
});
test('a foe that cannot see the hero does not notice them', () => {
  const G = sim(Foe, U, { hero: [13, 5] }), e = G.spawn('beast', 8, 5);
  G.run(0.1); assert.equal(e.mode, 'idle');
});
test('after losing sight a foe goes to the last seen place, looks around, then goes home', () => {
  const G = sim(Foe, open(24, 12), { hero: [9, 6] }), e = G.spawn('beast', 4, 2), seen = new Set();
  G.run(0.2); assert.equal(e.mode, 'hunt');
  for (let y = 1; y < 11; y++) G.grid.solid[y * 24 + 11] = 1; // a full wall, with the hero now behind it
  G.player.x = 13 * 16 + 8;
  const last = { x: e.sx, y: e.sy }, facings = new Set(); let near = 999;
  G.run(14, () => { seen.add(e.mode); if (e.mode === 'look') facings.add(e.dir); if (e.mode === 'look') near = Math.min(near, Math.hypot(e.x - last.x, e.y - last.y)); return e.mode === 'idle' && seen.has('home'); });
  assert.ok(seen.has('look') && seen.has('home'), [...seen].join());
  assert.ok(near < 14, `looked ${near} px from the last seen place`);
  assert.equal(facings.size, 4, 'looks all four ways');
  assert.ok(Math.hypot(e.x - e.hx, e.y - e.hy) < 40);
});
test('friends who lose the hero together all start looking, without shoving for one spot', () => {
  const G = sim(Foe, open(24, 12), { hero: [9, 6] }); for (let i = 0; i < 3; i++) G.spawn('beast', 3, 4 + i * 2);
  G.run(0.2); for (let y = 1; y < 11; y++) G.grid.solid[y * 24 + 11] = 1; G.player.x = 13 * 16 + 8;
  const looked = new Set(); const t = G.run(14, () => { for (const e of G.enemies) if (e.mode === 'look') looked.add(e); return looked.size === 3; });
  assert.ok(t && t < 5, `after ${t}`);
});
test('a lost hero is searched for at the style\'s own pace', () => {
  for (const [kind, limit] of [['slime', 78 * 0.45], ['kappa', 40 * 0.8], ['beast', 50]]) {
    const G = sim(Foe, open(24, 12), { hero: [9, 6] }), e = G.spawn(kind, 3, 6);
    e.set('hunt'); e.notice(G.player); for (let y = 1; y < 11; y++) G.grid.solid[y * 24 + 7] = 1;
    let most = 0, x = e.x, y = e.y; G.run(2, () => { most = Math.max(most, Math.hypot(e.x - x, e.y - y) * 60); x = e.x; y = e.y; });
    assert.ok(most <= limit + 1, `${kind}: ${most} px/s`);
  }
});
test('safe ground ends the hunt for walkers and for night shades', () => {
  for (const [kind, want] of [['beast', 'home'], ['shade', 'idle']]) {
    const G = sim(Foe, open(24, 14), { hero: [12, 7] }), e = G.spawn(kind, 7, 7);
    G.run(0.5); assert.notEqual(e.mode, 'idle'); G.safeAt = () => true; G.run(2);
    assert.ok(e.mode === want || (want === 'home' && e.mode === 'idle'), `${kind}: ${e.mode}`); assert.equal(G.tokens, 0);
  }
});
test('calm ends the hunt at once', () => {
  const G = sim(Foe, open(16, 10), { hero: [8, 5] }), e = G.spawn('beast', 4, 5);
  G.run(0.2); G.calm = true; G.step(); assert.ok(e.mode === 'home' || e.mode === 'idle', e.mode); assert.equal(G.tokens, 0);
});
test('a group waiting for its turn spreads round the hero', () => {
  const G = sim(Foe, open(24, 18), { hero: [12, 9] });
  for (let i = 0; i < 5; i++) { const e = G.spawn('beast', 6, 8 + (i % 3)); e.set('hunt'); e.notice(G.player); }
  G.run(3);
  let sum = 0, n = 0;
  G.run(6, () => {
    const a = G.enemies.map((e) => Math.atan2(e.y - G.player.y, e.x - G.player.x)).sort((p, q) => p - q);
    let big = a[0] + Math.PI * 2 - a[a.length - 1]; for (let i = 1; i < a.length; i++) big = Math.max(big, a[i] - a[i - 1]);
    sum += big; n++;
  });
  assert.ok(sum / n < (170 * Math.PI) / 180, `widest empty arc ${((sum / n) * 180) / Math.PI} deg`);
});
test('turns are fair and never more than two attack at once', () => {
  const G = sim(Foe, open(24, 18), { hero: [12, 9] });
  for (let i = 0; i < 6; i++) G.spawn('beast', 6 + i * 2, 5);
  const attacks = new Map(); let most = 0;
  G.run(30, () => { most = Math.max(most, G.tokens); for (const e of G.enemies) if (e.mode === 'tell' && e.t === 0) attacks.set(e, (attacks.get(e) || 0) + 1); assert.equal(G.tokens, G.enemies.filter((e) => e.token).length); });
  assert.ok(most <= 2);
  assert.equal(attacks.size, 6); assert.ok(Math.min(...attacks.values()) >= 3, [...attacks.values()].join());
});
test('tokens come back after death, removal, a hit and lost sight', () => {
  for (const [what, end] of [
    ['death', (G, e) => e.hurt(999, 0, 0)], ['removal', (G, e) => { e.gone = true; }], ['hit', (G, e) => e.hurt(1, 0, 0)],
    ['calm', (G) => { G.calm = true; }], ['gone far', (G) => { G.player.x += 4000; }],
  ]) for (const phase of ['tell', 'act']) {
    const G = sim(Foe, open(24, 18), { hero: [12, 9] }), e = G.spawn('beast', 10, 9);
    G.state = { kills: 0, level: 1, xp: 0, quests: {} };
    assert.ok(G.run(3, () => e.mode === phase), `${what}: reached ${phase}`); assert.equal(G.tokens, 1);
    end(G, e); if (what === 'calm' || what === 'gone far') G.run(2); else G.step(); // an announced attack still lands
    assert.equal(G.tokens, 0, `${what} during ${phase}`);
  }
});
test('no attack is started into a wall or a tree', () => {
  const rows = open(16, 10); rows[5] = '#.......T......#';
  for (const kind of ['beast', 'mushling', 'kappa', 'stomper']) {
    const G = sim(Foe, rows, { hero: [10, 5] }), e = G.spawn(kind, 6, 5);
    e.set('hunt'); e.notice(G.player); e.cool = 0;
    G.run(6, () => { if (e.mode === 'tell' && e.t === 0) assert.ok(e.lineOfAttack(G.player, dist(G, e)), kind); });
  }
});
test('a cornered ranged foe does not grind against the wall', () => {
  const G = sim(Foe, open(16, 10), { hero: [3, 3] }), e = G.spawn('kappa', 1, 1);
  G.run(1);
  let flips = 0, last = e.dir;
  G.run(4, () => { if (e.dir !== last) { flips++; last = e.dir; } assert.ok(!inWall(e)); });
  assert.ok(flips <= 8, `${flips} facing changes`); assert.ok(dist(G, e) > 40, 'got out of the corner');
});
test('every attack style fights in the open and nobody ends inside a wall', () => {
  for (const kind of ALL) {
    const G = sim(Foe, open(24, 18), { hero: [12, 9] }); for (let i = 0; i < 3; i++) G.spawn(kind, 8, 7 + i);
    let tells = 0; G.run(12, () => { for (const e of G.enemies) { if (e.mode === 'tell' && e.t === 0) tells++; assert.ok(!inWall(e) && Number.isFinite(e.x + e.y)); } });
    assert.ok(tells >= 3, `${kind}: ${tells}`);
  }
});
test('a waiting foe turns away from its neighbours', () => {
  const me = { x: 50, y: 0, mode: 'hunt', side: 1 }, other = { x: 49, y: 10, mode: 'hunt' };
  assert.ok(spreadPush(me, [me, other], 0, 0) < 0); assert.ok(spreadPush(other, [me, other], 0, 0) > 0);
});
test('the longest waiting foe goes first; a silent one is ignored', () => {
  const old = { waitSince: 1, askFrame: 10 }, young = { waitSince: 5, askFrame: 10 }, list = [young, old];
  assert.equal(mayAttack(young, list, 10, 1), false); assert.equal(mayAttack(old, list, 10, 1), true); assert.equal(mayAttack(young, list, 10, 2), true);
  assert.equal(mayAttack(young, list, 20, 1), true); assert.equal(mayAttack(old, list, 10, 0), false);
});
test('buckets find every neighbour exactly once', () => {
  const foes = Array.from({ length: 80 }, (_, i) => ({ x: (i % 10) * 9 - 20, y: ((i / 10) | 0) * 9 })), b = new Buckets(); b.fill(foes);
  for (const f of foes) { const got = b.near(f.x, f.y); assert.equal(new Set(got).size, got.length); for (const o of foes) if (Math.hypot(o.x - f.x, o.y - f.y) < 13) assert.ok(got.includes(o)); }
});
test('a foe hit on its way home fights back and does not heal through the blows', () => {
  for (const kind of ['stomper', 'skull', 'beast']) for (const away of [false, true]) {
    const G = sim(Foe, open(60, 14), { hero: away ? [40, 6] : [12, 6] }), e = G.spawn(kind, away ? 38 : 10, 6);
    if (away) e.hx = 3 * 16; // beyond its leash
    e.hp = e.maxHp / 2; e.set('home'); let fought = false, next = 0; const start = e.hp;
    G.run(3, () => { if (G.time0 >= next) { next = G.time0 + 0.5; e.hurt(0.5, 0, 0); } fought ||= ['hunt', 'tell', 'act'].includes(e.mode); });
    assert.ok(fought, `${kind} fights back`); assert.ok(e.hp < start, `${kind} healed from ${start} to ${e.hp}`);
  }
});
