// The ember-bearer: movement, sword combo, roll, spin, bolt and tonics.
import { tr } from './lang.js';
import { mealPower } from './rules/meals.js';
import { moveBox } from './rules/motion.js';
import { T } from './rules/worldgen.js';
import { damage, drinkPotion, hasGift, heal, maxHp, power, SWORDS, wound } from './rules/state.js';

export const DIR = [[0, 1], [0, -1], [-1, 0], [1, 0]];
export const dirOf = (x, y, old = 0) => (Math.abs(x) < 0.01 && Math.abs(y) < 0.01 ? old : Math.abs(x) > Math.abs(y) * 1.05 ? (x < 0 ? 2 : 3) : y < 0 ? 1 : 0);
export const angDiff = (a, b) => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));

const SPEED = 94, ROLL_T = 0.32, ROLL_V = 232, ROLL_CD = 0.62;
const COMBO = [{ t: 0.27, mult: 1, push: 95, lunge: 70, snd: 'slash1' }, { t: 0.27, mult: 1, push: 95, lunge: 70, snd: 'slash2' }, { t: 0.36, mult: 1.7, push: 190, lunge: 125, snd: 'slash3' }];

export class Player {
  constructor(G) {
    this.G = G; this.hw = 5; this.hh = 4; this.x = 0; this.y = 0;
    this.shadow = G.take('shadow').setOrigin(0.5).setAlpha(0.35); this.blade = G.take('katana/0/0').setOrigin(0.5); this.spr = G.take('hero/idle/0/0');
    this.reset();
  }
  reset() {
    Object.assign(this, { vx: 0, vy: 0, kx: 0, ky: 0, dir: 0, mode: 'walk', t: 0, anim: 0, inv: 0, combo: 0, comboT: 0, aim: 1.57, hitSet: null, rolls: [0, 0], charge: 0, bolt: 0, calm: 9, regen: 0, warm: 0, flash: 0, step: 0, dead: false, spin: 0, slow: 1 });
  }
  teleport(x, y) { this.x = x; this.y = y; if (this.G.state) { this.G.state.x = x; this.G.state.y = y; } this.vx = this.vy = this.kx = this.ky = 0; this.mode = 'walk'; }
  get busy() { return this.mode === 'attack' || this.mode === 'spin'; }

  update(dt) {
    const G = this.G, inp = G.input, s = G.state, ax = this.frozen ? { x: 0, y: 0 } : inp.axis(), moving = Math.hypot(ax.x, ax.y) > 0.2;
    this.inv = Math.max(0, this.inv - dt); this.flash = Math.max(0, this.flash - dt); this.bolt = Math.max(0, this.bolt - dt); this.comboT = Math.max(0, this.comboT - dt); this.calm += dt; this.t += dt;
    this.rolls = this.rolls.map((r) => Math.max(0, r - dt));
    if (hasGift(s, 'swamp') && this.calm > 5 && s.hp < maxHp(s) && (this.regen += dt) > 2) { this.regen = 0; heal(s, 1); }
    const warm = mealPower(s, 'heal'); if (warm && !this.dead && s.hp < maxHp(s) && (this.warm += dt) > 60 / warm) { this.warm = 0; heal(s, 1); }
    let tx = 0, ty = 0, grip = 16;

    if (!this.dead && !this.frozen) {
      if (this.mode === 'walk' || (this.mode === 'attack' && this.t > COMBO[this.combo].t * 0.62)) {
        if (inp.take('attack')) this.attack(ax, moving);
        else if (this.mode === 'walk' && hasGift(s, 'desert') && !this.bolt && inp.take('bolt')) this.throwBolt(ax, moving);
      }
      if (this.mode !== 'roll' && this.mode !== 'hurt' && this.mode !== 'item') this.tryRoll(ax, moving);
      if (inp.take('potion')) {
        if (drinkPotion(s)) { G.sound.play('heal'); G.fx.play('aura', 0, -4, { follow: this, fps: 11 }); G.ui.float(this.x, this.y - 20, '+4', '#ff9b86'); }
        else { G.sound.play('cancel', { vol: 0.5 }); const why = s.potions ? tr('You are already at full health') : tr('No tonics left'); if (G.boss?.awake) G.ui.toast(why); else G.hintText(why); }
      }
    }

    const ground = G.terrainAt(this.x, this.y);
    this.slow = mealPower(s, 'roll') ? 1 : ground === T.MURK ? 0.66 : ground === T.SHOAL && !hasGift(s, 'tide') ? 0.84 : 1;
    if (this.mode === 'walk') {
      const v = SPEED * this.slow * (ground === T.PATH || ground === T.STONE || ground === T.BRIDGE ? 1.1 : 1) * (this.charge > 0.25 ? 0.6 : 1) * (1 + mealPower(s, 'quick') / 100);
      tx = ax.x * v; ty = ax.y * v; grip = ground === T.ICE && !mealPower(s, 'ward') ? 3.2 : 16;
      if (moving) { if (this.charge <= 0.25) this.dir = dirOf(ax.x, ax.y, this.dir); this.anim += dt * 9; this.footstep(dt, ground); } else this.anim += dt * 4;
      // Holding attack gathers a spin once the frost gift is won.
      if (hasGift(s, 'snow') && inp.isDown('attack') && !this.frozen && !this.dead) {
        const was = this.charge; this.charge += dt;
        if (was < 0.55 && this.charge >= 0.55) { G.sound.play('magic', { vol: 0.6, rate: 1.3 }); G.fx.play('ringo', 0, -8, { follow: this, fps: 16 }); }
      } else { if (this.charge >= 0.55 && !this.dead) this.whirl(); this.charge = 0; }
    } else if (this.mode === 'attack') {
      const c = COMBO[this.combo], f = this.t / c.t;
      if (f < 0.35) { tx = Math.cos(this.aim) * c.lunge; ty = Math.sin(this.aim) * c.lunge; grip = 30; } else grip = 14;
      if (f > 0.14 && f < 0.62) this.slash(30, 1.25, c.mult, c.push);
      if (f >= 1) { this.mode = 'walk'; this.comboT = 0.32; }
    } else if (this.mode === 'spin') {
      tx = ax.x * 60; ty = ax.y * 60;
      if (this.t < 0.34) this.slash(42, 4, 2.3, 210);
      if (this.t > 0.42) this.mode = 'walk';
    } else if (this.mode === 'roll') {
      const f = this.t / ROLL_T, v = ROLL_V * (hasGift(s, 'tide') ? 1.34 : 1) * (1 - f * 0.45) * this.slow; this.vx = this.rx * v; this.vy = this.ry * v; tx = this.vx; ty = this.vy;
      if (f >= 1) { this.mode = 'walk'; this.vx *= 0.5; this.vy *= 0.5; }
    } else if (this.mode === 'hurt') { if (this.t > 0.22) this.mode = 'walk'; }
    else if (this.mode === 'item') { if (this.t > this.itemT) this.mode = 'walk'; }

    const k = 1 - Math.exp(-dt * grip), kd = Math.exp(-dt * 9);
    this.vx += (tx - this.vx) * k; this.vy += (ty - this.vy) * k; this.kx *= kd; this.ky *= kd;
    const px = this.x, py = this.y;
    if (!this.dead) moveBox(G.grid, this, (this.vx + this.kx) * dt, (this.vy + this.ky) * dt, this.mode === 'walk' ? 0.8 : 0);
    if (G.boss?.awake) G.boss.hold(this, px, py, G.grid);
    s.x = this.x; s.y = this.y;
  }

  aimAt(ax, moving) {
    const G = this.G, m = G.input.mouse;
    if (G.input.take('click') || m.down) { const p = G.fromScreen(m.x, m.y); return Math.atan2(p.y - this.y + 6, p.x - this.x); }
    let a = moving ? Math.atan2(ax.y, ax.x) : Math.atan2(DIR[this.dir][1], DIR[this.dir][0]), best = 52;
    // Gentle aim help for keyboard and pad: turn toward a nearby foe that is roughly in front.
    const base = a; for (const e of G.targets()) { const d = Math.hypot(e.x - this.x, e.y - this.y) - e.r, q = Math.atan2(e.y - this.y, e.x - this.x); if (d < best && angDiff(q, base) < 1.1) { best = d; a = q; } }
    return a;
  }
  attack(ax, moving) {
    const G = this.G; this.combo = this.comboT > 0 || this.mode === 'attack' ? (this.combo + 1) % 3 : 0;
    this.aim = this.aimAt(ax, moving); this.dir = dirOf(Math.cos(this.aim), Math.sin(this.aim), this.dir); this.mode = 'attack'; this.t = 0; this.hitSet = new Set(); this.charge = 0;
    G.sound.play(COMBO[this.combo].snd, { vol: 0.6 });
  }
  whirl() { this.mode = 'spin'; this.t = 0; this.hitSet = new Set(); this.G.sound.play('slash3', { rate: 0.8 }); this.G.fx.play('spin', 0, -6, { follow: this, fps: 16 }); this.G.shake(0.2); }
  throwBolt(ax, moving) {
    const G = this.G, a = this.aimAt(ax, moving); this.bolt = 0.75; this.dir = dirOf(Math.cos(a), Math.sin(a), this.dir);
    G.shoot({ kind: 'fire', hero: true, x: this.x + Math.cos(a) * 10, y: this.y - 4 + Math.sin(a) * 8, a, speed: 235, dmg: 1.1, life: 1 }); G.sound.play('fire', { vol: 0.7 }); this.kx -= Math.cos(a) * 50; this.ky -= Math.sin(a) * 50;
  }
  tryRoll(ax, moving) {
    const G = this.G, slots = hasGift(G.state, 'forest') ? 2 : 1, free = this.rolls.slice(0, slots).findIndex((r) => r <= 0);
    if (free < 0 || !G.input.take('roll')) return;
    const [dx, dy] = moving ? [ax.x, ax.y] : DIR[this.dir], m = Math.hypot(dx, dy);
    this.rx = dx / m; this.ry = dy / m; this.dir = dirOf(dx, dy, this.dir); this.mode = 'roll'; this.t = 0; this.rolls[free] = ROLL_CD * (1 - mealPower(G.state, 'roll') / 100); this.inv = Math.max(this.inv, ROLL_T - 0.02); this.charge = 0;
    G.sound.play('roll', { vol: 0.6 }); G.fx.play('dust', this.x, this.y + 1, { depth: this.y - 1 });
  }
  /** Hits every target in the arc once per swing, cuts plants and breaks projectiles. */
  slash(reach, half, mult, push) {
    const G = this.G, ox = this.x, oy = this.y - 5, inArc = (x, y, r) => { const d = Math.hypot(x - ox, y - oy); return d < reach + r && (d < 10 + r || angDiff(Math.atan2(y - oy, x - ox), this.aim) < half); };
    for (const e of G.targets()) if (!this.hitSet.has(e) && inArc(e.x, e.y - 4 - (e.z || 0) * 0.5, e.r)) {
      this.hitSet.add(e); const a = Math.atan2(e.y - oy, e.x - ox); this.strike(e, mult, a, push, Math.atan2(e.y - this.y, e.x - this.x));
    }
    for (const q of G.shots) if (!q.hero && !q.gone && inArc(q.x, q.y, 6)) { q.gone = true; G.fx.play('cut', q.x, q.y, { fps: 24 }); G.sound.play('stone', { vol: 0.4, rate: 1.5 }); }
    G.cutArea(ox, oy, reach - 4, inArc, this.hitSet);
  }
  /** ground: where the blow comes from as seen on the ground, for foes that guard one side. */
  strike(e, mult, a, push, ground = a) {
    const G = this.G, s = G.state, d = damage(power(s) * (1 + mealPower(s, 'sword') / 100), mult, Math.random(), Math.random(), mealPower(s, 'luck') || 1);
    if (!e.hurt(d.amount, a, push, ground)) return;
    this.calm = 0; G.ui.float(e.x, e.y - 16 - (e.z || 0), d.amount, d.crit ? '#ffad5d' : '#ffffff');
    G.fx.play('cut', e.x, e.y - 6 - (e.z || 0), { fps: 26, rot: a }); G.fx.burst('px', e.x, e.y - 4, 4, { speed: 90, life: 0.3, tint: 0xfff0c0 });
    G.sound.play(Math.random() < 0.5 ? 'hit1' : 'hit2', { vol: d.crit ? 1 : 0.7 }); G.freeze(d.crit || mult > 1.5 ? 0.075 : 0.045); G.shake(mult > 1.5 ? 0.24 : 0.12);
  }
  hurt(dmg, x, y) {
    const G = this.G, s = G.state; if (this.inv > 0 || this.dead || this.mode === 'item' || G.calm) return false;
    if (G.boss?.awake) G.boss.clean = false;
    dmg = Math.max(1, wound(dmg, G.settings.easy) - mealPower(s, 'ward')); s.hp -= dmg; this.inv = 0.95; this.flash = 0.12; this.calm = 0; this.regen = 0; this.charge = 0;
    const a = Math.atan2(this.y - y, this.x - x); this.kx = Math.cos(a) * 190; this.ky = Math.sin(a) * 190; this.mode = 'hurt'; this.t = 0;
    G.sound.play('hurt'); G.freeze(0.09); G.shake(0.42); G.ui.hurt = 1; G.ui.float(this.x, this.y - 18, '-' + (dmg / 4).toString().replace(/^0/, ''), '#ff9b86');
    const up = s.hp <= 0 && mealPower(s, 'rise');
    if (up) { s.meal = null; s.hp = Math.min(maxHp(s), up * 4); this.inv = 2; G.sound.play('power'); G.fx.play('aura', 0, -4, { follow: this, fps: 11 }); G.ui.toast(tr('The warm meal gets you back on your feet'), 'p/fire/3'); }
    if (s.hp <= 0) { s.hp = 0; this.dead = true; this.mode = 'dead'; this.t = 0; G.playerDied(); }
    return true;
  }
  hold(frameIcon, time) { this.mode = 'item'; this.t = 0; this.itemT = time; this.dir = 0; this.vx = this.vy = 0; this.inv = Math.max(this.inv, time + 0.6); this.icon = frameIcon; }
  footstep(dt, ground) {
    if ((this.step += dt) < 0.27) return; this.step = 0; const G = this.G;
    if (ground === T.MURK || ground === T.SHOAL) { G.fx.burst('splash', this.x, this.y, 1, { speed: 10, up: 10, life: 0.3 }); G.sound.play('splash', { vol: 0.14 }); }
    else if (ground !== T.ICE) G.fx.burst('px', this.x, this.y + 2, 1, { speed: 14, up: 22, life: 0.3, tint: ground === T.SNOW ? 0xffffff : ground === T.DESERT || ground === T.SAND ? 0xef914f : 0x8d977f });
  }

  draw() {
    const G = this.G, d = this.dir, s = this.spr; let f, blade = null;
    if (this.mode === 'dead') f = `hero/dead/${this.t > 0.18 ? 1 : 0}`;
    else if (this.mode === 'item') f = `hero/item/${this.t > 0.12 ? 1 : 0}`;
    else if (this.mode === 'hurt') f = `hero/hit/${d}/${Math.min(1, Math.floor(this.t * 9))}`;
    else if (this.mode === 'roll') f = `hero/roll/${d}/${Math.floor(this.t * 16) % 3}`;
    else if (this.mode === 'attack') { const i = Math.min(3, Math.floor(((this.t / COMBO[this.combo].t) * 4.4))); f = `hero/attack/${d}/${i}`; blade = `katana/${d}/${i}`; }
    else if (this.mode === 'spin') f = `hero/attack/${[0, 2, 1, 3][Math.floor(this.t * 16) % 4]}/1`;
    else f = Math.hypot(this.vx, this.vy) > 14 ? `hero/walk/${d}/${Math.floor(this.anim) % 4}` : `hero/idle/${d}/${Math.floor(this.anim) % 4}`;
    G.frame(s, f); s.setOrigin(0.5, 0.75).setAlpha(this.inv > 0 && this.mode !== 'roll' && this.mode !== 'item' && !this.dead && Math.floor(this.inv * 14) % 2 ? 0.45 : 1);
    G.tintFlash(s, this.flash > 0 && G.settings.flash, this.charge >= 0.55 && Math.floor(this.charge * 12) % 2 ? 0xffe08a : 0xffffff);
    G.place(s, this.x, this.y + 3, this.y); G.place(this.shadow, this.x, this.y + 2, -700);
    if (blade) { G.frame(this.blade, blade); this.blade.setVisible(true).setTint(SWORDS[G.state.sword].tint).setFlipX(false); G.place(this.blade, this.x, this.y - 5, d === 1 ? this.y - 1 : this.y + 1); } else this.blade.setVisible(false);
    if (this.mode === 'item' && this.icon) { this.iconSpr ??= G.take(this.icon); G.frame(this.iconSpr, this.icon); this.iconSpr.setOrigin(0.5, 1).setVisible(true); G.place(this.iconSpr, this.x, this.y - 15, this.y + 2); } else this.iconSpr?.setVisible(false);
  }
}
