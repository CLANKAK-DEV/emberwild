// Fishing: which fish live where, where the hero can cast, and what a catch is worth. No drawing and no keys here.
import { B, T, H, W, idx, reachable } from './tiles.js';
import { rand2 } from './rng.js';

/** Each land has one fish for any time of day and one that shows only by day or by night. */
export const FISH = [
  { id: 'minnow', name: 'Hearth Minnow', land: B.MEADOW, worth: 4 }, { id: 'mooncarp', name: 'Moon Carp', land: B.MEADOW, when: 'night', worth: 12 },
  { id: 'mossback', name: 'Mossback', land: B.FOREST, worth: 5 }, { id: 'lantern', name: 'Lanternfish', land: B.FOREST, when: 'night', worth: 14 },
  { id: 'trout', name: 'Ice Trout', land: B.SNOW, worth: 6 }, { id: 'silverfin', name: 'Silverfin', land: B.SNOW, when: 'day', worth: 15 },
  { id: 'perch', name: 'Sand Perch', land: B.DESERT, worth: 6 }, { id: 'sunfish', name: 'Sunfish', land: B.DESERT, when: 'day', worth: 15 },
  { id: 'whisker', name: 'Mudwhisker', land: B.SWAMP, worth: 5 }, { id: 'eel', name: 'Ghost Eel', land: B.SWAMP, when: 'night', worth: 16 },
  { id: 'cinder', name: 'Cinder Bass', land: B.ASH, worth: 8 }, { id: 'koi', name: 'Ember Koi', land: B.ASH, when: 'night', worth: 20 },
  { id: 'herring', name: 'Tide Herring', land: B.COAST, worth: 9 }, { id: 'starpike', name: 'Star Pike', land: B.COAST, when: 'night', worth: 24 },
];
/** Fish a spot gives in one day, and the most of one kind the basket holds. */
export const FULL = 3, BASKET = 999;
export const fishFor = (s) => FISH.filter((f) => f.land !== B.COAST || s.won);

export const isNight = (clock) => clock >= 0.79 || clock < 0.25;
export function fishAt(land, clock, roll) {
  const own = FISH.filter((f) => f.land === land), shy = own.find((f) => f.when === (isNight(clock) ? 'night' : 'day'));
  return shy && roll < 0.4 ? shy : own.find((f) => !f.when);
}
/** When the fish bites, after up to two small tugs, and how long it holds on. Seconds from the splash. */
export function bites(a, b) {
  const at = 1.6 + a * 2.8, n = Math.min(Math.floor(b * 3), Math.floor((at - 1.2) / 0.8));
  return { at, hold: 0.9, nibbles: Array.from({ length: n }, (_, i) => 0.6 + ((at - 1.2) * (i + 0.4 + ((b * 7) % 1) * 0.5)) / n) };
}

export const spotLeft = (s, i) => (s.spots[i]?.[0] === s.day ? FULL - s.spots[i][1] : FULL);
export const castable = (s, i) => spotLeft(s, i) > 0;
export function landFish(s, i, id) {
  const first = !s.fish[id]; s.spots[i] = [s.day, FULL - spotLeft(s, i) + 1];
  s.fish[id] = (s.fish[id] || 0) + 1; s.basket[id] = Math.min(BASKET, (s.basket[id] || 0) + 1); return { first };
}
export const held = (s) => Object.values(s.basket).reduce((a, n) => a + n, 0);
/** What the basket is worth in coins: one kind, or everything. */
export const worthOf = (s, id) => FISH.reduce((a, f) => a + (id && id !== f.id ? 0 : (s.basket[f.id] || 0) * f.worth), 0);
export function sellFish(s, id) { const n = worthOf(s, id); s.coins += n; if (id) delete s.basket[id]; else s.basket = {}; return n; }

/** Reads the fishing part of an untrusted save into a new state. */
export function readFish(raw, s, world) {
  const whole = (v, lo, hi) => (Number.isFinite(v) && v >= lo ? Math.min(hi, Math.floor(v)) : 0);
  for (const f of fishFor(s)) { const n = whole(raw.fish?.[f.id], 1, 1e6); if (n) s.fish[f.id] = n; const h = whole(raw.basket?.[f.id], 1, BASKET); if (h) s.basket[f.id] = h; }
  s.coins = Math.min(999999, s.coins + whole(raw.basket, 0, 99999)); // version 1.9 kept only the worth of the catch: pay it out
  world.spots.forEach((_, i) => { const q = raw.spots?.[i]; if (Array.isArray(q) && q[0] === s.day && whole(q[1], 1, FULL)) s.spots[i] = [s.day, whole(q[1], 1, FULL)]; });
}

/** Chooses three places to cast in every land: open shore with water ahead, away from foes, fires and people. */
export function addSpots(w) {
  const shut = w.solid.slice(); for (const i of [...w.gateTiles, ...w.pierTiles]) shut[i] = 1; const early = reachable(shut, w.spawn), lands = {}, wet = (i) => w.terrain[i] === T.WATER || w.terrain[i] === T.DEEP;
  const near = (q, list) => { let d = 1e9; for (const o of list) { const e = (o.x - q.x) ** 2 + (o.y - q.y) ** 2; if (e < d) d = e; } return Math.sqrt(d); }, things = [...w.fires, ...w.chests, ...w.npcs, ...w.bottles, w.cat];
  for (let y = 4; y < H - 4; y++) for (let x = 4; x < W - 4; x++) {
    const i = idx(x, y), land = w.biome[i]; if (w.solid[i] || w.prop[i] || !land || !(land === B.COAST ? w.reach : early)[i] || w.terrain[i] === T.BRIDGE) continue;
    const d = [[0, 1], [1, 0], [-1, 0], [0, -1]].find(([a, b]) => [1, 2].every((k) => wet(idx(x + a * k, y + b * k)) && wet(idx(x + a * k + b, y + b * k + a)) && wet(idx(x + a * k - b, y + b * k - a))));
    if (!d || near({ x, y }, things) < 4 || near({ x, y }, w.shrines) < 17) continue;
    const home = Math.hypot(x - w.spawn.x, y - w.spawn.y); (lands[land] ||= []).push({ q: { x, y, dx: d[0], dy: d[1], land }, home, good: Math.min(8, near({ x, y }, w.camps)) * 5 + rand2(x, y, w.seed + 801) * 12 });
  }
  w.spots = [];
  for (let land = B.MEADOW; land <= B.COAST; land++) for (let k = 0; k < 3; k++) {
    let best = null, top = -Infinity;
    for (const { q, home, good } of lands[land] || []) {
      const apart = near(q, w.spots); if (apart < 9) continue;
      const v = (land === B.MEADOW && !k ? -home * 2 : Math.min(40, apart) * 0.6) + good;
      if (v > top) { top = v; best = q; }
    }
    if (best) w.spots.push(best);
  }
}
