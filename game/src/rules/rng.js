// Seeded randomness and noise whose sequences we own: same seed, same world, on every browser.

/** Small, fast 32-bit PRNG (mulberry32). */
export class Rng {
  constructor(seed) { this.s = seed >>> 0; }
  next() {
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(a, b) { return a + Math.floor(this.next() * (b - a + 1)); }
  range(a, b) { return a + this.next() * (b - a); }
  chance(p) { return this.next() < p; }
  pick(list) { return list[Math.floor(this.next() * list.length)]; }
  /** Child stream, so adding rolls to one system never reshuffles another. */
  fork(tag) { return new Rng(hash2(tag, 7919, this.s)); }
}

/** Stateless hash of a cell, 0..2^32-1. */
export function hash2(x, y, seed = 0) {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(seed | 0, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h = Math.imul(h ^ (h >>> 16), 2246822519);
  return (h ^ (h >>> 13)) >>> 0;
}
export const rand2 = (x, y, seed = 0) => hash2(x, y, seed) / 4294967296;

const fade = (t) => t * t * (3 - 2 * t);

/** Value noise, 0..1. */
export function noise2(x, y, seed) {
  const ix = Math.floor(x), iy = Math.floor(y), fx = fade(x - ix), fy = fade(y - iy);
  const a = rand2(ix, iy, seed), b = rand2(ix + 1, iy, seed), c = rand2(ix, iy + 1, seed), d = rand2(ix + 1, iy + 1, seed);
  return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
}

/** Fractal noise, 0..1; every octave has its own seed. */
export function fbm(x, y, seed, octaves = 4) {
  let sum = 0, amp = 1, norm = 0;
  for (let o = 0; o < octaves; o++) {
    sum += amp * noise2(x, y, seed + o * 101);
    norm += amp; amp *= 0.5; x *= 2; y *= 2;
  }
  return sum / norm;
}
