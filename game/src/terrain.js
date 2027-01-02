// Paints the ground one 256x256 px chunk at a time. Terrain borders are resolved per pixel from the tile grid, which
// gives organic shorelines, foam, grass fringes and cliffs with height instead of visible squares.
import { T, B, W, H, idx } from './rules/worldgen.js';
import { hash2, noise2 } from './rules/rng.js';
import { DECALS } from './rules/dress.js';

export const CHUNK = 16; // tiles
const TS = 16;
export const SIZE = CHUNK * TS;
const M = 20, S = SIZE + 2 * M;

const hex = (h) => { const n = parseInt(h, 16); return (0xff000000 | ((n & 255) << 16) | (n & 0xff00) | (n >> 16)) >>> 0; };
const shade = (c, k) => (0xff000000 | (((c >> 16) & 255) * k) << 16 | (((c >> 8) & 255) * k) << 8 | ((c & 255) * k)) >>> 0;

const C = {
  water: hex('71ddee'), mid: hex('79b8ce'), deep: hex('5fcbe2'), foam: hex('ffffff'), bank: hex('965340'), bankSnow: hex('bfa49e'),
  murk: hex('bc84b5'), murkMid: hex('a26a83'), murkBank: hex('584b46'), murkFoam: hex('ecd9ea'),
  lava: hex('ff9554'), lavaSpot: hex('e46d3a'), lavaRim: hex('ffe18d'), lavaBank: hex('4e484a'),
  ice: hex('b8dce5'), iceLine: hex('d9f3f8'), white: hex('ffffff'), snowEdge: hex('d2c9c9'),
  shoal: hex('a5ecec'), shoalLine: hex('c8f5f1'), wet: hex('e3b483'),
  sand: hex('ffcb8d'), sandDot: hex('ffbc75'), ink: hex('141b1b'), wood: hex('7d3e24'),
  cinder: hex('657766'), cinderDark: hex('56634d'), cinderLight: hex('7d8d7e'),
};
// Darker fringe where a softer terrain overlaps a lower one.
const FRINGE = { [T.GRASS]: hex('a8a129'), [T.FOREST]: hex('56864c'), [T.DESERT]: hex('ef914f'), [T.SNOW]: hex('d2c9c9'), [T.SWAMP]: hex('8e7c73'), [T.ASH]: hex('4e484a'), [T.SAND]: hex('ffad5d') };
const RANK = [];
[T.DEEP, T.WATER, T.SHOAL, T.MURK, T.LAVA, T.ICE, T.BRIDGE, T.PATH, T.SAND, T.ASH, T.SWAMP, T.DESERT, T.GRASS, T.FOREST, T.SNOW, T.STONE, T.CLIFF].forEach((t, i) => { RANK[t] = i; });
// Terrains in one group have no visible border between them.
const GROUP = []; for (let t = 0; t < 17; t++) GROUP[t] = t;
GROUP[T.DEEP] = GROUP[T.BRIDGE] = GROUP[T.SHOAL] = T.WATER;
const CLIFFS = {
  green: { rim: hex('8d977f'), face: hex('5f7160'), line: hex('56634d'), low: hex('46402e') },
  brown: { rim: hex('f2ad7d'), face: hex('bd7959'), line: hex('965340'), low: hex('543c52') },
  dark: { rim: hex('7d8d7e'), face: hex('4e484a'), line: hex('46402e'), low: hex('2c2a2b') },
};
const CLIFF_OF = { [B.DESERT]: CLIFFS.brown, [B.COAST]: CLIFFS.brown, [B.ASH]: CLIFFS.dark };
const GROUND_TEX = { [T.GRASS]: 0, [T.FOREST]: 1, [T.DESERT]: 2, [T.SNOW]: 3, [T.SWAMP]: 4 };
const TOP_OF = { [B.MEADOW]: T.GRASS, [B.FOREST]: T.FOREST, [B.DESERT]: T.DESERT, [B.SNOW]: T.SNOW, [B.SWAMP]: T.SWAMP, [B.ASH]: T.ASH, [B.COAST]: T.SAND };
const FACE = 17; // cliff height in px
// Soft patches of a second tone break up the flat ground: [shadow colour, light colour].
const TONE = {
  [T.GRASS]: ['a1b23a', 'bcc94a'], [T.FOREST]: ['68993a', '80aa38'], [T.DESERT]: ['f7a25a', 'ffba6b'], [T.SNOW]: ['e4e0ee', 'fbf8fb'],
  [T.SWAMP]: ['a58a78', 'bda28c'], [T.ASH]: ['5a6d5c', '708770'], [T.SAND]: ['fbc084', 'ffd49c'],
};
// Each ground colour is swapped for its tone, so the texture's darker strokes stay visible.
const FLAT = { [T.GRASS]: 'adbc3a', [T.FOREST]: '74a334', [T.DESERT]: 'ffad5d', [T.SNOW]: 'f2eaf1', [T.SWAMP]: 'b3957f', [T.ASH]: '657766', [T.SAND]: 'ffcb8d' };
const TONES = []; for (const t in TONE) TONES[t] = { flat: hex(FLAT[t]), dark: hex(TONE[t][0]), light: hex(TONE[t][1]) };

export class TerrainPainter {
  constructor(world, image, frames) {
    this.w = world;
    const cv = new OffscreenCanvas(1, 1), g = cv.getContext('2d', { willReadFrequently: true });
    const tex = (name) => {
      const f = frames[name].frame;
      cv.width = f.w; cv.height = f.h; g.clearRect(0, 0, f.w, f.h);
      g.drawImage(image, f.x, f.y, f.w, f.h, 0, 0, f.w, f.h);
      return { w: f.w, h: f.h, d: new Uint32Array(g.getImageData(0, 0, f.w, f.h).data.buffer) };
    };
    this.ground = [0, 1, 2, 3, 4].map((i) => tex(`tex/ground/${i}`));
    this.path = [0, 1, 2].map((i) => tex(`tex/path/${i}`));
    this.decals = DECALS.map((n) => (n ? tex(n) : null));
    this.cobble = tex('tex/cobble/0'); this.brick = tex('tex/brick/0'); this.plank = tex('tex/plank/0');
    this.crack = [tex('tex/crack/0'), tex('tex/crack/1')];
    // Small repeating wobble tables keep per-pixel noise cheap.
    this.jx = new Int8Array(4096); this.jy = new Int8Array(4096);
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
      const v = (s) => Math.round((noise2(x / 5, y / 5, s) * 0.65 + noise2(x / 2, y / 2, s + 9) * 0.35 - 0.5) * 11);
      this.jx[y * 64 + x] = v(3); this.jy[y * 64 + x] = v(77);
    }
    this.terr = new Uint8Array(S * S); this.dist = new Uint8Array(S * S); this.south = new Uint8Array(S * S);
    this.pixels = new Uint32Array(SIZE * SIZE);
  }

  tile(x, y) { return x < 0 || y < 0 || x >= W || y >= H ? T.DEEP : this.w.terrain[idx(x, y)]; }

  /** Step 1: which terrain owns each pixel, including a margin so chunks join without seams. */
  resolve(ox, oy) {
    const { terr, jx, jy } = this, wgt = new Float32Array(17);
    for (let py = 0; py < S; py++) for (let px = 0; px < S; px++) {
      const wx = ox + px, wy = oy + py, own = this.tile(wx >> 4, wy >> 4);
      if (own === T.BRIDGE) { terr[py * S + px] = own; continue; }
      const j = ((wy & 63) << 6) | (wx & 63), x = wx + jx[j] - 8, y = wy + jy[j] - 8, tx = x >> 4, ty = y >> 4;
      const fix = (t) => (t === T.BRIDGE ? own : t);
      const a = fix(this.tile(tx, ty)), b = fix(this.tile(tx + 1, ty)), c = fix(this.tile(tx, ty + 1)), d = fix(this.tile(tx + 1, ty + 1));
      if (a === b && b === c && c === d) { terr[py * S + px] = a; continue; }
      const fx = (x & 15) / 16, fy = (y & 15) / 16;
      wgt[a] = wgt[b] = wgt[c] = wgt[d] = 0;
      wgt[a] += (1 - fx) * (1 - fy); wgt[b] += fx * (1 - fy); wgt[c] += (1 - fx) * fy; wgt[d] += fx * fy;
      let best = a;
      for (const t of [b, c, d]) if (wgt[t] > wgt[best] || (wgt[t] === wgt[best] && RANK[t] > RANK[best])) best = t;
      terr[py * S + px] = best;
    }
  }

  /** Step 2: distance to the nearest other terrain (thirds of a pixel) and cliff height below each pixel. */
  measure() {
    const { terr, dist, south } = this, g = (i) => GROUP[terr[i]];
    dist.fill(255);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const i = y * S + x, me = g(i); let d = 255;
      if (x > 0) d = Math.min(d, g(i - 1) !== me ? 3 : dist[i - 1] + 3);
      if (y > 0) {
        d = Math.min(d, g(i - S) !== me ? 3 : dist[i - S] + 3);
        if (x > 0) d = Math.min(d, g(i - S - 1) !== me ? 4 : dist[i - S - 1] + 4);
        if (x < S - 1) d = Math.min(d, g(i - S + 1) !== me ? 4 : dist[i - S + 1] + 4);
      }
      dist[i] = Math.min(250, d);
    }
    for (let y = S - 1; y >= 0; y--) for (let x = S - 1; x >= 0; x--) {
      const i = y * S + x, me = g(i); let d = dist[i];
      if (x < S - 1) d = Math.min(d, g(i + 1) !== me ? 3 : dist[i + 1] + 3);
      if (y < S - 1) {
        d = Math.min(d, g(i + S) !== me ? 3 : dist[i + S] + 3);
        if (x < S - 1) d = Math.min(d, g(i + S + 1) !== me ? 4 : dist[i + S + 1] + 4);
        if (x > 0) d = Math.min(d, g(i + S - 1) !== me ? 4 : dist[i + S - 1] + 4);
      }
      dist[i] = d;
      south[i] = terr[i] === T.CLIFF ? Math.min(60, 1 + (y < S - 1 ? south[i + S] : 40)) : 0;
    }
  }

  /** The region a pixel belongs to, with a wobbled border, so paths, paving and cliff tops never change along a straight seam. */
  region(wx, wy) {
    // Broad bends from the table read at half scale, plus a little fine grain: a ragged edge without stray specks.
    const j = ((wy & 63) << 6) | (wx & 63), k = (((wy >> 1) & 63) << 6) | ((wx >> 1) & 63);
    const bx = Math.min(W - 1, Math.max(0, (wx + this.jx[k] * 2 + (this.jx[j] >> 1)) >> 4)), by = Math.min(H - 1, Math.max(0, (wy + this.jy[k] * 2 + (this.jy[j] >> 1)) >> 4));
    return this.w.biome[idx(bx, by)];
  }

  groundPixel(t, wx, wy, biome) {
    const h = hash2(wx >> 4, wy >> 4, 5), u = wx & 15, v = wy & 15;
    if (t === T.SAND) return (hash2(wx, wy, 8) & 127) === 0 ? C.sandDot : C.sand;
    if (t === T.PATH) return this.path[biome === B.MEADOW || biome === B.DESERT ? 0 : biome === B.FOREST ? 1 : 2].d[v * 16 + u];
    if (t === T.STONE) {
      const q = biome === B.MEADOW || biome === B.DESERT || biome === B.SNOW ? this.brick : this.cobble;
      return q.d[(wy % q.h) * q.w + (wx % q.w)];
    }
    if (t === T.ASH) { // loose cinders; the cracks are decals, so they never form rectangles
      const g = hash2(wx >> 1, wy >> 1, 6) & 255;
      return g < 3 ? C.cinderDark : g < 5 ? C.cinderLight : C.cinder;
    }
    const q = this.ground[GROUND_TEX[t] ?? 0], k = (h & 255) < 74 ? 1 + ((h >> 8) & 3) : 0;
    return q.d[v * q.w + k * 16 + u];
  }

  /** Swaps the plain ground colour for a lighter or darker one in broad, soft-edged patches. */
  tone(c, t, wx, wy, i) {
    const q = TONES[t]; if (!q || c !== q.flat) return c;
    const j = ((wy & 63) << 6) | (wx & 63), x = (wx + this.jx[j] * 2) >> 2, y = (wy + this.jy[j] * 2) >> 2, k = y * 1024 + x;
    let v = this.tones.get(k);
    if (v === undefined) { v = noise2(x / 17, y / 17, 301) * 0.7 + noise2(x / 6, y / 6, 302) * 0.3; this.tones.set(k, v); }
    const d = ((wx ^ wy) & 1) * 0.02;
    return v + d < 0.4 ? q.dark : v - d > 0.63 ? q.light : c;
  }

  /** Flat detail (cracks, puddles, bones, drifts) stamped into the chunk, never spilling onto other terrain. */
  decorate(cx, cy) {
    const { terr, pixels, decals } = this, x0 = cx * SIZE, y0 = cy * SIZE;
    for (let ty = cy * CHUNK - 1; ty <= (cy + 1) * CHUNK; ty++) for (let tx = cx * CHUNK - 2; tx <= (cx + 1) * CHUNK; tx++) {
      if (tx < 0 || ty < 0 || tx >= W || ty >= H) continue;
      const i = idx(tx, ty), q = decals[this.w.mark[i]]; if (!q) continue;
      const h = hash2(tx, ty, 61), own = this.w.terrain[i], flip = h & 64;
      const ox = tx * TS + 8 - (q.w >> 1) + (h % 7) - 3 - x0, oy = ty * TS + 8 - (q.h >> 1) + ((h >>> 8) % 7) - 3 - y0;
      for (let v = Math.max(0, -oy); v < q.h && oy + v < SIZE; v++) for (let u = Math.max(0, -ox); u < q.w && ox + u < SIZE; u++) {
        const c = q.d[v * q.w + (flip ? q.w - 1 - u : u)];
        if (c >>> 24 > 127 && terr[(oy + v + M) * S + ox + u + M] === own) pixels[(oy + v) * SIZE + ox + u] = c;
      }
    }
  }

  /** Returns the chunk as an RGBA buffer, SIZE x SIZE. */
  paint(cx, cy) {
    const ox = cx * SIZE - M, oy = cy * SIZE - M, { terr, dist, south, pixels } = this;
    this.resolve(ox, oy); this.measure(); this.tones = new Map();
    for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
      const i = (y + M) * S + x + M, t = terr[i], d = dist[i], wx = cx * SIZE + x, wy = cy * SIZE + y;
      const tx = Math.min(W - 1, wx >> 4), ty = Math.min(H - 1, wy >> 4), biome = this.w.biome[idx(tx, ty)];
      let c;
      switch (t) {
        case T.DEEP: case T.WATER: {
          // Land above water shows its earthy bank, so the shore reads as a drop.
          let up = 0; for (let k = 1; k <= 5; k++) if (GROUP[terr[i - k * S]] !== T.WATER) { up = 6 - k; break; }
          const e = d - up * 3, rough = hash2(wx >> 1, wy >> 1, 4) & 7;
          if (e <= 3 || (up && d <= 15 && e <= 4)) c = biome === B.SNOW ? C.bankSnow : C.bank;
          else if (e <= 9 && rough) c = C.foam;
          else if (e <= 18) c = C.mid;
          else c = t === T.DEEP && d > 40 ? C.deep : C.water;
          break;
        }
        case T.SHOAL: { // clear and shallow: wet sand, a line of foam, then the bottom shining through
          const wave = (wy + this.jx[((wy & 63) << 6) | (wx & 63)] * 2) % 23, rough = hash2(wx >> 1, wy >> 1, 4) & 7;
          c = d <= 4 ? C.wet : d <= 8 && rough ? C.foam : wave === 0 && hash2(wx >> 4, wy >> 3, 9) % 3 === 0 ? C.shoalLine : C.shoal;
          break;
        }
        case T.MURK: c = d <= 5 ? C.murkBank : d <= 8 ? C.murkFoam : d <= 18 ? C.murkMid : C.murk; break;
        case T.LAVA: c = d <= 5 ? C.lavaBank : d <= 9 ? C.lavaRim : (hash2(wx >> 2, wy >> 1, 2) % 41 === 0 ? C.lavaSpot : C.lava); break;
        case T.ICE: c = d <= 5 ? C.snowEdge : d <= 10 ? C.white : ((wx + wy) % 37 < 3 && hash2((wx - wy) >> 4, (wx + wy) >> 5, 3) & 1 ? C.iceLine : C.ice); break;
        case T.BRIDGE: {
          c = this.plank.d[(wy & 15) * 16 + (wx & 15)];
          const v = wy & 15, u = wx & 15, wet = (q) => q === T.WATER || q === T.DEEP || q === T.SHOAL || q === T.MURK || q === T.LAVA;
          if (v >= 13 && wet(this.tile(tx, ty + 1))) c = v === 15 ? C.ink : C.wood;
          else if ((v === 0 && wet(this.tile(tx, ty - 1))) || (u === 0 && wet(this.tile(tx - 1, ty))) || (u === 15 && wet(this.tile(tx + 1, ty)))) c = C.ink;
          break;
        }
        case T.CLIFF: {
          const q = CLIFF_OF[biome] || CLIFFS.green, s = south[i];
          if (s <= FACE) {
            const col = hash2(wx >> 2, 0, 12) & 3;
            c = s <= 1 ? C.ink : s <= 4 ? q.low : s === FACE ? q.rim : (wx & 3) === 0 && col < 2 ? q.line : (hash2(wx >> 1, wy >> 1, 13) & 31) === 0 ? q.line : q.face;
            if (d <= 3 && s > 1) c = C.ink;
          } else if (d <= 3) c = C.ink;
          else if (d <= 8 || s <= FACE + 2) c = q.rim;
          else { const near = this.region(wx, wy) || biome, top = TOP_OF[near] ?? T.GRASS; c = this.tone(this.groundPixel(top, wx, wy, near), top, wx, wy, i); }
          break;
        }
        default: {
          c = this.tone(this.groundPixel(t, wx, wy, this.region(wx, wy) || biome), t, wx, wy, i);
          if (t === T.STONE) { if (d <= 3) c = shade(c, 0.62); else if (d <= 6) c = shade(c, 0.84); }
          else if (d <= 7 && FRINGE[t]) {
            for (const o of [i - 2, i + 2, i - 2 * S, i + 2 * S, i - 1, i + 1]) if (terr[o] !== t && RANK[terr[o]] < RANK[t] && terr[o] !== T.WATER && terr[o] !== T.DEEP && terr[o] !== T.SHOAL) { c = FRINGE[t]; break; }
          }
          // Cliffs cast a short shadow on the ground below them.
          for (let k = 1; k <= 5; k++) if (terr[i - k * S] === T.CLIFF) { c = shade(c, k <= 3 ? 0.72 : 0.86); break; }
        }
      }
      pixels[y * SIZE + x] = c;
    }
    this.decorate(cx, cy);
    return pixels.buffer.slice(0);
  }
}

/** One pixel per tile, for the map screen and minimap. */
export function paintMap(world) {
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), im = g.createImageData(W, H), d = new Uint32Array(im.data.buffer);
  const col = [hex('5fb4cc'), hex('79cfe0'), C.sand, hex('adbc3a'), hex('74a334'), hex('ffad5d'), hex('f2eaf1'), hex('b3957f'), hex('c9754f'), hex('6b5a4c'), hex('d9cbb8'), hex('b0532b'), hex('657766'), C.murk, C.ice, C.lava, C.shoal];
  for (let i = 0; i < W * H; i++) d[i] = world.prop[i] >= 1 && world.prop[i] <= 6 ? shade(col[world.terrain[i]], 0.78) : col[world.terrain[i]];
  g.putImageData(im, 0, 0);
  return cv;
}
