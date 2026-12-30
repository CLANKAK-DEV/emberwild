// Path finding on the tile grid. A Field is a distance map around one goal: every walker heading there reads the
// same map, so a whole pack costs one search. Eight directions, costs 10 and 14, never cutting a solid corner.
// Nothing here allocates after set-up.
import { TILE, boxSweep } from './motion.js';

export const FAR = 0x3fffffff;
const DX = [1, -1, 0, 0, 1, 1, -1, -1], DY = [0, 0, 1, -1, 1, -1, 1, -1], COST = [10, 10, 10, 10, 14, 14, 14, 14];
const CELL = 2048; // a heap key is distance * CELL + cell, so a window holds at most 45 x 45 cells
let heap = new Int32Array(CELL * 8), size = 0;

function push(key) {
  let i = size++;
  for (; i > 0; ) { const p = (i - 1) >> 1; if (heap[p] <= key) break; heap[i] = heap[p]; i = p; }
  heap[i] = key;
}
function pop() {
  const top = heap[0], key = heap[--size];
  let i = 0;
  for (;;) { let c = 2 * i + 1; if (c >= size) break; if (c + 1 < size && heap[c + 1] < heap[c]) c++; if (heap[c] >= key) break; heap[i] = heap[c]; i = c; }
  heap[i] = key;
  return top;
}

export class Field {
  constructor(radius = 20) {
    this.r = radius; this.n = radius * 2 + 1;
    if (this.n * this.n > CELL) throw new RangeError('field radius too large');
    this.dist = new Int32Array(this.n * this.n); this.open = new Uint8Array(this.n * this.n);
    this.grid = null; this.tx = this.ty = 0; this.x0 = this.y0 = 0; this.at0 = 0; this.used = 0;
  }
  build(grid, tx, ty) {
    const { n, dist, open } = this, { solid, w, h } = grid, x0 = tx - this.r, y0 = ty - this.r;
    this.grid = grid; this.tx = tx; this.ty = ty; this.x0 = x0; this.y0 = y0;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const mx = x0 + x, my = y0 + y; open[y * n + x] = mx >= 0 && my >= 0 && mx < w && my < h && !solid[my * w + mx] ? 1 : 0; }
    dist.fill(FAR); size = 0;
    const goal = this.r * n + this.r; dist[goal] = 0; push(goal);
    while (size) {
      const key = pop(), c = key % CELL, d = (key / CELL) | 0;
      if (d > dist[c]) continue;
      const x = c % n, y = (c / n) | 0;
      for (let k = 0; k < 8; k++) {
        const j = this.step(x, y, k);
        if (j >= 0 && d + COST[k] < dist[j]) { dist[j] = d + COST[k]; push(dist[j] * CELL + j); }
      }
    }
  }
  /** The window cell one step from (x, y) in direction k, or -1 when that step is not allowed. */
  step(x, y, k) {
    const { n, open } = this, nx = x + DX[k], ny = y + DY[k];
    if (nx < 0 || ny < 0 || nx >= n || ny >= n || !open[ny * n + nx]) return -1;
    if (k > 3 && (!open[y * n + nx] || !open[ny * n + x])) return -1;
    return ny * n + nx;
  }
  /** Distance from map tile (tx, ty) to the goal, FAR when unknown. */
  at(tx, ty) { const x = tx - this.x0, y = ty - this.y0; return x < 0 || y < 0 || x >= this.n || y >= this.n ? FAR : this.dist[y * this.n + x]; }
  /** The next cell on a shortest way from window cell c, or -1. */
  down(c) {
    const x = c % this.n, y = (c / this.n) | 0;
    for (let k = 0; k < 8; k++) { const j = this.step(x, y, k); if (j >= 0 && this.dist[j] + COST[k] === this.dist[c]) return j; }
    return -1;
  }
  /**
   * Where a body at (x, y) should head next: the farthest of the next few path tiles it can walk to in a straight
   * line, else the next one. False when it is already in the goal tile or no way is known.
   */
  waypoint(x, y, hw, hh, out) {
    const tx = Math.floor(x / TILE), ty = Math.floor(y / TILE), d = this.at(tx, ty);
    if (d === FAR || d === 0) return false;
    let c = (ty - this.y0) * this.n + (tx - this.x0), found = false;
    for (let i = 0; i < 6; i++) {
      c = this.down(c); if (c < 0) break;
      const px = (this.x0 + (c % this.n)) * TILE + TILE / 2, py = (this.y0 + ((c / this.n) | 0)) * TILE + TILE / 2;
      if (found && !boxSweep(this.grid, x, y, px, py, hw, hh)) break; // the first step is always a neighbour: moveBox slides into it
      out.x = px; out.y = py; found = true;
    }
    return found;
  }
}

/** A fixed pool of fields, shared by goal tile. At most `budget` searches run per frame. */
export class FieldCache {
  constructor(max = 32, budget = 3) { this.max = max; this.budget = budget; this.list = []; this.now = 0; this.left = budget; this.builds = 0; }
  tick(now) { this.now = now; this.left = this.budget; }
  /** The field for goal tile (tx, ty), rebuilt when older than ttl seconds. Null when this frame is out of budget. */
  get(grid, tx, ty, ttl) {
    let f = null, old = null;
    for (const q of this.list) { if (q.grid === grid && q.tx === tx && q.ty === ty) { f = q; break; } if (!old || q.used < old.used) old = q; }
    if (!f || this.now - f.at0 > ttl || this.now < f.at0) {
      if (this.left <= 0) { if (f) f.used = this.now; return f; } // a slightly old map beats none
      if (!f) { if (this.list.length < this.max) this.list.push((f = new Field())); else f = old; }
      this.left--; this.builds++; f.build(grid, tx, ty); f.at0 = this.now;
    }
    f.used = this.now;
    return f;
  }
}
