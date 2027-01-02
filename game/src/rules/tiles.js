// The island's constants and the helpers both generator passes share.
export const W = 256, H = 256;

export const T = {
  DEEP: 0, WATER: 1, SAND: 2, GRASS: 3, FOREST: 4, DESERT: 5, SNOW: 6, SWAMP: 7,
  PATH: 8, CLIFF: 9, STONE: 10, BRIDGE: 11, ASH: 12, MURK: 13, ICE: 14, LAVA: 15, SHOAL: 16,
};
export const B = { SEA: 0, MEADOW: 1, FOREST: 2, SNOW: 3, DESERT: 4, SWAMP: 5, ASH: 6, COAST: 7 };

// Props occupy one tile. `solid` blocks walking, `cut` can be broken by the sword.
export const PROPS = [
  null,
  { id: 'tree', solid: true }, { id: 'pine', solid: true }, { id: 'snowpine', solid: true }, { id: 'palm', solid: true },
  { id: 'cactus', solid: true }, { id: 'deadtree', solid: true }, { id: 'rock', solid: true }, { id: 'bush', solid: true, cut: true },
  { id: 'flower' }, { id: 'reed' }, { id: 'stump', solid: true }, { id: 'grass', cut: true }, { id: 'ore', solid: true, cut: true },
  { id: 'glowcap', cut: true }, { id: 'pot', solid: true, cut: true }, { id: 'ruin', solid: true }, { id: 'fence', solid: true },
  { id: 'crystal', solid: true }, { id: 'bones' },
];
export const P = Object.fromEntries(PROPS.map((p, i) => [p ? p.id : 'none', i]));

const SOLID_T = new Set([T.DEEP, T.WATER, T.CLIFF, T.LAVA]);
export const terrainSolid = (t) => SOLID_T.has(t);
export const idx = (x, y) => y * W + x;
export const inside = (x, y) => x >= 0 && y >= 0 && x < W && y < H;

export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];

/** Flood fill over non-solid tiles. */
export function reachable(solid, from) {
  const seen = new Uint8Array(W * H), stack = [idx(from.x, from.y)];
  seen[stack[0]] = 1;
  while (stack.length) {
    const i = stack.pop(), x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, j = idx(nx, ny);
      if (inside(nx, ny) && !seen[j] && !solid[j]) { seen[j] = 1; stack.push(j); }
    }
  }
  return seen;
}
