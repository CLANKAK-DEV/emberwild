// One-shot animations, particles, pickups and floor warnings. Sprites are pooled to avoid garbage-collection hitches.
import { tr } from './lang.js';
import { heal, maxPotions } from './rules/state.js';

const LEN = { spin: 6, boom: 9, smoke: 6, dust: 8, spike: 10, plant: 8, ice: 10, ring: 4, ringo: 4, cut: 4, aura: 5, spark: 9, spout: 9 };
const BITS = { leaf: 6, pink: 6, snow: 7, stone: 5, wood: 6, vase: 6, grass: 6, spark: 7, fire: 12, splash: 3 };

export class Fx {
  constructor(G) { this.G = G; this.anims = []; this.bits = []; this.items = []; this.zones = []; this.pools = []; }

  play(name, x, y, { fps = 20, depth = y + 8, tint, rot = 0, flip = false, alpha = 1, oy = 0.5, follow = null } = {}) {
    const s = this.G.take(`fx/${name}/0`); s.setOrigin(0.5, oy).setRotation(rot).setFlipX(flip).setAlpha(alpha); if (tint !== undefined) s.setTint(tint);
    this.anims.push({ s, name, x, y, t: 0, fps, n: LEN[name], depth, follow });
  }
  burst(name, x, y, n, { speed = 60, up = 60, life = 0.6, tint, g = 220 } = {}) {
    for (let i = 0; i < n && this.bits.length < 160; i++) {
      const s = this.G.take(name === 'px' ? 'px' : `p/${name}/${Math.floor(Math.random() * BITS[name])}`), a = Math.random() * 6.283, v = speed * (0.35 + Math.random() * 0.65);
      s.setOrigin(0.5); if (tint !== undefined) s.setTint(tint);
      this.bits.push({ s, x, y, z: 4, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.6, vz: up * (0.5 + Math.random() * 0.7), g, t: 0, life: life * (0.7 + Math.random() * 0.6) });
    }
  }
  /** kind: coin | heart | ore | petal | potion | container */
  drop(kind, x, y, n = 1, { paid = false } = {}) {
    for (let i = 0; i < n; i++) {
      const s = this.G.take(kind === 'coin' ? 'item/coin/0' : `item/${kind}`), sh = this.G.take('shadow'), a = Math.random() * 6.283, v = 18 + Math.random() * 34;
      s.setOrigin(0.5, 1); sh.setOrigin(0.5).setAlpha(0.3);
      this.items.push({ s, sh, kind, paid, x, y, z: 6, vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7, vz: 95 + Math.random() * 45, t: Math.random() * 0.1, pull: false });
    }
  }
  /** Red floor warning. Fills up over `delay`, then calls hit(). */
  zone(x, y, r, delay, hit, { color = 'red' } = {}) {
    const a = this.G.takeDisc(r, color, true), b = this.G.takeDisc(2, color, false);
    this.zones.push({ a, b, x, y, r, t: 0, delay, hit, color });
  }
  /** Charged water: hurts a hero who stands in it until it dries. The oldest goes first when there are too many. */
  pool(x, y, r, life, dmg) {
    const s = this.G.takeDisc(r, 'charge', true); this.pools.push({ s, x, y, r, t: 0, life, dmg, next: 0 }); if (this.pools.length > 6) this.G.give(this.pools.shift().s);
    this.G.sound.play('splash', { vol: 0.5, rate: 0.8 });
  }
  clearZones() { for (const z of this.zones) { this.G.give(z.a); this.G.give(z.b); } this.zones = []; for (const q of this.pools) this.G.give(q.s); this.pools = []; }
  clear() { this.clearZones(); for (const l of [this.anims, this.bits, this.items]) { for (const q of l) { this.G.give(q.s); if (q.sh) this.G.give(q.sh); } l.length = 0; } }

  update(dt) {
    const G = this.G, P = G.player;
    this.anims = this.anims.filter((a) => {
      a.t += dt; const i = Math.floor(a.t * a.fps);
      if (i >= a.n) { G.give(a.s); return false; }
      G.frame(a.s, `fx/${a.name}/${i}`);
      const x = a.follow ? a.follow.x : a.x, y = a.follow ? a.follow.y + a.y : a.y;
      G.place(a.s, x, y, a.follow ? y + 12 : a.depth); return true;
    });
    this.bits = this.bits.filter((b) => {
      b.t += dt; if (b.t > b.life) { G.give(b.s); return false; }
      b.vz -= b.g * dt; b.z += b.vz * dt; if (b.z < 0) { b.z = 0; b.vz *= -0.3; b.vx *= 0.6; b.vy *= 0.6; }
      b.x += b.vx * dt; b.y += b.vy * dt;
      b.s.setAlpha(b.t > b.life * 0.7 ? 0.5 : 1); G.place(b.s, b.x, b.y - b.z, b.y); return true;
    });
    this.items = this.items.filter((q) => {
      q.t += dt; q.vz -= 380 * dt; q.z += q.vz * dt; if (q.z <= 0) { q.z = 0; q.vz = q.vz < -60 ? q.vz * -0.45 : 0; q.vx *= 0.5; q.vy *= 0.5; }
      const dx = P.x - q.x, dy = P.y - q.y, d = Math.hypot(dx, dy) || 1;
      if (q.t > 0.45 && !P.dead && (q.pull || d < 46) && (q.paid || this.wanted(q.kind))) { q.pull = true; const v = 90 + q.t * 130; q.vx = (dx / d) * v; q.vy = (dy / d) * v; }
      const nx = q.x + q.vx * dt, ny = q.y + q.vy * dt; if (q.pull || !G.solidAt(nx, ny)) { q.x = nx; q.y = ny; }
      if (q.pull && d < 9) { if (q.paid) this.G.sound.play(q.kind === 'coin' ? 'coin' : 'pickup', { vol: 0.5, vary: 0.1 }); else this.collect(q.kind); G.give(q.s); G.give(q.sh); return false; }
      if (q.t > 30) { G.give(q.s); G.give(q.sh); return false; }
      if (q.kind === 'coin') G.frame(q.s, `item/coin/${Math.floor(q.t * 9) % 4}`);
      q.s.setVisible(q.t < 25 || Math.floor(q.t * 8) % 2 === 0);
      G.place(q.s, q.x, q.y - q.z + 2, q.y); G.place(q.sh, q.x, q.y + 1, -700); return true;
    });
    this.pools = this.pools.filter((q) => {
      q.t += dt; if (q.t >= q.life) { G.give(q.s); return false; }
      const left = q.life - q.t; q.s.setAlpha(Math.min(1, left / 0.5)); G.place(q.s, q.x, q.y, -602); // harmless once it starts to fade
      if (left > 0.5 && Math.hypot(P.x - q.x, P.y - q.y) < q.r && !G.safeAt(P.x, P.y)) P.hurt(q.dmg, q.x, q.y);
      if (left > 0.5 && q.t >= q.next) { q.next = q.t + 0.16; const a = Math.random() * 6.283, d = Math.sqrt(Math.random()) * q.r * 0.8; this.play('spark', q.x + Math.cos(a) * d, q.y + Math.sin(a) * d, { fps: 22, tint: 0xfff2a0, depth: -599 }); }
      return true;
    });
    const due = [];
    this.zones = this.zones.filter((z) => {
      z.t += dt; const f = Math.min(1, z.t / z.delay);
      if (z.t >= z.delay) { G.give(z.a); G.give(z.b); due.push(z); return false; }
      G.setDisc(z.b, Math.max(2, Math.round(z.r * f)), z.color, false);
      G.place(z.a, z.x, z.y, -600); G.place(z.b, z.x, z.y, -601); return true;
    });
    for (const z of due) z.hit(z);
  }

  wanted(kind) { const s = this.G.state; return kind === 'potion' ? s.potions < maxPotions(s) : true; }
  collect(kind) {
    const G = this.G, s = G.state, P = G.player;
    if (kind === 'coin') { s.coins++; G.sound.play('coin', { vol: 0.5, vary: 0.1 }); }
    else if (kind === 'heart') { heal(s, 4); G.ui.float(P.x, P.y - 20, '+1', '#ff9b86'); G.sound.play('pickup', { vol: 0.7 }); }
    else if (kind === 'ore') { s.ore++; G.sound.play('pickup', { rate: 0.85 }); G.ui.toast(tr`Ore (${s.ore})`, 'item/ore'); }
    else if (kind === 'petal') { s.petals++; G.sound.play('pickup', { rate: 1.2 }); G.ui.toast(tr`Moonpetal (${s.petals})`, 'item/petal'); }
    else if (kind === 'potion') { s.potions++; G.sound.play('pickup'); G.ui.toast(tr('Red Tonic'), 'item/potion'); }
  }
}
