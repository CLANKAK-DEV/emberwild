// Builds the whole island as plain data. No Phaser import, so node --test can check every seed.
import { Rng, fbm, rand2 } from './rng.js';
import { dress } from './dress.js';
import { addCoast } from './coast.js';
import { addSpots } from './fish.js';
import { W, H, T, B, PROPS, P, DIRS, idx, inside, terrainSolid, reachable } from './tiles.js';

export { W, H, T, B, PROPS, P, idx, inside, terrainSolid, reachable };
export const DEFAULT_SEED = 20261;
export const BIOME_NAMES = ['The Sea', 'Hearthvale Meadows', 'Whisperwood', 'Frostpeak', 'Sunscar Desert', 'Mirefen', 'The Ashlands', 'The Sunken Coast'];
const GROUND = [T.WATER, T.GRASS, T.FOREST, T.SNOW, T.DESERT, T.SWAMP, T.ASH, T.SAND];

const VILLAGE = { x: 128, y: 128 };
const SHRINES = [
  { id: 'forest', name: 'Shrine of Roots', x: 44, y: 122, biome: B.FOREST },
  { id: 'snow', name: 'Shrine of Frost', x: 122, y: 42, biome: B.SNOW },
  { id: 'desert', name: 'Shrine of Sun', x: 212, y: 138, biome: B.DESERT },
  { id: 'swamp', name: 'Shrine of Mire', x: 134, y: 212, biome: B.SWAMP },
  { id: 'ash', name: 'The Hollow Throne', x: 200, y: 56, biome: B.ASH },
];
// Footprints are solid; doors face south.
const HOUSES = [
  { kind: 0, x: 113, y: 116, w: 4, h: 2 }, { kind: 1, x: 137, y: 115, w: 4, h: 2 },
  { kind: 2, x: 110, y: 131, w: 4, h: 2 }, { kind: 3, x: 142, y: 130, w: 4, h: 2 },
  { kind: 1, x: 116, y: 141, w: 4, h: 2 }, { kind: 0, x: 136, y: 142, w: 4, h: 2 },
];
// Scenery with a solid footprint; the sprite stands on the bottom row.
const DECOR = [
  { s: 'stall/0', x: 133, y: 124, w: 3, h: 1 }, { s: 'well/0', x: 122, y: 131, w: 1, h: 1 }, { s: 'bench/0', x: 141, y: 119, w: 2, h: 1 },
  { s: 'cart/0', x: 110, y: 126, w: 2, h: 1 }, { s: 'tent/0', x: 146, y: 136, w: 3, h: 1 }, { s: 'barrel/0', x: 137, y: 124, w: 1, h: 1 },
  { s: 'barrel/1', x: 114, y: 133, w: 1, h: 1 }, { s: 'barrel/2', x: 136, y: 117, w: 1, h: 1 }, { s: 'flag/0', x: 124, y: 120, w: 1, h: 1 }, { s: 'flag/0', x: 132, y: 120, w: 1, h: 1 },
];
const NPCS = [
  { id: 'elder', name: 'Elder Maren', x: 128, y: 123 },
  { id: 'smith', name: 'Bram the Smith', x: 140, y: 118 },
  { id: 'herbalist', name: 'Ysolde', x: 112, y: 134 },
  { id: 'captain', name: 'Captain Roe', x: 144, y: 133 },
  { id: 'child', name: 'Pip', x: 118, y: 144 },
  { id: 'merchant', name: 'Tobias', x: 134, y: 126 },
];

function biomeAt(x, y, seed) {
  // Domain-warp first so borders wander instead of drawing straight sector lines.
  const wx = x + (fbm(x / 26, y / 26, seed + 11, 3) - 0.5) * 34;
  const wy = y + (fbm(x / 26, y / 26, seed + 23, 3) - 0.5) * 34;
  const dx = wx - 128, dy = wy - 128, r = Math.hypot(dx, dy);
  if (r < 37) return B.MEADOW;
  if (Math.hypot(wx - 200, wy - 54) < 33) return B.ASH;
  const a = Math.atan2(dy, dx) / Math.PI; // -1..1, 0 = east
  if (a > -0.25 && a <= 0.25) return B.DESERT;
  if (a > 0.25 && a <= 0.75) return B.SWAMP;
  if (a > -0.75 && a <= -0.25) return B.SNOW;
  return B.FOREST;
}

class Heap {
  constructor() { this.k = []; this.v = []; }
  get size() { return this.k.length; }
  push(key, val) {
    const { k, v } = this; let i = k.length;
    while (i > 0) { const p = (i - 1) >> 1; if (k[p] <= key) break; k[i] = k[p]; v[i] = v[p]; i = p; }
    k[i] = key; v[i] = val;
  }
  pop() {
    const { k, v } = this, out = v[0], key = k.pop(), val = v.pop(), n = k.length;
    if (n) {
      let i = 0;
      for (;;) {
        let c = 2 * i + 1; if (c >= n) break;
        if (c + 1 < n && k[c + 1] < k[c]) c++;
        if (k[c] >= key) break;
        k[i] = k[c]; v[i] = v[c]; i = c;
      }
      k[i] = key; v[i] = val;
    }
    return out;
  }
}


/** Cheapest 4-way route as a list of tile indexes. cost(i) must be > 0; Infinity blocks. */
export function route(from, to, cost) {
  const dist = new Float64Array(W * H).fill(Infinity), prev = new Int32Array(W * H).fill(-1), heap = new Heap();
  const s = idx(from.x, from.y), g = idx(to.x, to.y);
  dist[s] = 0; heap.push(0, s);
  const done = new Uint8Array(W * H);
  while (heap.size) {
    const i = heap.pop();
    if (done[i]) continue;
    done[i] = 1;
    if (i === g) break;
    const x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy;
      if (nx < 3 || ny < 3 || nx >= W - 3 || ny >= H - 3) continue;
      const j = idx(nx, ny), d = dist[i] + cost(j);
      if (d < dist[j]) { dist[j] = d; prev[j] = i; heap.push(d, j); }
    }
  }
  if (!Number.isFinite(dist[g])) return null;
  const out = [];
  for (let i = g; i !== -1; i = prev[i]) out.push(i);
  return out.reverse();
}

function scatterProps(w, rng) {
  const { terrain, biome, prop, seed } = w;
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const i = idx(x, y), t = terrain[i];
    if (w.keep[i] || terrainSolid(t) || t === T.PATH || t === T.BRIDGE || t === T.STONE) continue;
    const r = rand2(x, y, seed + 501), dense = fbm(x / 9, y / 9, seed + 77, 3), detail = rand2(x, y, seed + 502);
    // Trees sit on a checkerboard so canopies overlap nicely but always leave gaps to walk through.
    const slot = (x + (y >> 1)) % 2 === 0 && y % 2 === 0;
    let p = 0;
    if (t === T.SAND) p = r < 0.02 ? P.palm : r < 0.03 ? P.rock : 0;
    else if (t === T.MURK) p = r < 0.10 ? P.reed : 0;
    else if (t === T.ICE) p = 0;
    else switch (biome[i]) {
      case B.MEADOW:
        if (slot && dense > 0.60 && r < 0.6) p = P.tree;
        else if (r < 0.012) p = P.bush; else if (r < 0.018) p = P.rock;
        else if (r < 0.10) p = P.flower; else if (r < 0.10 + (dense > 0.5 ? 0.16 : 0.04)) p = P.grass;
        break;
      case B.FOREST:
        if (slot && r < (dense > 0.47 ? 0.72 : 0.16)) p = detail < 0.55 ? P.pine : P.tree;
        else if (r < 0.03) p = P.bush; else if (r < 0.04) p = P.stump; else if (r < 0.05) p = P.rock;
        else if (r < 0.057) p = P.glowcap; else if (r < 0.2) p = P.grass; else if (r < 0.23) p = P.flower;
        break;
      case B.SNOW:
        if (slot && r < (dense > 0.5 ? 0.6 : 0.08)) p = P.snowpine;
        else if (r < 0.02) p = P.rock; else if (r < 0.028) p = P.crystal;
        break;
      case B.DESERT:
        if (slot && r < 0.05) p = P.cactus; else if (r < 0.012) p = P.rock; else if (r < 0.02) p = P.bones;
        break;
      case B.SWAMP:
        if (slot && r < (dense > 0.5 ? 0.42 : 0.12)) p = P.deadtree;
        else if (r < 0.018) p = P.bush; else if (r < 0.05) p = P.reed; else if (r < 0.062) p = P.glowcap;
        else if (r < 0.16) p = P.grass;
        break;
      case B.ASH:
        if (slot && r < 0.10) p = P.deadtree; else if (r < 0.03) p = P.rock; else if (r < 0.05) p = P.bones;
        break;
    }
    // Ore grows against cliffs, so mining spots can be read from the landscape.
    if (!p && r > 0.93 && DIRS.some(([dx, dy]) => terrain[idx(x + dx, y + dy)] === T.CLIFF)) p = P.ore;
    prop[i] = p;
  }
}

function clearing(w, cx, cy, r, terrainFor) {
  for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
    if (!inside(x, y)) continue;
    const d = Math.hypot(x - cx, y - cy);
    if (d > r + 0.3) continue;
    const i = idx(x, y), t = terrainFor(d, x, y);
    if (t !== null) w.terrain[i] = t;
    w.keep[i] = 1; w.prop[i] = 0;
  }
}

function carve(w, path, wide) {
  for (const i of path) {
    const x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of wide ? [[0, 0], [1, 0], [0, 1], [1, 1]] : [[0, 0]]) {
      const j = idx(x + dx, y + dy), t = w.terrain[j];
      w.keep[j] = 1; w.prop[j] = 0;
      if (t === T.STONE || t === T.BRIDGE) continue;
      w.terrain[j] = t === T.WATER || t === T.DEEP || t === T.MURK || t === T.LAVA ? T.BRIDGE : T.PATH;
    }
  }
}

/** `bare` stops before the dressing pass; tests use it to prove that dressing closes no path. */
export function generate(seed = DEFAULT_SEED, { bare = false } = {}) {
  const rng = new Rng(seed), n = W * H;
  const w = {
    seed, terrain: new Uint8Array(n), biome: new Uint8Array(n), prop: new Uint8Array(n), solid: new Uint8Array(n), keep: new Uint8Array(n),
    village: VILLAGE, spawn: { x: 128, y: 134 }, shrines: SHRINES.map((s) => ({ ...s })), houses: HOUSES.map((h) => ({ ...h })), decor: DECOR.map((d) => ({ ...d })), gateTiles: [],
    npcs: NPCS.map((p) => ({ ...p })), fires: [], chests: [], camps: [], ruins: [], cat: null, gate: null,
  };
  const { terrain, biome, prop, solid } = w;

  // 1. Land, biomes, lakes and mountains.
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = idx(x, y), nx = (x - 128) / 122, ny = (y - 128) / 122;
    const rim = Math.max(0, 10 - Math.min(x, y, W - 1 - x, H - 1 - y)) * 0.05; // the last tiles are always sea
    const d = Math.sqrt(nx * nx + ny * ny) + (fbm(x / 22, y / 22, seed + 3, 4) - 0.5) * 0.42 + rim;
    if (d > 0.97) { terrain[i] = d > 1.05 ? T.DEEP : T.WATER; continue; }
    const b = biomeAt(x, y, seed);
    biome[i] = b;
    if (d > 0.925) { terrain[i] = b === B.SNOW ? T.SNOW : T.SAND; continue; }
    terrain[i] = GROUND[b];
    const m = fbm(x / 15, y / 15, seed + 41, 4), l = fbm(x / 13, y / 13, seed + 59, 3);
    const cliff = b === B.SNOW ? 0.61 : b === B.ASH ? 0.63 : b === B.DESERT ? 0.655 : b === B.SWAMP ? 0.74 : b === B.MEADOW ? 0.71 : 0.675;
    if (m > cliff) terrain[i] = T.CLIFF;
    else if (b === B.SWAMP && l > 0.50) terrain[i] = l > 0.72 ? T.WATER : T.MURK;
    else if (b === B.ASH && l > 0.66) terrain[i] = T.LAVA;
    else if (b === B.SNOW && l > 0.66) terrain[i] = T.ICE;
    else if (b === B.DESERT && l > 0.74) terrain[i] = T.WATER;
    else if (l > 0.69 && b !== B.SWAMP && b !== B.ASH && b !== B.SNOW) terrain[i] = T.WATER;
  }
  // Remove specks: a cliff or pond tile needs at least four like neighbours.
  for (let pass = 0; pass < 3; pass++) {
    const src = terrain.slice();
    for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
      const i = idx(x, y), t = src[i];
      if (t !== T.CLIFF && t !== T.WATER && t !== T.LAVA && t !== T.ICE && t !== T.MURK) continue;
      let same = 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const o = src[idx(x + dx, y + dy)];
        if ((dx || dy) && (o === t || (t === T.WATER && o === T.DEEP))) same++;
      }
      if (same < 4) terrain[i] = biome[i] ? GROUND[biome[i]] : T.WATER;
    }
  }

  // 2. Places. Clearings are protected from props.
  clearing(w, VILLAGE.x, VILLAGE.y, 21, (d) => (d < 6.5 ? T.STONE : T.GRASS));
  for (const s of w.shrines) clearing(w, s.x, s.y, 12, (d) => (d < 9.5 ? T.STONE : GROUND[s.biome]));

  // 3. Roads: prefer flat ground, bridge water only when it saves a long detour.
  for (const s of w.shrines) {
    const old = s.biome === B.FOREST || s.biome === B.SWAMP || s.biome === B.ASH ? 1 : 0;
    w.decor.push({ s: `statue/${old}`, x: s.x - 1, y: s.y - 8, w: 2, h: 1 });
    for (const [dx, dy] of [[-7, -5], [7, -5], [-7, 5], [7, 5]]) w.decor.push({ s: `pillar/${old}`, x: s.x + dx, y: s.y + dy, w: 1, h: 1 });
  }
  const built = new Uint8Array(n);
  for (const q of [...w.houses, ...w.decor]) for (let y = q.y; y < q.y + q.h; y++) for (let x = q.x; x < q.x + q.w; x++) built[idx(x, y)] = 1;
  const rough = new Float64Array(n); // the noise is the same for all five roads, so keep it
  const cost = (i) => {
    if (built[i] || built[i + 1] || built[i + W]) return Infinity; // roads go around buildings
    const t = terrain[i];
    if (t === T.PATH || t === T.BRIDGE || t === T.STONE) return 0.45;
    if (t === T.CLIFF) return 30; if (t === T.DEEP) return 60; if (t === T.LAVA) return 24;
    if (t === T.WATER) return 9; if (t === T.MURK) return 3.5;
    return (rough[i] ||= 0.8 + fbm((i % W) / 7, ((i / W) | 0) / 7, seed + 91, 2) ** 2 * 9);
  };
  const roads = {};
  for (const id of ['forest', 'snow', 'desert', 'swamp', 'ash']) {
    const s = w.shrines.find((q) => q.id === id);
    // The Ashlands road continues from the snow and desert side, so it feels like a journey of its own.
    const path = route(VILLAGE, s, cost);
    roads[id] = path;
    carve(w, path, true);
  }

  // 4. Campfires: one at home, two or three on every road, a few in the wild.
  const addFire = (x, y, name) => {
    if (w.fires.some((f) => Math.hypot(f.x - x, f.y - y) < 17) || w.shrines.some((q) => Math.hypot(q.x - x, q.y - y) < 19.5)) return false;
    clearing(w, x, y, 3, (d, tx, ty) => (terrainSolid(terrain[idx(tx, ty)]) || terrain[idx(tx, ty)] === T.MURK ? GROUND[biome[idx(tx, ty)]] || T.SAND : null));
    w.fires.push({ id: w.fires.length, x, y, name });
    return true;
  };
  w.fires.push({ id: 0, x: VILLAGE.x, y: VILLAGE.y, name: 'The Great Hearth' });
  const besideRoad = (i) => {
    const x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of [[4, 0], [-3, 0], [0, -3], [0, 4]]) {
      const j = idx(x + dx, y + dy), t = terrain[j];
      if (inside(x + dx, y + dy) && !terrainSolid(t) && t !== T.PATH && t !== T.BRIDGE && t !== T.STONE) return { x: x + dx, y: y + dy };
    }
    return null;
  };
  const NAMES = { forest: ["Woodsman's Rest", 'Mossgate'], snow: ['Coldstep', 'Frostgate'], desert: ['Dry Well', 'Sungate'], swamp: ['Sunken Post', 'Miregate'], ash: ['Cinder Pass', 'Ashgate'] };
  for (const [id, path] of Object.entries(roads)) [0.48, 0.76].forEach((f, k) => {
    for (let o = 0; o < 12; o++) {
      const p = besideRoad(path[Math.min(path.length - 1, Math.floor(path.length * f) + o)]);
      if (p && addFire(p.x, p.y, NAMES[id][k])) break;
    }
  });
  // Wilderness camps fill the gaps, so no corner of the island is a long walk from safety.
  const WILD = { [B.FOREST]: ['Fern Hollow', 'Owl Camp'], [B.SNOW]: ['Pale Ridge', 'Icewatch'], [B.DESERT]: ['Bone Flats', 'Mirage Camp'], [B.SWAMP]: ['Heron Bank', 'Rotwood Camp'] };
  const wild = rng.fork(4);
  for (const [b, names] of Object.entries(WILD)) for (const name of names) for (let k = 0; k < 600; k++) {
    const x = wild.int(22, 233), y = wild.int(22, 233), i = idx(x, y);
    if (biome[i] !== Number(b) || w.keep[i] || terrainSolid(terrain[i]) || w.fires.some((f) => Math.hypot(f.x - x, f.y - y) < 36)) continue;
    if (addFire(x, y, name)) break;
  }
  // A rock wall rings the throne; the Ashlands road is its only opening, and the gate stands there.
  const ash = w.shrines[4], ring = new Uint8Array(n);
  for (let y = ash.y - 16; y <= ash.y + 16; y++) for (let x = ash.x - 16; x <= ash.x + 16; x++) {
    const i = idx(x, y), d = Math.hypot(x - ash.x, y - ash.y);
    if (d <= 12.5 || d > 15.5) continue;
    w.keep[i] = 1; prop[i] = 0;
    if (terrain[i] === T.PATH || terrain[i] === T.BRIDGE) w.gateTiles.push(i);
    else { terrain[i] = T.CLIFF; ring[i] = 1; }
  }
  const mean = (f) => Math.round(w.gateTiles.reduce((q, i) => q + f(i), 0) / w.gateTiles.length);
  w.gate = { x: mean((i) => i % W), y: mean((i) => (i / W) | 0) };

  // 5. Ruins with guarded chests, and loose chests well away from each other.
  const spots = rng.fork(5), far = (x, y, list, d) => list.every((o) => Math.hypot(o.x - x, o.y - y) >= d);
  const openGround = (x, y) => inside(x, y) && !w.keep[idx(x, y)] && !terrainSolid(terrain[idx(x, y)]) && terrain[idx(x, y)] !== T.MURK && biome[idx(x, y)];
  for (let k = 0; k < 900 && w.ruins.length < 14; k++) {
    const x = spots.int(24, 231), y = spots.int(24, 231);
    let ok = far(x, y, w.ruins, 26) && far(x, y, w.fires, 9) && far(x, y, w.shrines, 22);
    for (let dy = -3; ok && dy <= 3; dy++) for (let dx = -4; ok && dx <= 4; dx++) ok = openGround(x + dx, y + dy);
    if (!ok) continue;
    for (let dy = -3; dy <= 3; dy++) for (let dx = -4; dx <= 4; dx++) {
      const i = idx(x + dx, y + dy), wall = Math.abs(dx) === 4 || Math.abs(dy) === 3;
      w.keep[i] = 1;
      if (!wall && spots.chance(0.75)) terrain[i] = T.STONE;
      if (wall && !(dy === 3 && Math.abs(dx) <= 1) && spots.chance(0.74)) prop[i] = P.ruin;
      else if (!wall && dy < 2 && Math.abs(dx) > 1 && spots.chance(0.12)) prop[i] = P.pot;
    }
    w.ruins.push({ x, y });
    w.chests.push({ id: w.chests.length, x, y: y - 1, rich: true });
  }
  for (let k = 0; k < 4000 && w.chests.length < 44; k++) {
    const x = spots.int(16, 239), y = spots.int(16, 239);
    if (!openGround(x, y) || !openGround(x, y + 1) || !far(x, y, w.chests, 15) || !far(x, y, [VILLAGE], 26) || !far(x, y, w.fires, 6)) continue;
    w.chests.push({ id: w.chests.length, x, y, rich: false });
    w.keep[idx(x, y)] = w.keep[idx(x, y + 1)] = 1;
  }

  // 6. The lost cat hides deep in the forest.
  for (let k = 0; k < 4000 && !w.cat; k++) {
    const x = spots.int(30, 90), y = spots.int(60, 190);
    if (openGround(x, y) && biome[idx(x, y)] === B.FOREST && Math.hypot(x - 128, y - 128) > 55 && far(x, y, w.shrines, 20) && far(x, y, w.fires, 8)) {
      w.cat = { x, y }; w.keep[idx(x, y)] = 1;
    }
  }

  // 7. Vegetation, village dressing and final collision.
  scatterProps(w, rng);
  for (const [x, y] of [[121, 119], [134, 119], [108, 124], [148, 124], [109, 139], [147, 138], [124, 146], [132, 147]]) prop[idx(x, y)] = P.tree;
  for (const [x, y] of [[118, 118], [142, 117], [109, 133], [147, 132], [121, 143], [135, 144]]) prop[idx(x, y)] = P.pot;
  for (let y = 109; y < 148; y++) for (let x = 108; x < 149; x++) {
    const i = idx(x, y);
    if (terrain[i] === T.GRASS && !prop[i] && rand2(x, y, seed + 900) < 0.10) prop[i] = P.flower;
  }
  const blocked = (x, y) => w.npcs.some((q) => q.x === x && q.y === y) || w.fires.some((f) => f.x === x && f.y === y);
  const rebuild = () => { for (let i = 0; i < n; i++) solid[i] = terrainSolid(terrain[i]) || (PROPS[prop[i]]?.solid ? 1 : 0) ? 1 : 0; stamp(); };
  const stamp = () => {
    for (const h of [...w.houses, ...w.decor]) for (let y = h.y; y < h.y + h.h; y++) for (let x = h.x; x < h.x + h.w; x++) { solid[idx(x, y)] = 1; prop[idx(x, y)] = 0; }
    for (const c of w.chests) { solid[idx(c.x, c.y)] = 1; prop[idx(c.x, c.y)] = 0; }
    for (const f of w.fires) solid[idx(f.x, f.y)] = 1;
    for (const p of w.npcs) { solid[idx(p.x, p.y)] = 1; prop[idx(p.x, p.y)] = 0; }
  };
  rebuild();

  // 8. Guarantee access: anything the flood fill misses gets a trail cut to it.
  const goals = () => [
    ...w.shrines.map((s) => ({ x: s.x, y: s.y + 3 })), ...w.fires.map((f) => ({ x: f.x, y: f.y + 1 })),
    ...w.chests.map((c) => ({ x: c.x, y: c.y + 1 })), ...w.npcs.map((q) => ({ x: q.x, y: q.y + 1 })), w.cat,
  ];
  let trails = 0;
  for (const g of goals()) {
    const i = idx(g.x, g.y);
    if (prop[i]) { prop[i] = 0; }
    if (terrainSolid(terrain[i])) terrain[i] = GROUND[biome[i]] || T.SAND;
  }
  rebuild();
  let seen = reachable(solid, w.spawn);
  for (const g of goals()) {
    if (seen[idx(g.x, g.y)]) continue;
    const isFixed = (i) => built[i] || ring[i] || w.chests.some((c) => idx(c.x, c.y) === i) || blocked(i % W, (i / W) | 0);
    const path = route(w.spawn, g, (i) => (isFixed(i) ? Infinity : solid[i] ? (PROPS[prop[i]] ? 4 : 14) : 1));
    if (!path) throw new Error(`No route to ${g.x},${g.y} for seed ${seed}`);
    for (const i of path) {
      if (!solid[i]) continue;
      prop[i] = 0;
      if (terrainSolid(terrain[i])) terrain[i] = terrain[i] === T.CLIFF ? T.PATH : T.BRIDGE;
    }
    trails++;
    rebuild();
    seen = reachable(solid, w.spawn);
  }
  w.trails = trails;

  // 9. Enemy camps on a jittered grid, keyed by biome; the village and campfires stay safe.
  const camps = rng.fork(9);
  const TABLE = {
    [B.MEADOW]: [['slime', 2, 3]], [B.FOREST]: [['beast', 1, 3], ['slime', 2, 3], ['mushling', 1, 3]],
    [B.SNOW]: [['frostjaw', 1, 3], ['wisp', 1, 2]], [B.DESERT]: [['crawler', 1, 3], ['stomper', 1, 2]],
    [B.SWAMP]: [['toxic', 2, 3], ['kappa', 1, 2], ['bat', 1, 3]], [B.ASH]: [['imp', 1, 3], ['skull', 1, 3]],
  };
  for (let gy = 1; gy < 21; gy++) for (let gx = 1; gx < 21; gx++) for (let tries = 0; tries < 6; tries++) {
    const x = gx * 12 + camps.int(0, 9), y = gy * 12 + camps.int(0, 9), i = idx(x, y);
    if (!seen[i] || !biome[i] || terrain[i] === T.BRIDGE) continue;
    if (tries === 0 && camps.chance(0.22)) break; // quiet stretches between fights
    if (!far(x, y, [VILLAGE], 26) || !far(x, y, w.fires, 8) || !far(x, y, w.shrines, 14)) continue;
    const [kind, lo, hi] = camps.pick(TABLE[biome[i]]);
    w.camps.push({ id: w.camps.length, x, y, kind, count: camps.int(lo, hi) });
    break;
  }
  w.reach = addCoast(w, seen);
  if (bare) return w; // the bare land, without scenery or fishing spots
  dress(w); addSpots(w); return w;
}
