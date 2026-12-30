import test from 'node:test';
import assert from 'node:assert/strict';
import { Boss } from '../game/src/bosses.js';
import { boxFree, moveBox } from '../game/src/rules/motion.js';
import { generate } from '../game/src/rules/worldgen.js';

const world = generate(), grid = { solid: world.solid, w: 256, h: 256 };

test('ring of fire: a body always stays inside, never enters a wall and is not pinned at the rim', () => {
  for (const q of world.shrines) {
    const ring = { cx: q.x * 16 + 8, cy: q.y * 16 + 8, fence: Boss.prototype.fence, hold: Boss.prototype.hold };
    let pinned = 0, runs = 0;
    for (let a = 0; a < 48; a++) for (let dir = 0; dir < 16; dir++) {
      const p = { x: ring.cx + Math.cos((a / 48) * Math.PI * 2) * 130, y: ring.cy + Math.sin((a / 48) * Math.PI * 2) * 130, hw: 5, hh: 4 };
      if (!boxFree(grid.solid, 256, 256, p.x, p.y, 5, 4)) continue;
      const vx = Math.cos((dir / 16) * Math.PI * 2) * 1.6, vy = Math.sin((dir / 16) * Math.PI * 2) * 1.6, x0 = p.x, y0 = p.y;
      for (let i = 0; i < 90; i++) {
        const px = p.x, py = p.y; moveBox(grid, p, vx, vy, 0.8); ring.hold(p, px, py, grid);
        assert.ok(Math.hypot(p.x - ring.cx, p.y - ring.cy) <= 144.01, `${q.id}: left the ring`);
        assert.ok(boxFree(grid.solid, 256, 256, p.x, p.y, 5, 4), `${q.id}: inside a wall`);
      }
      runs++; if (Math.hypot(p.x - x0, p.y - y0) < 2) pinned++;
    }
    assert.ok(pinned / runs < 0.05, `${q.id}: pinned in ${pinned} of ${runs} walks`);
  }
});
