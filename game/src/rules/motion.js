// Movement on the tile grid: axis-separated boxes, no tunnelling, and corner sliding so doorways never snag.
export const TILE = 16;

export function boxFree(solid, w, h, x, y, hw, hh) {
  const x0 = Math.floor((x - hw) / TILE), x1 = Math.floor((x + hw - 0.001) / TILE);
  const y0 = Math.floor((y - hh) / TILE), y1 = Math.floor((y + hh - 0.001) / TILE);
  if (x0 < 0 || y0 < 0 || x1 >= w || y1 >= h) return false;
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (solid[ty * w + tx]) return false;
  return true;
}

/** Moves body {x, y, hw, hh} by dx, dy. Returns {hitX, hitY}. slide > 0 nudges it around corners. */
export function moveBox(grid, body, dx, dy, slide = 0) {
  const { solid, w, h } = grid, out = { hitX: false, hitY: false };
  // Substeps of at most 6 px mean nothing can jump over a 16 px wall, whatever the frame time.
  const steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy)) / 6)), sx = dx / steps, sy = dy / steps;
  const free = (x, y) => boxFree(solid, w, h, x, y, body.hw, body.hh);
  // Looks up to 7 px sideways for an opening; returns the direction to slide in, or 0.
  const opening = (px, py, ox, oy) => {
    for (let d = 1; d <= 7; d++) for (const k of [1, -1]) if (free(px + ox * k * d, py + oy * k * d)) return k;
    return 0;
  };
  for (let s = 0; s < steps; s++) {
    if (sx && !out.hitX) {
      if (free(body.x + sx, body.y)) body.x += sx;
      else {
        const k = slide && Math.abs(sy) < 0.01 ? opening(body.x + sx, body.y, 0, 1) : 0, y = body.y + k * Math.min(1, Math.abs(sx) * slide);
        if (k && free(body.x, y)) body.y = y; else out.hitX = true;
      }
    }
    if (sy && !out.hitY) {
      if (free(body.x, body.y + sy)) body.y += sy;
      else {
        const k = slide && Math.abs(sx) < 0.01 ? opening(body.x, body.y + sy, 1, 0) : 0, x = body.x + k * Math.min(1, Math.abs(sy) * slide);
        if (k && free(x, body.y)) body.x = x; else out.hitY = true;
      }
    }
  }
  return out;
}

/** Straight line of sight over the grid, sampled every half tile. */
export function clearLine(grid, x0, y0, x1, y1) {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / 8);
  for (let i = 1; i < n; i++) {
    const tx = Math.floor((x0 + ((x1 - x0) * i) / n) / TILE), ty = Math.floor((y0 + ((y1 - y0) * i) / n) / TILE);
    if (grid.solid[ty * grid.w + tx]) return false;
  }
  return true;
}

/** True when a box of half size hw x hh can slide in a straight line from (x0, y0) to `short` px before (x1, y1). */
export function boxSweep(grid, x0, y0, x1, y1, hw, hh, short = 0) {
  const { solid, w, h } = grid, d = Math.hypot(x1 - x0, y1 - y0), len = d - short;
  if (len <= 0) return true;
  const n = Math.ceil(len / 4);
  for (let i = 1; i <= n; i++) { const t = (len * i) / n / d; if (!boxFree(solid, w, h, x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, hw, hh)) return false; }
  return true;
}
