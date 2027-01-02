// The second pass over a finished island: natural vegetation, ground detail and small landmarks.
// It runs after every fixed place (fires, chests, camps) is chosen and never moves one of them. It uses its own
// noise and hashes, so the random streams of the first pass stay as they were.
import { W, H, T, B, P, PROPS, idx, inside, terrainSolid, reachable } from './tiles.js';
import { Rng, fbm, hash2, noise2, rand2 } from './rng.js';

const seq = (name, n) => Array.from({ length: n }, (_, i) => `${name}/${i}`);

/** Upright scenery that never blocks walking. `flat` lies under the hero, the rest is sorted by its foot. */
export const DECO = [null];
const group = (frames, opts = {}) => frames.map((f) => DECO.push({ f, ...opts }) - 1);
// `glow` is the colour of the light a thing gives at night.
export const COLD = '150,200,255', WARM = '255,170,100';
const FROST = group(seq('deco/frost', 5), { flat: true }), ICE = group(seq('deco/ice', 2), { glow: COLD });
const STRAW = group(seq('deco/straw', 5), { flat: true }), BALL = group(seq('deco/cactus', 2)), DRY = group(seq('deco/drybush', 2)), SHOOT = group(seq('deco/shoot', 2));
const ASHGRASS = group(seq('deco/ashgrass', 5), { flat: true }), EMBER = group(['ember/0'], { ani: 'ember', glow: WARM });
const FERN = group(seq('deco/fern', 4)), MUSH = group(seq('deco/mush', 3));
const GREEN = group(seq('tuft', 6), { flat: true }), REED = group(seq('tuft', 3), { flat: true }), BLOOM = group(seq('flower', 4), { flat: true });
const LILY = group(['deco/lily'], { flat: true, water: true }), FISH = group(['deco/fish'], { flat: true, water: true });
const CORAL = group(seq('deco/coral', 4)), WEED = group(seq('deco/weed', 2), { flat: true }), DUNE = group(seq('deco/dune', 3));

/** Flat detail that the ground painter draws into the chunks, so it costs nothing per frame. */
export const DECALS = [null];
const marks = (...names) => names.map((n) => DECALS.indexOf(`tex/d/${n}`) >= 0 ? DECALS.indexOf(`tex/d/${n}`) : DECALS.push(`tex/d/${n}`) - 1);
const RUBBLE = marks('rubble', 'rubble2');

// What grows where: deco = [ids, weight], mark = decal ids (repeats weigh more), rates are per tile.
const RECIPE = {
  [B.MEADOW]: { deco: [[GREEN, 5], [BLOOM, 3], [FERN, 1], [MUSH, 0.4]], rate: 0.07, mark: marks('petals', 'petals', 'clover', 'leafpile', 'tuft', 'tuft', 'pebbles', 'leafg'), marked: 0.1, under: [...FERN, ...MUSH, ...GREEN] },
  [B.FOREST]: { deco: [[GREEN, 4], [FERN, 4], [MUSH, 1], [BLOOM, 0.6]], rate: 0.09, mark: marks('twigs', 'leaf', 'leafg', 'leafg', 'root', 'root2', 'stick', 'nut', 'leafpile', 'tuft', 'clover'), marked: 0.14, under: [...FERN, ...FERN, ...MUSH, ...GREEN] },
  [B.SNOW]: { deco: [[FROST, 7], [ICE, 1], [DRY, 0.6]], rate: 0.07, mark: marks('drift', 'drift', 'frost', 'whiteleaf', 'snowdots', 'splat', 'splat2', 'snowpebble', 'snowpebble', 'shards', 'shards'), marked: 0.13, under: FROST },
  [B.DESERT]: { deco: [[STRAW, 6], [BALL, 1.2], [DRY, 1.6], [SHOOT, 0.6]], rate: 0.055, mark: marks('drysoil', 'drysoil', 'ripplesand', 'ripplesand', 'ripplesand', 'skull', 'bone', 'shell', 'ribshard', 'pebbles', 'slab', 'stick2'), marked: 0.11, under: STRAW },
  [B.SWAMP]: { deco: [[GREEN, 2], [REED, 2], [MUSH, 2.5], [FERN, 1.5], [DRY, 0.4]], rate: 0.09, mark: marks('puddle', 'puddle', 'puddle2', 'puddle2', 'root', 'root2', 'clover', 'stick', 'leafg', 'nut'), marked: 0.14, under: [...MUSH, ...FERN, ...REED] },
  [B.ASH]: { deco: [[ASHGRASS, 5], [EMBER, 1.2], [DRY, 0.5]], rate: 0.065, mark: marks('lavacrack0', 'lavacrack1', 'lavacrack2', 'crack0', 'crack1', 'charstick', 'scorch', 'scorch', 'greystone', 'skull', 'bone'), marked: 0.13, under: ASHGRASS },
};
const SANDY = marks('shell', 'pebbles', 'ripplesand', 'ripplesand', 'stick', 'ribshard');
// Listed after the others: the numbers of older marks must not change.
RECIPE[B.COAST] = { deco: [[DUNE, 5], [STRAW, 1.5], [CORAL, 0.6]], rate: 0.05, mark: marks('shell', 'star', 'star2', 'conch', 'pebbles', 'ripplesand', 'ripplesand', 'weed', 'driftwood', 'foam'), marked: 0.1, under: [...DUNE, ...SHOOT] };

// Vegetation from the first pass that this pass replaces. Ore, glowcaps, pots, ruins and fences stay: quests count them.
const REGROWN = new Set([P.tree, P.pine, P.snowpine, P.palm, P.cactus, P.deadtree, P.rock, P.bush, P.flower, P.reed, P.stump, P.grass, P.bones, P.crystal]);
const TREES = new Set([P.tree, P.pine, P.snowpine, P.palm, P.deadtree]);
const GROUND = { [B.MEADOW]: T.GRASS, [B.FOREST]: T.FOREST, [B.SNOW]: T.SNOW, [B.DESERT]: T.DESERT, [B.SWAMP]: T.SWAMP, [B.ASH]: T.ASH, [B.COAST]: T.SAND };

/** Pixel nudge for drawing only; the tile a thing blocks never changes. */
export function propOffset(prop, x, y) {
  const reach = TREES.has(prop) ? [4, 3] : prop === P.flower || prop === P.grass || prop === P.reed || prop === P.bones ? [6, 5]
    : prop === P.rock || prop === P.bush || prop === P.stump || prop === P.cactus || prop === P.glowcap || prop === P.crystal ? [2, 2] : [0, 0];
  const h = hash2(x, y, 977);
  return [(h % (reach[0] * 2 + 1)) - reach[0], ((h >>> 8) % (reach[1] * 2 + 1)) - reach[1]];
}

// --- landmarks ----------------------------------------------------------------------------------------------------
// A piece is [frame, x, y, width, kind]: it stands on row y, from column x. kind 1 blocks, 0 does not, 2 is flat.
const STONE_OF = { [B.MEADOW]: 'rock/0', [B.FOREST]: 'rock/1', [B.SNOW]: 'deco/snowrock/0', [B.DESERT]: 'rock/3', [B.SWAMP]: 'deco/bluerock/0', [B.ASH]: 'spire/1', [B.COAST]: 'rock/4' };
const CENTRE_OF = { [B.MEADOW]: 'stump/0', [B.FOREST]: 'stump/1', [B.SNOW]: 'crystal/1', [B.DESERT]: 'ruin/2', [B.SWAMP]: 'lm/mosspile', [B.ASH]: 'spire/0', [B.COAST]: 'ruin/2' };
const LANDMARKS = {
  camp: { w: 7, h: 5, pieces: () => [['lm/mat', 4, 2, 2, 2], ['lm/tent', 0, 1, 3, 1], ['lm/logs', 4, 0, 2, 1], ['lm/logbench', 3, 4, 3, 1], ['lm/sack', 0, 3, 1, 1], ['lm/kettle', 2, 3, 1, 0], ['lm/logend', 6, 2, 1, 1]], marks: [['scorch', 3, 2], ['charstick', 3, 2], ['twigs', 1, 3], ['stick', 5, 1]] },
  ruins: { w: 7, h: 5, pieces: () => [['statue/2', 2, 1, 2, 1], ['ruin/1', 0, 1, 1, 1], ['ruin/1', 5, 1, 1, 1], ['ruin/2', 0, 4, 1, 1], ['ruin/3', 6, 3, 1, 1]], marks: [['slab', 3, 3], ['rubble', 1, 2], ['rubble2', 5, 3], ['rubble', 4, 4], ['rubble2', 2, 4], ['slab', 4, 2]] },
  moss: { w: 7, h: 5, pieces: () => [['lm/frogstatue', 2, 1, 2, 1], ['lm/mosspillar/0', 0, 2, 1, 1], ['lm/mosspillar/1', 5, 2, 1, 1], ['lm/step', 2, 3, 1, 2], ['lm/step', 3, 4, 1, 2], ['lm/mossjar', 4, 0, 1, 1], ['lm/mosspile', 5, 4, 2, 1]], marks: [['root', 1, 3], ['puddle', 1, 4], ['leafg', 4, 3], ['root2', 6, 1]] },
  circle: { w: 7, h: 7, pieces: (b) => [...[[3, 0], [1, 1], [5, 1], [0, 3], [6, 3], [1, 5], [5, 5], [3, 6]].map(([x, y]) => [STONE_OF[b], x, y, 1, 1]), [CENTRE_OF[b], 3, 3, 1, 1]], marks: [['pebbles', 2, 4], ['pebbles', 4, 2], ['rubble2', 2, 2], ['rubble2', 4, 4]] },
  graves: { w: 5, h: 4, pieces: () => [['lm/grave/0', 0, 0, 1, 1], ['lm/cross', 2, 0, 1, 1], ['lm/grave/1', 4, 0, 1, 1], ['lm/cross', 0, 2, 1, 1], ['lm/grave/1', 2, 2, 1, 1], ['lm/grave/0', 4, 2, 1, 1]], marks: [['bone', 1, 1], ['skull', 3, 3], ['twigs', 1, 3]] },
  farm: { w: 8, h: 6, pieces: () => [['lm/wheat', 0, 3, 3, 2], ['lm/wheat', 0, 5, 3, 2], ['lm/fence', 0, 0, 3, 1], ['lm/fence', 4, 0, 3, 1], ['lm/scarecrow', 4, 3, 1, 1], ['lm/hay', 6, 2, 1, 1], ['lm/hay', 7, 3, 1, 1], ['lm/bucket', 5, 5, 1, 0], ['lm/sack', 6, 5, 1, 1]], marks: [['drysoil', 4, 1], ['petals', 7, 1], ['leafg', 4, 5], ['pebbles', 6, 4]] },
  picnic: { w: 5, h: 4, pieces: () => [['lm/rug', 1, 2, 2, 2], ['bench/0', 1, 0, 2, 1], ['barrel/0', 4, 1, 1, 1], ['lm/crate', 0, 2, 1, 1], ['lm/kettle', 3, 2, 1, 0]], marks: [['petals', 3, 3], ['petals', 0, 0], ['clover', 4, 3]] },
  fishing: { w: 5, h: 3, shore: true, pieces: () => [['lm/logbench', 1, 1, 3, 1], ['lm/bucket', 4, 2, 1, 0], ['lm/crate', 0, 0, 1, 1], ['lm/sack', 4, 0, 1, 1]], marks: [['stick', 1, 2], ['pebbles', 3, 2], ['twigs', 2, 0]] },
  ring: { w: 5, h: 5, pieces: () => [['stump/1', 2, 2, 1, 1], ...[[2, 0], [1, 0], [3, 0], [0, 1], [4, 1], [0, 2], [4, 2], [0, 3], [4, 3], [1, 4], [3, 4], [2, 4]].map(([x, y], i) => [`deco/mush/${i % 3}`, x, y, 1, 0])], marks: [['leafpile', 1, 1], ['clover', 3, 3], ['petals', 1, 3]] },
  wreck: { w: 6, h: 4, pieces: () => [['lm/wreck', 1, 1, 2, 1], ['lm/logs', 3, 3, 2, 1], ['lm/crate', 4, 0, 1, 1], ['barrel/2', 0, 3, 1, 1], ['lm/sack', 5, 2, 1, 1]], marks: [['stick', 1, 2], ['stick2', 3, 1], ['twigs', 2, 3], ['rubble2', 5, 0]] },
  bones: { w: 6, h: 4, pieces: () => [['deco/drybush/0', 0, 0, 1, 0], ['deco/drybush/1', 5, 3, 1, 0]], marks: [['ribs', 1, 1], ['ribs', 3, 3], ['skull', 4, 0], ['bone', 0, 2], ['bone', 2, 2], ['ribshard', 4, 2], ['skull', 1, 3], ['bone', 5, 1]] },
  grove: { w: 5, h: 4, pieces: () => [['crystal/1', 2, 1, 1, 1], ['crystal/0', 0, 2, 1, 1], ['crystal/0', 4, 1, 1, 1], ['crystal/1', 3, 3, 1, 1], ['deco/ice/0', 1, 1, 1, 0], ['deco/ice/1', 2, 3, 1, 0], ['deco/ice/0', 4, 3, 1, 0]], marks: [['shards', 1, 2], ['shards', 3, 2], ['snowpebble', 0, 0]] },
  ship: { w: 7, h: 4, pieces: () => [['coast/ship', 1, 2, 5, 1], ['coast/anchor', 6, 3, 1, 1], ['lm/crate', 0, 3, 1, 1], ['deco/weed/0', 2, 3, 1, 2]], marks: [['driftwood', 4, 3], ['driftwood', 0, 1], ['stick2', 6, 1], ['star', 3, 3]] },
  castaway: { w: 5, h: 4, pieces: () => [['lm/mat', 2, 2, 2, 2], ['coast/mast', 1, 0, 1, 1], ['barrel/0', 4, 1, 1, 1], ['lm/crate', 0, 2, 1, 1], ['lm/kettle', 4, 3, 1, 0]], marks: [['scorch', 3, 3], ['charstick', 3, 3], ['conch', 1, 3], ['driftwood', 2, 0]] },
  drowned: { w: 6, h: 4, pieces: () => [['ruin/0', 0, 1, 1, 1], ['ruin/1', 5, 1, 1, 1], ['ruin/2', 1, 3, 1, 1], ['ruin/3', 4, 3, 1, 1], ['deco/coral/1', 2, 1, 1, 0], ['deco/coral/3', 3, 2, 1, 0]], marks: [['slab', 2, 2], ['rubble', 3, 3], ['rubble2', 1, 1], ['star2', 4, 1]] },
};
const WANTED = {
  [B.MEADOW]: ['farm', 'picnic', 'fishing', 'ring', 'circle'], [B.FOREST]: ['camp', 'moss', 'ring', 'circle', 'fishing'], [B.SNOW]: ['camp', 'circle', 'grove', 'graves', 'wreck', 'ruins'],
  [B.DESERT]: ['ruins', 'bones', 'wreck', 'camp', 'circle'], [B.SWAMP]: ['moss', 'wreck', 'ring', 'graves', 'fishing'], [B.ASH]: ['graves', 'circle', 'bones', 'grove', 'ruins'], [B.COAST]: ['ship', 'drowned', 'castaway', 'ship'],
};
const GLOWS = new Set(['crystal/0', 'crystal/1', 'deco/ice/0', 'deco/ice/1']);

export function dress(w) {
  const { terrain, biome, prop, solid, keep, seed } = w, n = W * H;
  w.deco = new Uint8Array(n); w.mark = new Uint8Array(n); w.landmarks = [];
  const road = (t) => t === T.PATH || t === T.BRIDGE || t === T.STONE;
  const wet = (t) => t === T.WATER || t === T.DEEP || t === T.MURK;

  // 1. Clear the old vegetation. This only opens ground, so nothing reachable is lost.
  for (let i = 0; i < n; i++) if (!keep[i] && REGROWN.has(prop[i])) { if (PROPS[prop[i]].solid) solid[i] = terrainSolid(terrain[i]) ? 1 : 0; prop[i] = 0; }

  const cleared = reachable(solid, w.spawn); // former tree tiles count now

  // Foes appear around a camp, so nothing solid may grow there.
  const guard = new Uint8Array(n);
  const fence = (x, y, r) => { for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) if (inside(x + dx, y + dy)) guard[idx(x + dx, y + dy)] = 1; };
  for (const c of w.camps) fence(c.x, c.y, 2);
  for (const c of w.chests) fence(c.x, c.y + 1, 0);
  fence(w.cat.x, w.cat.y, 1);

  // A tile may block only if its free neighbours stay joined around it, so no path is ever closed.
  const RING = [-W, -W + 1, 1, W + 1, W, W - 1, -1, -W - 1];
  const block = (i) => {
    if (solid[i]) return true;
    if (keep[i] || guard[i]) return false;
    let start = 0; while (start < 8 && !solid[i + RING[start]]) start++;
    if (start < 8) {
      let groups = 0, side = false;
      for (let k = 1; k <= 8; k++) {
        const j = (start + k) % 8;
        if (!solid[i + RING[j]]) side ||= j % 2 === 0;
        else { if (side) groups++; side = false; }
      }
      if (groups > 1) return false;
    }
    solid[i] = 1; return true;
  };

  // 2. Landmarks, before anything grows where they stand.
  const taken = new Uint8Array(n), rng = new Rng(hash2(seed, 4242, 1));
  const clearOf = (x, y, list, d) => list.every((o) => Math.hypot(o.x - x, o.y - y) >= d);
  const suits = (kind, def, b, x, y, near) => {
    const cx = x + (def.w >> 1), cy = y + (def.h >> 1), soil = (t) => t === GROUND[b] || (b === B.COAST && t === T.GRASS);
    if (!inside(x - 2, y - 2) || !inside(x + def.w + 1, y + def.h + 3) || biome[idx(cx, cy)] !== b || !soil(terrain[idx(cx, cy)]) || keep[idx(cx, cy)]) return false;
    for (let ty = y - 1; ty <= y + def.h; ty++) for (let tx = x - 1; tx <= x + def.w; tx++) {
      const i = idx(tx, ty), t = terrain[i], rim = tx < x || ty < y || tx >= x + def.w || ty >= y + def.h;
      if (road(t) || keep[i]) return false;
      if (def.shore && ty >= y + def.h) continue;
      if (!rim && (!soil(t) || prop[i] || !cleared[i])) return false;
    }
    if (def.shore) {
      let water = 0;
      for (let tx = x; tx < x + def.w; tx++) if (wet(terrain[idx(tx, y + def.h)]) || wet(terrain[idx(tx, y + def.h + 1)])) water++;
      if (water < 2) return false;
    }
    return clearOf(cx, cy, w.fires, near === 11 ? 7 : 10) && clearOf(cx, cy, w.chests, near === 11 ? 5 : 6) && clearOf(cx, cy, w.shrines, 17) && clearOf(cx, cy, w.ruins, 10) && clearOf(cx, cy, w.camps, 4) && clearOf(cx, cy, [w.cat], 8) && w.landmarks.every((m) => Math.hypot(m.cx - cx, m.cy - cy) >= near);
  };
  const build = (kind, b) => {
    const def = LANDMARKS[kind], home = kind === 'farm' || kind === 'picnic', coast = b === B.COAST, near = coast ? 11 : 18;
    for (let k = 0; k < 20000; k++) {
      const x = home || b === B.MEADOW ? rng.int(88, 164) : coast ? rng.int(184, 246) : rng.int(8, 240), y = home || b === B.MEADOW ? rng.int(88, 164) : coast ? rng.int(184, 246) : rng.int(8, 240);
      if (!suits(kind, def, b, x, y, near)) continue;
      const pieces = def.pieces(b), was = [];
      const fits = pieces.every(([, px, py, pw, mode]) => {
        if (mode !== 1) return true;
        for (let q = 0; q < pw; q++) { const i = idx(x + px + q, y + py), old = solid[i]; if (!block(i)) return false; if (!old) was.push(i); }
        return true;
      });
      if (!fits) { for (const i of was) solid[i] = 0; continue; }
      for (let ty = y; ty < y + def.h; ty++) for (let tx = x; tx < x + def.w; tx++) taken[idx(tx, ty)] = 1;
      for (const [name, mx, my] of def.marks) w.mark[idx(x + mx, y + my)] = marks(name)[0];
      w.landmarks.push({ kind, biome: b, x, y, w: def.w, h: def.h, cx: x + (def.w >> 1), cy: y + (def.h >> 1),
        pieces: pieces.map(([f, px, py, pw, mode]) => ({ f, x: (x + px) * 16 + pw * 8, y: (y + py + 1) * 16, tx: x + px, ty: y + py, w: pw, solid: mode === 1, flat: mode === 2, glow: GLOWS.has(f) && COLD })) });
      return true;
    }
    return false;
  };
  for (const [b, kinds] of Object.entries(WANTED)) for (const kind of kinds) build(kind, Number(b));

  // 3. Trees: one candidate per 2x2 cell, jittered, in noise-shaped woods with clearings between them.
  const open = (i) => !keep[i] && !prop[i] && !taken[i] && !terrainSolid(terrain[i]) && !road(terrain[i]) && terrain[i] !== T.ICE;
  const plant = (i, p) => { if (PROPS[p].solid && !block(i)) return false; prop[i] = p; return true; };
  const nearWater = (x, y) => { for (let d = 1; d <= 3; d++) if (wet(terrain[idx(x + d, y)]) || wet(terrain[idx(x - d, y)]) || wet(terrain[idx(x, y + d)]) || wet(terrain[idx(x, y - d)])) return true; return false; };
  for (let cy = 4; cy < H - 4; cy += 2) for (let cx = 4; cx < W - 4; cx += 2) {
    const h = hash2(cx, cy, seed + 1201), x = cx + (h & 1), y = cy + ((h >>> 1) & 1), i = idx(x, y), t = terrain[i];
    if (!open(i) || t === T.MURK || t === T.SHOAL) continue;
    const r = rand2(cx, cy, seed + 1202), wood = fbm(x / 10, y / 10, seed + 1203, 3), glade = fbm(x / 17, y / 17, seed + 1204, 2);
    if (biome[i] === B.COAST) { if (r < (t === T.GRASS ? 0.34 : wood > 0.55 ? 0.22 : 0.05)) plant(i, P.palm); continue; }
    if (t === T.SAND) { if (r < 0.06 && biome[i] !== B.SNOW && biome[i] !== B.ASH) plant(i, P.palm); continue; }
    switch (biome[i]) {
      case B.MEADOW: if (wood > 0.62 && r < 0.62) plant(i, P.tree); break;
      case B.FOREST: if (r < (glade > 0.66 ? 0.04 : wood > 0.52 ? 0.86 : wood > 0.42 ? 0.5 : 0.14)) plant(i, fbm(x / 14, y / 14, seed + 1205, 2) > 0.5 ? (r < 0.12 ? P.tree : P.pine) : P.tree); break;
      case B.SNOW: if (r < (wood > 0.56 ? 0.72 : wood > 0.46 ? 0.22 : 0.04)) plant(i, P.snowpine); break;
      case B.DESERT: if (nearWater(x, y) ? r < 0.3 : r < (wood > 0.6 ? 0.2 : 0.035)) plant(i, nearWater(x, y) ? P.palm : P.cactus); break;
      case B.SWAMP: if (r < (wood > 0.55 ? 0.55 : wood > 0.45 ? 0.2 : 0.08)) plant(i, P.deadtree); break;
      case B.ASH: if (r < (wood > 0.55 ? 0.3 : 0.05)) plant(i, P.deadtree); break;
    }
  }

  // 4. Smaller things, then the deco and ground marks that never block.
  const pickFrom = (list, h) => list[h % list.length];
  const beside = (x, y, test) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if ((dx || dy) && test(idx(x + dx, y + dy))) return true; return false; };
  for (let y = 2; y < H - 2; y++) for (let x = 2; x < W - 2; x++) {
    const i = idx(x, y), t = terrain[i], b = biome[i];
    if (keep[i] || taken[i] || prop[i]) continue;
    const r = rand2(x, y, seed + 1301), h = hash2(x, y, seed + 1302);
    if (t === T.WATER || t === T.MURK) {
      const shore = beside(x, y, (j) => !terrainSolid(terrain[j]) && terrain[j] !== T.MURK && terrain[j] !== T.BRIDGE);
      if (b === B.SEA || b === B.SNOW || b === B.DESERT || terrain[idx(x, y - 1)] === T.BRIDGE) continue;
      if (t === T.MURK) { if (r < (shore ? 0.16 : 0.05)) w.deco[i] = pickFrom(LILY, h); else if (shore && r < 0.3) w.deco[i] = pickFrom(REED, h); }
      else if (shore && r < 0.14 && !beside(x, y, (j) => terrain[j] === T.BRIDGE)) w.deco[i] = pickFrom(LILY, h);
      else if (!shore && r < 0.02) w.deco[i] = FISH[0];
      continue;
    }
    if (terrainSolid(t) || road(t) || t === T.ICE) continue;
    if (t === T.SHOAL) { if (r < 0.035) w.deco[i] = pickFrom(CORAL, h); else if (r < 0.1) w.deco[i] = pickFrom(WEED, h); else if (r < 0.125) w.deco[i] = FISH[0]; continue; }
    const bank = beside(x, y, (j) => wet(terrain[j])), foot = terrain[i - W] === T.CLIFF;
    if (b !== B.MEADOW && r > 0.985 && !bank) { plant(i, b === B.SNOW && h % 3 === 0 ? P.crystal : P.rock); continue; }
    if (foot && r < 0.5) { if (r < 0.1) plant(i, P.rock); else w.mark[i] = pickFrom(RUBBLE, h); continue; }
    if (bank && b !== B.COAST && r < 0.36) { if (b === B.SNOW || b === B.ASH) w.mark[i] = pickFrom(RECIPE[b].mark, h); else w.deco[i] = pickFrom(REED, h); continue; }
    if (t === T.SAND && b !== B.COAST) { if (r < 0.02) plant(i, P.rock); else if (r < 0.14) w.mark[i] = pickFrom(SANDY, h); continue; }
    const q = RECIPE[b]; if (!q) continue;
    const patch = noise2(x / 6, y / 6, seed + 1303);
    if (b === B.MEADOW || b === B.FOREST) {
      if (r < (b === B.MEADOW ? 0.01 : 0.022)) { plant(i, b === B.FOREST && h % 3 === 0 ? P.stump : h % 4 === 0 ? P.rock : P.bush); continue; }
      if (r < (b === B.MEADOW ? 0.3 : 0.16) && noise2(x / 8, y / 8, seed + 1304) > 0.62 && r < (b === B.MEADOW ? 0.3 : 0.16)) { plant(i, P.flower); continue; }
      if (r < (patch > 0.55 ? 0.22 : 0.05)) { plant(i, P.grass); continue; }
    } else if (b === B.SWAMP) {
      if (r < 0.015) { plant(i, P.bush); continue; }
      if (patch > 0.55 && r < 0.16) { plant(i, P.grass); continue; }
    } else if (b === B.COAST) { if (t === T.GRASS && r < (patch > 0.5 ? 0.2 : 0.06)) { plant(i, P.grass); continue; } if (r > 0.992) { plant(i, P.pot); continue; } } else if (b === B.DESERT) { if (r < 0.008) { plant(i, P.bones); continue; } } else if (b === B.ASH) { if (r < 0.015) { plant(i, P.bones); continue; } } else if (r < 0.006) { plant(i, P.crystal); continue; }
    const s = rand2(x, y, seed + 1305);
    if (s < 0.3 && beside(x, y, (j) => TREES.has(prop[j]))) w.deco[i] = pickFrom(q.under, h);
    else if (s < q.rate * (patch > 0.55 ? 2.2 : 0.5)) {
      let roll = rand2(x, y, seed + 1306) * q.deco.reduce((a, [, k]) => a + k, 0);
      w.deco[i] = pickFrom(q.deco.find(([, k]) => (roll -= k) < 0)?.[0] || q.deco[0][0], h);
    } else if (s > 1 - q.marked * (patch < 0.45 ? 1.5 : 0.8)) w.mark[i] = pickFrom(q.mark, h >>> 4);
  }

  // 5. The flat tops of the cliffs. Nothing walks there, so anything but a breakable prop may stand on them.
  const TOPS = { [B.MEADOW]: P.tree, [B.FOREST]: P.pine, [B.SNOW]: P.snowpine, [B.DESERT]: P.cactus, [B.SWAMP]: P.deadtree, [B.ASH]: P.deadtree, [B.COAST]: P.palm };
  const high = (i) => terrain[i] === T.CLIFF;
  for (let y = 3; y < H - 3; y++) for (let x = 3; x < W - 3; x++) {
    const i = idx(x, y), b = biome[i], q = RECIPE[b];
    // Only well inside a plateau, so nothing is drawn over the rock face below it.
    if (!q || keep[i] || prop[i] || !high(i) || !high(i - 1) || !high(i + 1) || !high(i - W) || !high(i + W) || !high(i + 2 * W)) continue;
    const r = rand2(x, y, seed + 1401), h = hash2(x, y, seed + 1402), wood = noise2(x / 7, y / 7, seed + 1403);
    if (r < (wood > 0.6 ? 0.14 : 0.015)) prop[i] = TOPS[b];
    else if (r < 0.19) prop[i] = r < 0.165 ? P.rock : 0;
    else if (r < 0.28) w.deco[i] = pickFrom(q.under, h);
    else if (r < 0.42) w.mark[i] = pickFrom(q.mark, h >>> 4);
  }

  w.reach = reachable(solid, w.spawn);
  return w;
}
