// The Sunken Coast: a seventh land in the sea of the south-east corner, joined to the island by one pier.
// It runs after every older place is fixed and only adds to the ends of the lists, because saves refer to them by number.
import { W, H, T, B, DIRS, idx, terrainSolid, reachable } from './tiles.js';
import { fbm, rand2 } from './rng.js';

const MID = 221, REACH = 31, GAP = 6, RIM = 7; // the coast's middle and size, sea kept to the island, and to the map's edge
const COURT = { x: 231, y: 231, r: 12.3 }; // moved on islands where the old land reaches that far
const sea = (t) => t === T.WATER || t === T.DEEP;

export function addCoast(w, seen) {
  const { terrain, biome, prop, solid, keep, seed } = w, n = W * H;
  w.main = { fires: w.fires.length, chests: w.chests.length, camps: w.camps.length, shrines: w.shrines.length, npcs: w.npcs.length };

  // 1. How far each sea tile lies from the old island.
  const away = new Uint8Array(n).fill(255); let edge = [];
  for (let i = 0; i < n; i++) if (biome[i] || !sea(terrain[i])) { away[i] = 0; edge.push(i); }
  for (let d = 1; d <= GAP; d++) { const next = []; for (const i of edge) { const x = i % W, y = (i / W) | 0; for (let b = Math.max(0, y - 1); b <= Math.min(H - 1, y + 1); b++) for (let a = Math.max(0, x - 1); a <= Math.min(W - 1, x + 1); a++) if (away[idx(a, b)] === 255) { away[idx(a, b)] = d; next.push(idx(a, b)); } } edge = next; }

  // 2. The land: one ragged piece of sand with pools, a few rocks and some dune grass.
  const land = new Uint8Array(n), free = (x, y) => x >= 3 && y >= 3 && x < W - RIM && y < H - RIM && away[idx(x, y)] === 255;
  const disc = []; for (let y = -13; y <= 13; y++) for (let x = -13; x <= 13; x++) if (Math.hypot(x, y) < 13) disc.push([x, y]);
  const room = (cx, cy) => { let c = 0; for (const [x, y] of disc) if (free(cx + x, cy + y)) c++; return c; };
  let court = COURT, most = room(COURT.x, COURT.y);
  for (let y = 236; y > 205 && most < disc.length; y--) for (let x = 236; x > 205 && most < disc.length; x--) { const c = room(x, y); if (c > most) { most = c; court = { x, y }; } }
  const inCourt = (x, y) => Math.hypot(x - court.x, y - court.y);
  for (let y = MID - REACH - 8; y < H - RIM; y++) for (let x = MID - REACH - 8; x < W - RIM; x++) {
    const d = Math.hypot(x - MID, y - MID) / REACH + (fbm(x / 9, y / 9, seed + 701, 3) - 0.5) * 0.6;
    if (free(x, y) && (d < 0.95 || inCourt(x, y) < 13)) land[idx(x, y)] = 1;
  }
  const whole = reachable(land.map((v) => 1 - v), court), on = (i) => whole[i] === 1;
  const box = []; for (let i = 0; i < n; i++) if (on(i)) box.push(i);
  for (const i of box) {
    const x = i % W, y = (i / W) | 0, pool = fbm(x / 7, y / 7, seed + 702, 3), high = fbm(x / 9, y / 9, seed + 703, 3), green = fbm(x / 8, y / 8, seed + 704, 2);
    biome[i] = B.COAST; prop[i] = 0;
    const inner = DIRS.every(([a, b]) => on(idx(x + a * 3, y + b * 3)));
    terrain[i] = !inner ? T.SAND : high > 0.66 ? T.CLIFF : pool > 0.6 ? T.SHOAL : green > 0.64 ? T.GRASS : T.SAND;
  }
  // A cliff needs company, or it reads as a post.
  for (let pass = 0; pass < 3; pass++) for (const i of box) if (terrain[i] === T.CLIFF && [-W - 1, -W, -W + 1, -1, 1, W - 1, W, W + 1].filter((o) => terrain[i + o] === T.CLIFF).length < 4) terrain[i] = T.SAND;
  // The sea runs shallow round the sand, two tiles deep at most, and never next to the old island.
  const shallows = []; let rim = box; for (let d = 0; d < 2; d++) { const next = []; for (const i of rim) for (const [a, b] of DIRS) { const x = (i % W) + a, y = ((i / W) | 0) + b, j = idx(x, y); if (sea(terrain[j]) && !biome[j] && free(x, y) && (d === 0 || rand2(x, y, seed + 705) < 0.6)) { terrain[j] = T.SHOAL; biome[j] = B.COAST; next.push(j); } } shallows.push(...next); rim = next; }

  // 3. The drowned court, kept clear for its guardian.
  w.court = { x: court.x, y: court.y }; w.shrines.push({ id: 'tide', name: 'The Drowned Court', x: court.x, y: court.y, biome: B.COAST });
  for (let y = court.y - 12; y <= court.y + 12; y++) for (let x = court.x - 12; x <= court.x + 12; x++) { const d = inCourt(x, y), i = idx(x, y); if (d > COURT.r || !free(x, y)) continue; terrain[i] = d < 9.5 ? T.STONE : T.SHOAL; biome[i] = B.COAST; keep[i] = 1; prop[i] = 0; }
  const before = w.decor.length;
  for (const [dx, dy] of [[-7, -5], [7, -5], [-7, 5], [7, 5]]) w.decor.push({ s: 'pillar/1', x: court.x + dx, y: court.y + dy, w: 1, h: 1 });

  // 4. The pier: the shortest straight crossing, two tiles wide, from open ground to open ground.
  const walk = (i) => biome[i] === B.COAST && !terrainSolid(terrain[i]), home = (i) => seen[i] && biome[i] !== B.COAST && !solid[i];
  let best = null;
  for (const i of box) for (const [step, side] of [[-1, W], [-W, 1]]) {
    if (!walk(i) || !walk(i + side) || keep[i]) continue;
    const run = []; let j = i + step;
    while (run.length < 60 && !(home(j) && home(j + side))) { if (biome[j] === B.COAST && terrain[j] !== T.SHOAL) { run.length = 99; break; } run.push(j); j += step; }
    if (run.length < 60 && (!best || run.length < best.run.length)) best = { run, side, end: j, start: i };
  }
  const { run, side, end, start } = best;
  for (const j of run) for (const i of [j, j + side]) { terrain[i] = T.BRIDGE; prop[i] = 0; keep[i] = 1; }
  for (const j of run.slice(0, -1)) biome[j] = biome[j + side] = B.COAST; // from the gate on, the pier belongs to the coast
  for (const j of [end, end + side, start, start + side]) { prop[j] = 0; keep[j] = 1; }
  const gate = run[run.length - 2]; w.pierTiles = [gate, gate + side]; w.pier = { x: end % W, y: (end / W) | 0 };

  const settle = () => { for (const i of [...box, ...shallows]) solid[i] = terrainSolid(terrain[i]) ? 1 : 0; for (const j of run) solid[j] = solid[j + side] = 0; for (const q of w.decor.slice(before)) solid[idx(q.x, q.y)] = 1; return reachable(solid, w.spawn); };
  let open = settle();

  // 5. Fires and chests, on ground the hero can already reach.
  const far = (x, y, list, d) => list.every((o) => Math.hypot(o.x - x, o.y - y) >= d), entry = { x: start % W, y: (start / W) | 0 };
  const plain = (x, y) => { for (let b = -1; b <= 2; b++) for (let a = -1; a <= 1; a++) { const i = idx(x + a, y + b); if (!open[i] || keep[i] || biome[i] !== B.COAST || terrain[i] === T.SHOAL) return false; } return true; };
  const pick = (score) => { let top = -Infinity, at = null; for (const i of box) { const x = i % W, y = (i / W) | 0; if (!plain(x, y)) continue; const v = score(x, y) + rand2(x, y, seed + 706) * 0.5; if (v > top) { top = v; at = { x, y }; } } return at; };
  const clear = ({ x, y }, r) => { for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (Math.hypot(a, b) <= r + 0.3) keep[idx(x + a, y + b)] = 1; };
  const first = pick((x, y) => -Math.abs(Math.hypot(x - entry.x, y - entry.y) - 6)); clear(first, 3); solid[idx(first.x, first.y)] = 1;
  const second = pick((x, y) => -Math.abs(inCourt(x, y) - 17) * 3 + Math.min(24, Math.hypot(x - first.x, y - first.y))); clear(second, 3); solid[idx(second.x, second.y)] = 1;
  for (const [q, name] of [[first, 'Gull Landing'], [second, 'Tidegate']]) w.fires.push({ id: w.fires.length, ...q, name });
  const fires = [first, second], chests = [];
  for (let k = 0; k < 5; k++) { const q = pick((x, y) => Math.min(13, ...chests.map((c) => Math.hypot(c.x - x, c.y - y))) * 2 + Math.min(9, ...fires.map((f) => Math.hypot(f.x - x, f.y - y))) * 2); chests.push(q); keep[idx(q.x, q.y)] = keep[idx(q.x, q.y + 1)] = 1; solid[idx(q.x, q.y)] = 1; w.chests.push({ id: w.chests.length, ...q, rich: k === 0 }); }
  // Old Brine sits by the first fire, and his crew's three bottles lie near the water, far apart.
  const cook = pick((x, y) => -Math.abs(Math.hypot(x - first.x, y - first.y) - 5)); keep[idx(cook.x, cook.y)] = keep[idx(cook.x, cook.y + 1)] = 1; solid[idx(cook.x, cook.y)] = 1; w.npcs.push({ id: 'sailor', name: 'Old Brine', ...cook });
  open = reachable(solid, w.spawn); w.bottles = [];
  const wet = (q, r = 4) => { let c = 0; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (terrain[idx(q.x + a, q.y + b)] === T.SHOAL) c++; return c; };
  for (let k = 0; k < 3; k++) { const q = pick((x, y) => Math.min(22, ...[...w.bottles, cook].map((o) => Math.hypot(o.x - x, o.y - y))) * 2 + Math.min(6, wet({ x, y }, 2)) - (inCourt(x, y) < 14 ? 99 : 0)); w.bottles.push(q); keep[idx(q.x, q.y)] = 1; }

  // 6. Foes, in camps of one or two: octopuses by the shallows, shellbacks on drier ground.
  const camps = [];
  for (let k = 0; k < 9; k++) { const q = pick((x, y) => { const d = Math.min(...fires.map((f) => Math.hypot(f.x - x, f.y - y))); return d < 9 || inCourt(x, y) < 15 || !far(x, y, [entry], 9) || !far(x, y, camps, 6) ? -99 : Math.min(11, ...camps.map((c) => Math.hypot(c.x - x, c.y - y))); }); if (!q || Math.min(...fires.map((f) => Math.hypot(f.x - q.x, f.y - q.y))) < 9 || inCourt(q.x, q.y) < 15 || !far(q.x, q.y, camps, 6)) break; camps.push(q); }
  const order = camps.map((q, i) => [wet(q), i]).sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((q) => q[1]), by = new Set(order.slice(0, camps.length >> 1));
  camps.forEach((q, i) => w.camps.push({ id: w.camps.length, ...q, kind: by.has(i) ? 'octopus' : 'shellback', count: 1 + Math.floor(rand2(q.x, q.y, seed + 707) * 2) }));
  return open;
}
