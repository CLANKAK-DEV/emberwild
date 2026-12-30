// What a group of foes decides together: whose turn it is to attack, and where to stand while waiting.

/** Signed angular difference a - b, in -PI..PI. */
export const turn = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const FIGHTING = new Set(['hunt', 'tell', 'act', 'rest', 'hit']);
const CROWD = 2.1; // a neighbour closer than this angle (radians) pushes a waiting foe aside

/**
 * How hard foe `me` should circle the hero (px, py) to get away from the others: the sign is the direction of
 * growing angle, the size 0..1 and more. Uses no memory, so it can never hand out the same place twice.
 */
export function spreadPush(me, foes, px, py) {
  const a = Math.atan2(me.y - py, me.x - px);
  let s = 0;
  for (const o of foes) {
    if (o === me || o.gone || !FIGHTING.has(o.mode) || Math.abs(o.x - px) > 140 || Math.abs(o.y - py) > 140) continue;
    const d = turn(a, Math.atan2(o.y - py, o.x - px)), w = 1 - Math.abs(d) / CROWD;
    if (w > 0) s += (Math.abs(d) < 0.02 ? me.side : Math.sign(d)) * w;
  }
  return s;
}

/**
 * Attack turns go to whoever has waited longest. Only foes that asked this frame or the last one count, so a foe
 * that is blocked or has died never holds up the others. `free` is the number of unused tokens.
 */
export function mayAttack(me, foes, frame, free) {
  if (free <= 0) return false;
  let ahead = 0;
  for (const o of foes) if (o !== me && !o.gone && !o.token && o.askFrame >= frame - 1 && o.waitSince < me.waitSince && ++ahead >= free) return false;
  return true;
}

/** Buckets of 16 px, refilled once a frame, so keeping foes apart does not compare every pair. */
export class Buckets {
  constructor() { this.head = new Int32Array(256); this.next = new Int32Array(64); this.cx = new Int32Array(64); this.cy = new Int32Array(64); this.foes = []; this.out = []; }
  fill(foes) {
    if (foes.length > this.next.length) { const n = foes.length * 2; this.next = new Int32Array(n); this.cx = new Int32Array(n); this.cy = new Int32Array(n); }
    this.foes = foes; this.head.fill(-1);
    for (let i = 0; i < foes.length; i++) { const x = Math.floor(foes[i].x / 16), y = Math.floor(foes[i].y / 16), h = hash(x, y); this.cx[i] = x; this.cy[i] = y; this.next[i] = this.head[h]; this.head[h] = i; }
  }
  /** Everyone within one bucket of (x, y). The returned array is reused by the next call. */
  near(x, y) {
    const out = this.out, bx = Math.floor(x / 16), by = Math.floor(y / 16); out.length = 0;
    for (let ty = by - 1; ty <= by + 1; ty++) for (let tx = bx - 1; tx <= bx + 1; tx++)
      for (let i = this.head[hash(tx, ty)]; i >= 0; i = this.next[i]) if (this.cx[i] === tx && this.cy[i] === ty && this.foes[i]) out.push(this.foes[i]);
    return out;
  }
}
const hash = (x, y) => (Math.imul(x, 73) ^ Math.imul(y, 151)) & 255;
