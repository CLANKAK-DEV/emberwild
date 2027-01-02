// Headless stand-in for the world scene, just enough to run foes. Used by foes.test.mjs; takes the Foe class so two versions can be compared.
import { Rng } from '../game/src/rules/rng.js';

export function sim(Foe, rows, { seed = 1, hero = [1, 1] } = {}) {
  const r = new Rng(seed); Math.random = () => r.next();
  const w = rows[0].length, h = rows.length, cells = rows.join('').split('');
  const layer = (chars) => ({ w, h, solid: Uint8Array.from(cells, (c) => (chars.includes(c) ? 1 : 0)) });
  const sprite = () => ({ setOrigin() { return this; }, setAlpha() { return this; } });
  const G = {
    grid: layer('#T~'), flyGrid: layer('#'), shotWall: layer('#T'), enemies: [], tokens: 0, time0: 0, calm: false, shots: [], hits: 0, state: { kills: 0 },
    player: { x: hero[0] * 16 + 8, y: hero[1] * 16 + 8, dead: false, inv: 0, hurt() { if (this.inv > 0) return false; this.inv = 0.8; G.hits++; return true; } },
    safeAt: () => false, take: sprite, give() {}, shoot(q) { G.shots.push(q); }, sound: { play() {} }, ui: { float() {}, toast() {} }, shake() {}, freeze() {}, fx: { play() {}, burst() {}, drop() {}, zone(x, y, r, delay, hit) { G.zones.push({ x, y, r, delay, hit }); }, pool(x, y, r, life, dmg) { G.pools.push({ x, y, r, life, dmg }); } },
    zones: [], pools: [],
  };
  G.spawn = (kind, tx, ty, camp = null) => { const e = new Foe(G, kind, tx * 16 + 8, ty * 16 + 8, camp); G.enemies.push(e); return e; };
  G.step = (dt = 1 / 60) => {
    G.time0 += dt; G.player.inv = Math.max(0, G.player.inv - dt);
    for (const e of G.enemies) if (!e.gone) e.update(dt);
    G.enemies = G.enemies.filter((e) => (e.gone ? (e.remove(), false) : true));
  };
  /** Runs up to `sec` seconds; returns the time at which done() first held, or null. */
  G.run = (sec, done) => { for (let i = 0; i < sec * 60; i++) { G.step(); if (done?.()) return (i + 1) / 60; } return null; };
  return G;
}

export const open = (w, h) => Array.from({ length: h }, (_, y) => (y === 0 || y === h - 1 ? '#'.repeat(w) : '#' + '.'.repeat(w - 2) + '#'));
/** The hero sits to the right of a U-shaped wall whose mouth faces away from the hero. */
export const U = [
  '####################',
  '#..................#',
  '#..................#',
  '#....TTTTTT........#',
  '#.........T........#',
  '#.........T........#',
  '#.........T........#',
  '#....TTTTTT........#',
  '#..................#',
  '#..................#',
  '####################',
];
