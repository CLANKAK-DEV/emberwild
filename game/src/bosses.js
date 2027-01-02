// Guardians. Each fight is a script built from a few shared moves (chase, charge, leap, zones, bullet patterns), written
// as generators: every `yield` waits one frame and receives the elapsed time.
import { tr } from './lang.js';
import { bossStats, rematchStats } from './rules/state.js';
import { boxFree, moveBox } from './rules/motion.js';
import { makeWave, waveHits, WAVE } from './rules/waves.js';

const TAU = Math.PI * 2, ARENA = 150, WAKE = 122;
// Frame anchor: where the feet are inside each sprite (0..1), and the default loop.
const LOOK = {
  forest: { oy: 0.92, idle: ['idle', 6, 8], walk: ['walk', 12, 14], tell: ['charge', 3, 8], act: ['attack', 5, 14], hit: ['hit', 4], shadow: 34, fire: 0xfff0a0 },
  snow: { oy: 0.98, idle: ['idle', 5, 8], walk: ['idle', 5, 12], tell: ['hit', 3, 10], act: ['idle', 5, 16], hit: ['hit', 3], shadow: 28, fire: 0xffffff, float: 5 },
  desert: { oy: 0.92, idle: ['idle', 6, 8], walk: ['walk', 6, 10], tell: ['charge', 3, 7], act: ['attack', 4, 12], hit: ['hit', 4], shadow: 36, fire: 0xffc36b },
  swamp: { oy: 0.84, idle: ['idle', 5, 7], walk: ['idle', 5, 10], tell: ['charge', 7, 14], act: ['attack', 3, 10], hit: ['hit', 3], shadow: 28, fire: 0xffd0ff },
  ash: { oy: 0.72, idle: ['idle', 6, 9], walk: ['walk', 10, 14], tell: ['idle', 6, 18], act: ['attack', 15, 22], hit: ['hit', 8], shadow: 40, fire: 0xff7a4a },
  tide: { oy: 0.9, idle: ['idle', 4, 6], walk: ['walk', 4, 9], tell: ['shoot', 3, 8], act: ['shoot', 5, 10], spin: ['loop', 4, 14], hit: ['hit', 4], shadow: 44, fire: 0x8fe3ff },
};

export class Boss {
  /** level 0 is the first fight; 1 and up is a rematch. */
  constructor(G, id, level = 0) {
    const s = G.world.shrines.find((q) => q.id === id);
    Object.assign(this, { G, id, level, look: LOOK[id], cx: s.x * 16 + 8, cy: s.y * 16 + 8, hw: 8, hh: 6, awake: false, gone: false });
    this.spr = G.take(`boss/${id}/idle/0`); this.shadow = G.takeDisc(12, 'dark', false); this.ring = []; this.reset();
  }
  reset() {
    const s = this.G.state; this.def = this.level ? rematchStats(s, this.id, this.level) : bossStats(this.id, s.embers.length); this.time = 0;
    Object.assign(this, { x: this.cx, y: this.cy - 10, z: 0, hp: this.def.maxHp, maxHp: this.def.maxHp, shown: this.def.maxHp, r: this.def.radius, awake: false, danger: false, flash: 0, t: 0, anim: 'idle', at: 0, flip: false, dying: 0, script: null, phase: 1, kx: 0, ky: 0, side: 'L', hidden: false, reach: 0, dry: 1 });
    for (const q of this.ring) this.G.give(q); this.ring = []; this.calmSea();
  }
  calmSea() { for (const w of this.waves || []) for (const q of w.s) this.G.give(q); this.waves = []; }
  remove() { this.calmSea(); for (const q of this.ring) this.G.give(q); this.G.give(this.spr); this.G.give(this.shadow); this.gone = true; }
  get rage() { return this.phase > 1 ? 1.28 : 1; }

  wake() {
    const G = this.G; this.reset(); this.awake = this.clean = true; this.def = { ...this.def }; G.ui.title(tr(this.def.name), this.level ? tr`Rematch, strength ${this.level}` : tr(this.def.title)); G.sound.play('alert', { rate: 0.6 }); G.sound.play('slam'); G.shake(0.6);
    for (let i = 0; i < 44; i++) this.ring.push(G.take('p/fire/2').setOrigin(0.5, 0.9).setTint(this.look.fire));
    this.script = this.run(); this.script.next(0);
    G.save(); // so that leaving mid-fight never loses progress
  }
  /** The fire ring keeps the hero inside until one side falls. */
  /** Keeps a body that just moved from (px, py) inside the ring of fire, sliding along anything that stands on the rim. */
  hold(p, px, py, grid) {
    this.fence(p); if (boxFree(grid.solid, grid.w, grid.h, p.x, p.y, p.hw, p.hh)) return;
    const mx = p.x - px, my = p.y - py;
    for (const [dx, dy] of Math.abs(mx) > Math.abs(my) ? [[mx, 0], [0, my]] : [[0, my], [mx, 0]]) {
      p.x = px; p.y = py; moveBox(grid, p, dx, dy, 0.8);
      if (Math.hypot(p.x - px, p.y - py) > 0.01 && Math.hypot(p.x - this.cx, p.y - this.cy) <= ARENA - 6) return;
    }
    p.x = px; p.y = py;
  }
  fence(p) { const dx = p.x - this.cx, dy = p.y - this.cy, d = Math.hypot(dx, dy); if (d > ARENA - 6) { p.x = this.cx + (dx / d) * (ARENA - 6); p.y = this.cy + (dy / d) * (ARENA - 6); } }

  update(dt) {
    const G = this.G, P = G.player; this.t += dt; this.at += dt; this.flash = Math.max(0, this.flash - dt); this.shown += (Math.max(0, this.hp) - this.shown) * Math.min(1, dt * 3);
    if (!this.awake) { if (!P.dead && !G.ui.modal && Math.hypot(P.x - this.cx, P.y - this.cy) < WAKE) this.wake(); return; }
    if (this.dying) { this.fall(dt); return; }
    if (!P.dead) this.time += dt;
    const k = Math.exp(-dt * 7); this.kx *= k; this.ky *= k; this.x += this.kx * dt; this.y += this.ky * dt;
    if (!P.dead) this.script.next(dt * this.rage);
    this.keep(); this.sea(dt);
    if (this.phase === 1 && this.hp < this.maxHp * 0.5) { this.phase = 2; G.fx.play('ringo', this.x, this.y - 14, { fps: 10 }); G.sound.play('magic', { rate: 0.7 }); G.shake(0.5); G.fx.burst('px', this.x, this.y - 14, 18, { speed: 170, up: 110, tint: this.look.fire }); }
    const d = Math.hypot(P.x - this.x, P.y - this.y);
    if (!this.hidden && this.z < 10 && d < this.r + (this.danger ? 6 + this.reach : -1)) P.hurt(this.danger ? this.def.dmg : this.def.dmg - 1, this.x, this.y);
  }
  /** Waves roll on by themselves, whatever she does. */
  sea(dt) {
    const P = this.G.player;
    this.waves = this.waves.filter((w) => {
      if (w.wait > 0) { if ((w.wait -= dt) <= 0) this.G.sound.play('splash', { vol: 0.9, rate: 0.6 }); return true; }
      w.at += w.speed * dt; if (w.at > ARENA * WAVE.from) { for (const q of w.s) this.G.give(q); return false; }
      if (!P.dead && waveHits(w, P.x - this.cx, P.y - this.cy)) P.hurt(this.def.dmg, P.x - Math.cos(w.a) * 10, P.y - Math.sin(w.a) * 10);
      return true;
    });
  }
  wave(a, hard) {
    if (this.waves.length > 2) return; const P = this.G.player, w = makeWave(a, P.x - this.cx, P.y - this.cy, ARENA, Math.random()); w.down = Math.abs(Math.sin(a)) > 0.5; // a wave that runs up or down shows its crest side by side, the other kind one behind the other
    const step = w.down ? 15 : 9; w.v = []; for (const side of [-1, 1]) for (let v = w.gap + side * (WAVE.half + (w.down ? 8 : 6.5)); Math.abs(v) < ARENA; v += side * step) w.v.push(v); // laid out from the gap, so the water starts where it hurts
    w.s = w.v.map(() => this.G.take('coast/wave/0').setOrigin(0.5, 0.8).setVisible(false)); w.hard = hard; if (hard) w.speed = WAVE.fast; this.waves.push(w);
  }
  drawSea() {
    for (const w of this.waves) {
      const warn = w.wait > 0, half = Math.sqrt(ARENA * ARENA - w.at * w.at) - 4, c = Math.cos(w.a), n = Math.sin(w.a);
      w.s.forEach((q, i) => {
        const v = w.v[i], on = Math.abs(v) < half, x = this.cx + c * w.at - n * v, y = this.cy + n * w.at + c * v; q.setVisible(on); if (!on) return;
        this.G.frame(q, `coast/wave/${Math.floor(this.t * 9 + i * 0.7) % 3}`); q.setAlpha(warn ? 0.3 + 0.25 * (1 - w.wait / WAVE.warn) : 1); this.G.place(q, x, y + 4, warn ? -600 : y);
      });
    }
  }
  keep() { const dx = this.x - this.cx, dy = this.y - this.cy, d = Math.hypot(dx, dy), m = ARENA - this.r - 6; if (d > m) { this.x = this.cx + (dx / d) * m; this.y = this.cy + (dy / d) * m; return true; } return false; }
  hurt(n, a, push) {
    if (!this.awake || this.dying || this.hidden || this.z > 22 || this.G.player.dead) return false; this.hp -= n; this.flash = 0.08; this.kx = Math.cos(a) * push * 0.22; this.ky = Math.sin(a) * push * 0.22;
    if (this.hp <= 0) { this.dying = 0.001; this.G.player.inv = Math.max(this.G.player.inv, 3); this.danger = false; this.z = 0; this.calmSea(); const G = this.G; G.secure(this.id); G.fx.clearZones(); for (const q of G.shots) q.gone = true; for (const e of [...G.enemies]) if (e.minion && !e.gone) { e.die(); } G.freeze(0.25); G.shake(0.8); G.sound.music(null); }
    return true;
  }
  fall(dt) {
    const G = this.G, was = Math.floor(this.dying * 7); this.dying += dt; this.play('hit');
    if (Math.floor(this.dying * 7) !== was && this.dying < 2) { G.fx.play('boom', this.x + (Math.random() - 0.5) * 40, this.y - 14 + (Math.random() - 0.5) * 34, { fps: 18, depth: 4090 }); G.sound.play('boom', { vol: 0.5, vary: 0.25 }); G.shake(0.25); }
    if (this.dying > 2.3) { G.fx.play('smoke', this.x, this.y - 12, { fps: 9, depth: 4090 }); G.fx.burst('px', this.x, this.y - 12, 26, { speed: 200, up: 160, life: 1, tint: this.look.fire }); G.fx.drop('coin', this.x, this.y, 22, { paid: this.level > 0 }); // rematch coins were paid on the killing blow
      const id = this.id; this.remove(); G.bossDown(id, this); }
  }

  // --- moves ------------------------------------------------------------------------------------------------------
  play(anim) { if (this.anim !== anim) { this.anim = anim; this.at = 0; } }
  toP() { const P = this.G.player; return Math.atan2(P.y - this.y, P.x - this.x); }
  dist() { const P = this.G.player; return Math.hypot(P.x - this.x, P.y - this.y); }
  *wait(t, anim = 'idle') { this.play(anim); while (t > 0) t -= yield; }
  *tell(t) { this.play('tell'); this.telling = true; this.G.sound.play('voice', { vol: 0.5, rate: 0.45 }); while (t > 0) t -= yield; this.telling = false; }
  *chase(t, k = 1, stop = 26) { this.play('walk'); while (t > 0) { const dt = yield; t -= dt; if (this.dist() > stop) { const a = this.toP(); this.x += Math.cos(a) * this.def.speed * k * dt; this.y += Math.sin(a) * this.def.speed * k * dt; this.flip = Math.cos(a) < 0; } } }
  *charge(speed = 250, time = 0.55, tell = 0.5) {
    let a = this.toP(); this.flip = Math.cos(a) < 0; this.side = this.flip ? 'L' : 'R';
    const n = Math.floor((speed * time) / 18); for (let i = 1; i <= n; i++) this.G.fx.zone(this.x + Math.cos(a) * i * 18, this.y + Math.sin(a) * i * 18, 7, (tell + i * 0.018) / this.rage, () => {});
    yield* this.tell(tell); this.play('act'); this.danger = true; this.G.sound.play('roll', { rate: 0.6 }); let puff = 0;
    while (time > 0) { const dt = yield; time -= dt; this.x += Math.cos(a) * speed * dt; this.y += Math.sin(a) * speed * dt; if ((puff -= dt) < 0) { puff = 0.07; this.G.fx.play('dust', this.x, this.y + 2, { depth: this.y - 1 }); } if (this.keep()) { this.G.shake(0.35); this.G.sound.play('slam', { vol: 0.7 }); break; } }
    this.danger = false;
  }
  *leap(r = 34, shots = 0, kind = 'orb') {
    yield* this.tell(0.28); const G = this.G, P = G.player, sx = this.x, sy = this.y; let ex = P.x + P.vx * 0.2, ey = P.y + P.vy * 0.2; const m = Math.hypot(ex - this.cx, ey - this.cy), lim = ARENA - 30; if (m > lim) { ex = this.cx + ((ex - this.cx) / m) * lim; ey = this.cy + ((ey - this.cy) / m) * lim; }
    const T = 0.72; let t = 0; G.fx.zone(ex, ey, r, T / this.rage, () => {}); G.sound.play('hop', { rate: 0.6 }); this.play(this.id === 'swamp' ? 'jump' : 'act'); this.flip = ex < sx;
    while (t < T) { t += yield; const f = Math.min(1, t / T); this.x = sx + (ex - sx) * f; this.y = sy + (ey - sy) * f; this.z = Math.sin(f * Math.PI) * 62; }
    this.z = 0; this.boom(ex, ey, r); if (shots) this.radial(kind, shots, 92, Math.random());
  }
  boom(x, y, r, fx = 'ring') { const G = this.G; if (fx === 'ring') { G.fx.play('ring', x, y, { fps: 16, depth: y - 4 }); G.fx.play('dust', x - 12, y); G.fx.play('dust', x + 12, y); } else G.fx.play(fx, x, y + 6, { fps: 15, oy: 0.8 }); G.sound.play({ ring: 'slam', ice: 'magic', spout: 'splash' }[fx] || 'boom', { vol: 0.6 }); G.shake(0.3); if (Math.hypot(G.player.x - x, (G.player.y - y) * 1.1) < r + 3) G.player.hurt(this.def.dmg, x, y); }
  zones(n, r, delay, fx, gap = 24) { const P = this.G.player; for (let i = 0; i < n; i++) { const a = (i / Math.max(1, n - 1)) * TAU, q = i === 0 ? 0 : gap + r; const x = P.x + Math.cos(a) * q, y = P.y + Math.sin(a) * q; if (Math.hypot(x - this.cx, y - this.cy) < ARENA - 8) this.G.fx.zone(x, y, r, (delay + i * 0.05) / this.rage, () => this.boom(x, y, r, fx)); } }
  *trail(n, r, delay, fx, gap) { for (let i = 0; i < n; i++) { this.zones(1, r, delay, fx); yield* this.wait(gap, 'act'); } }
  shot(kind, a, speed) { this.G.shoot({ kind, x: this.x, y: this.y - 12, a, speed: speed * (this.phase > 1 ? 1.12 : 1), dmg: this.def.dmg - 1, life: 3.2, ring: true }); }
  radial(kind, n, speed, off = 0) { for (let i = 0; i < n; i++) this.shot(kind, off + (i / n) * TAU, speed); this.G.sound.play('fire', { vol: 0.7 }); }
  aimed(kind, n, spread, speed) { const a = this.toP(); for (let i = 0; i < n; i++) this.shot(kind, a + (i - (n - 1) / 2) * spread, speed); this.G.sound.play('shoot', { vol: 0.7 }); }
  *spiral(kind, time, gap, arms, speed, turn = 0.27) { this.play('act'); let a = this.toP() + 0.5, q = 0; while (time > 0) { const dt = yield; time -= dt; q -= dt; if (q <= 0) { q = gap; for (let i = 0; i < arms; i++) this.shot(kind, a + (i / arms) * TAU, speed); a += turn; this.G.sound.play('shoot', { vol: 0.3, gap: 0.09 }); } } }
  *blink(x, y) { const G = this.G; G.fx.play('smoke', this.x, this.y - 12, { tint: this.look.fire }); G.sound.play('magic', { vol: 0.5 }); this.hidden = true; let t = 0.4; while (t > 0) t -= yield; this.x = x; this.y = y; this.keep(); G.fx.play('smoke', this.x, this.y - 12, { tint: this.look.fire }); t = 0.16; while (t > 0) t -= yield; this.hidden = false; }
  *blinkNear(r = 78) { const P = this.G.player, a = Math.random() * TAU; yield* this.blink(P.x + Math.cos(a) * r, P.y + Math.sin(a) * r); }
  summon(kind, n) { const G = this.G, room = 3 - G.enemies.filter((e) => e.minion && !e.gone).length; for (let i = 0; i < Math.min(n, room); i++) { const a = Math.random() * TAU, e = G.spawn(kind, this.cx + Math.cos(a) * 90, this.cy + Math.sin(a) * 90); e.minion = true; e.mode = 'hunt'; e.cool = 1; G.fx.play('smoke', e.x, e.y - 6); } }

  *run() {
    yield* this.wait(1.15);
    const pick = (...m) => { let q; do q = Math.floor(Math.random() * m.length); while (m.length > 1 && q === this.lastMove); this.lastMove = q; return m[q](); };
    for (;;) {
      const hard = this.phase > 1;
      if (this.id === 'forest') {
        yield* this.chase(1);
        yield* pick(() => this.combo([() => this.charge(235, 0.6, 0.55)], hard ? 2 : 1), () => this.roots(hard), () => this.leap(36, hard ? 8 : 0, 'plant'));
        if (hard && Math.random() < 0.3) this.summon('mushling', 1);
        yield* this.wait(hard ? 0.55 : 0.85);
      } else if (this.id === 'snow') {
        yield* this.chase(0.7, 0.9, 60);
        yield* pick(() => this.combo([() => this.charge(270, 0.5, 0.42)], hard ? 3 : 2), () => this.trail(hard ? 6 : 4, 17, 0.75, 'ice', 0.34), () => this.howl(hard));
        yield* this.wait(hard ? 0.45 : 0.75);
      } else if (this.id === 'desert') {
        yield* this.chase(0.9, 1.15);
        yield* pick(() => this.combo([() => this.charge(300, 0.4, 0.42)], hard ? 4 : 3), () => this.fan(hard), () => this.leap(34, hard ? 12 : 8, 'energy'));
        yield* this.wait(hard ? 0.5 : 0.8);
      } else if (this.id === 'swamp') {
        yield* this.wait(0.4);
        yield* pick(() => this.combo([() => this.leap(38, hard ? 6 : 0, 'orb')], 3), () => this.spit(hard), () => this.spiral('orb', hard ? 2 : 1.4, 0.16, 2, 84));
        if (Math.random() < 0.3) this.summon('toxic', hard ? 2 : 1);
        yield* this.wait(hard ? 0.6 : 0.9);
      } else if (this.id === 'tide') {
        yield* this.chase(0.9, 1, 44);
        if (this.dry >= 2) this.lastMove = 3; // her waves are never more than two moves away
        if (this.dry >= 2) yield* this.tide(hard); else yield* pick(() => this.spouts(hard), () => this.lash(hard), () => this.ink(hard), () => this.tide(hard));
        this.dry++; if (hard && Math.random() < 0.22) this.summon('octopus', 1);
        yield* this.wait(hard ? 0.5 : 0.8);
      } else {
        yield* this.chase(0.7, 1.1);
        yield* pick(() => this.combo([() => this.charge(300, 0.45, 0.4)], hard ? 3 : 2), () => this.inferno(hard), () => this.crown(hard), () => this.leap(42, hard ? 14 : 9, 'fire'), () => this.combo([() => this.blinkNear(), () => this.volley(hard)], hard ? 3 : 2));
        if (hard && Math.random() < 0.25) this.summon('imp', 1);
        yield* this.wait(hard ? 0.4 : 0.7);
      }
    }
  }
  *combo(moves, n) { for (let i = 0; i < n; i++) for (const m of moves) { yield* m(); yield* this.wait(0.16); } }
  *roots(hard) { yield* this.tell(0.5); this.play('act'); this.zones(hard ? 8 : 6, 17, 0.7, 'spike'); yield* this.wait(0.5, 'act'); yield* this.trail(hard ? 4 : 2, 17, 0.7, 'spike', 0.36); }
  *howl(hard) { yield* this.blinkNear(92); yield* this.tell(0.42); this.aimed('ice', hard ? 7 : 5, 0.24, 128); yield* this.wait(0.42, 'act'); if (hard) this.aimed('ice', 6, 0.24, 128); yield* this.wait(0.3); }
  *fan(hard) { for (let i = 0; i < (hard ? 3 : 2); i++) { yield* this.tell(0.42); this.play('act'); this.aimed('energy', 5, 0.26, 138); yield* this.wait(0.24, 'act'); } }
  *spit(hard) { for (let i = 0; i < 3; i++) { yield* this.tell(0.34); this.play('act'); this.aimed('orb', hard ? 5 : 3, 0.36, 108); yield* this.wait(0.3, 'act'); } }
  *volley(hard) { yield* this.tell(0.34); this.play('act'); this.aimed('fire', hard ? 5 : 3, 0.24, 150); yield* this.wait(0.24, 'act'); }
  *inferno(hard) { yield* this.blink(this.cx, this.cy); yield* this.tell(0.55); yield* this.spiral('fire', hard ? 3 : 2.2, 0.15, hard ? 4 : 3, 92, 0.21); }
  *crown(hard) { yield* this.tell(0.45); this.zones(8, 17, 0.75, 'spike', 20); this.radial('fire', hard ? 16 : 12, 96, 0.2); yield* this.trail(hard ? 5 : 3, 18, 0.65, 'boom', 0.32); }
  *tide(hard) { this.dry = -1; yield* this.tell(0.55); const a = Math.floor(Math.random() * 4); for (let i = 0; i < (hard ? 3 : 2); i++) { this.wave(((a + (hard ? i % 2 : 0)) * Math.PI) / 2, hard); yield* this.wait(hard ? 1.5 : 1.25, 'act'); } yield* this.wait(0.8); }
  *spouts(hard) {
    yield* this.tell(0.45); this.play('act'); this.zones(hard ? 7 : 5, 17, 0.75, 'spout', 20); yield* this.wait(0.45, 'act'); yield* this.trail(hard ? 5 : 3, 17, 0.7, 'spout', 0.38);
    if (hard) { const G = this.G, { x, y } = G.player; G.fx.zone(x, y, 18, 0.8, () => G.fx.pool(x, y, 18, 2.2, this.def.dmg - 1)); }
  }
  *lash(hard) { // whirls after the hero with all her arms
    this.G.fx.zone(this.x, this.y, 32, 0.6 / this.rage, () => {}); yield* this.tell(0.6); this.play('spin'); this.danger = true; this.reach = 8; let t = hard ? 1.7 : 1.3, whoosh = 0;
    while (t > 0) { const dt = yield; t -= dt; const a = this.toP(); if (this.dist() > 6) { this.x += Math.cos(a) * 84 * dt; this.y += Math.sin(a) * 84 * dt; } if ((whoosh -= dt) < 0) { whoosh = 0.22; this.G.sound.play('slash3', { vol: 0.35, rate: 0.6 }); } }
    this.danger = false; this.reach = 0;
  }
  *ink(hard) { for (let i = 0; i < (hard ? 3 : 2); i++) { yield* this.tell(0.4); this.play('act'); this.aimed('orb', hard ? 7 : 5, 0.3, 112); yield* this.wait(0.3, 'act'); } if (hard) this.radial('orb', 12, 92, Math.random()); }

  draw() {
    const G = this.G, L = this.look, s = this.spr; let [name, n, fps] = L[this.anim] || (this.anim === 'jump' ? ['jump', 6, 8] : L.idle); fps ||= 10;
    const held = this.anim === 'act' || this.anim === 'hit' || this.anim === 'jump' || (this.anim === 'tell' && (this.id === 'desert' || this.id === 'tide')), i = held ? Math.min(n - 1, Math.floor(this.at * fps)) : Math.floor(this.at * fps) % n;
    if (this.id === 'desert' && (name === 'attack' || name === 'charge')) name += this.side;
    G.frame(s, `boss/${this.id}/${name}/${i}`);
    const tall = this.id === 'desert' && /attack|charge/.test(name), bob = L.float ? L.float + Math.sin(this.t * 3) * 2 : 0;
    s.setVisible(!this.hidden).setOrigin(0.5, tall ? 0.83 : L.oy).setFlipX(this.flip && this.id !== 'desert' && this.id !== 'swamp');
    G.tintFlash(s, this.flash > 0 && G.settings.flash, this.telling && Math.floor(this.t * 14) % 2 ? 0xff9a80 : this.awake ? 0xffffff : 0xb8b8c8);
    const sh = this.telling || this.dying ? Math.round(Math.sin(this.t * 55)) : 0;
    G.place(s, this.x + sh, this.y + 5 - this.z - bob, this.y); this.shadow.setVisible(!this.hidden).setAlpha(0.32); G.setDisc(this.shadow, Math.max(6, Math.round(L.shadow / 2 - this.z * 0.1)), 'dark', false); this.shadow.setScale(1, 0.5); G.place(this.shadow, this.x, this.y + 4, -699);
    this.drawSea();
    this.ring.forEach((q, k) => { const a = (k / this.ring.length) * TAU, y = this.cy + Math.sin(a) * ARENA; G.frame(q, `p/fire/${2 + (Math.floor(this.t * 10 + k * 1.7) % 6)}`); G.place(q, this.cx + Math.cos(a) * ARENA, y, y); });
  }
}
