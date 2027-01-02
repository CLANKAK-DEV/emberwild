// Small harmless animals around the camera. They only decorate: nothing fights them and nothing is saved.
import { B, T, idx, inside } from './rules/worldgen.js';

const MAX = 10, VILLAGE = 128 * 16;
const KINDS = { [B.MEADOW]: ['parrot', 'hamster', 'chickenb'], [B.FOREST]: ['racoon', 'parrot', 'hamster'], [B.SNOW]: ['snowmouse', 'snowmouse', 'chicken'], [B.DESERT]: ['hamster', 'crow'], [B.SWAMP]: ['frog', 'frog', 'crow'], [B.ASH]: ['crow'], [B.COAST]: ['crab', 'crab', 'parrot'] };
const FARM = ['chicken', 'chicken', 'chickenb', 'pig'];
const FLIES = new Set(['parrot', 'crow']), HOPS = new Set(['frog']);

export class Critters {
  constructor(G) { this.G = G; this.list = []; this.wait = 0; this.fresh = true; }

  clear() { for (const c of this.list) this.drop(c); this.list = []; this.wait = 0; this.fresh = true; }
  drop(c) { this.G.give(c.s); this.G.give(c.sh); }

  free(x, y, frog) {
    const tx = x >> 4, ty = y >> 4; if (!inside(tx, ty)) return false;
    const i = idx(tx, ty), t = this.G.world.terrain[i];
    return !this.G.world.solid[i] && t !== T.DEEP && t !== T.BRIDGE && (frog || (t !== T.MURK && t !== T.SHOAL));
  }

  /** New animals appear just off screen; right after arriving somewhere they may already be in view. */
  spawn() {
    const G = this.G, v = G.view, P = G.player;
    const x = v.x - 60 + Math.random() * (v.w + 120), y = v.y - 50 + Math.random() * (v.h + 100);
    const seen = x > v.x - 8 && x < v.x + v.w + 8 && y > v.y - 8 && y < v.y + v.h + 16;
    if (seen !== this.fresh || Math.hypot(x - P.x, y - P.y) < 90 || !inside(x >> 4, y >> 4)) return;
    const biome = G.world.biome[idx(x >> 4, y >> 4)], farm = Math.hypot(x - VILLAGE, y - VILLAGE) < 22 * 16, list = farm ? FARM : KINDS[biome];
    if (!list) return;
    const kind = list[Math.floor(Math.random() * list.length)];
    if (!this.free(x, y, kind === 'frog')) return;
    const s = G.take(`animal/${kind}/0`).setOrigin(0.5, 1), sh = G.take('shadow').setAlpha(0.3).setScale(0.7);
    this.list.push({ kind, s, sh, x, y, vx: 0, vy: 0, t: Math.random() * 2, z: 0, left: false, step: Math.random() * 9, fade: 1, gone: false });
  }

  update(dt) {
    const G = this.G, P = G.player, v = G.view;
    if ((this.wait -= dt) < 0) {
      this.wait = 0.6;
      if (!G.boss?.awake) for (let k = 0; k < (this.fresh ? 60 : 8) && this.list.length < (this.fresh ? 7 : MAX); k++) this.spawn();
      this.fresh = false;
    }
    this.list = this.list.filter((c) => {
      const dx = c.x - P.x, dy = c.y - P.y, d = Math.hypot(dx, dy) || 1, flies = FLIES.has(c.kind);
      if (d < 46 && !c.gone) { c.t = 0.6; c.vx = (dx / d) * (flies ? 85 : 62); c.vy = (dy / d) * (flies ? 55 : 62); if (flies) c.gone = true; }
      else if ((c.t -= dt) < 0 && !c.gone) {
        const rest = Math.random() < 0.6, a = Math.random() * 6.283, speed = HOPS.has(c.kind) ? 30 : 16;
        c.t = rest ? 0.8 + Math.random() * 2.2 : 0.4 + Math.random(); c.vx = rest ? 0 : Math.cos(a) * speed; c.vy = rest ? 0 : Math.sin(a) * speed * 0.7;
      }
      const moving = c.vx !== 0 || c.vy !== 0;
      if (c.vx !== 0) c.left = c.vx < 0; // a resting animal keeps facing the way it went
      if (moving) {
        c.step += dt * (flies && c.gone ? 12 : 7);
        const nx = c.x + c.vx * dt, ny = c.y + c.vy * dt;
        if (c.gone) { c.x = nx; c.y = ny; c.z += dt * 46; c.fade -= dt * 0.9; } // a startled bird takes off
        else { if (this.free(nx, c.y, c.kind === 'frog')) c.x = nx; else c.vx = -c.vx; if (this.free(c.x, ny, c.kind === 'frog')) c.y = ny; else c.vy = -c.vy; }
      }
      const far = c.x < v.x - 180 || c.x > v.x + v.w + 180 || c.y < v.y - 150 || c.y > v.y + v.h + 150;
      if (far || c.fade <= 0) { this.drop(c); return false; }
      return true;
    });
  }

  draw() {
    const G = this.G;
    for (const c of this.list) {
      const moving = c.vx !== 0 || c.vy !== 0, hop = HOPS.has(c.kind) && moving ? Math.abs(Math.sin(c.step * 2)) * 4 : 0;
      G.frame(c.s, `animal/${c.kind}/${moving ? Math.floor(c.step) % 2 : 0}`); c.s.setFlipX(c.left).setAlpha(Math.max(0, c.fade));
      G.place(c.s, c.x, c.y + 4 - c.z - hop, c.y); G.place(c.sh, c.x, c.y + 3, -700); c.sh.setVisible(!c.gone);
    }
  }
}
