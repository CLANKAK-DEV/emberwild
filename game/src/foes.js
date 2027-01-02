// Common enemies. Every attack is announced first: the foe stops, shakes and glows, then commits.
import { tr } from './lang.js';
import { moveBox, clearLine, boxSweep, TILE } from './rules/motion.js';
import { FieldCache } from './rules/flow.js';
import { Buckets, mayAttack, spreadPush } from './rules/pack.js';
import { ENEMIES, gainXp, questEvent, QUESTS } from './rules/state.js';
import { T } from './rules/tiles.js';
import { angDiff, DIR, dirOf } from './player.js';

const TAU = Math.PI * 2, TELL = { hop: 0.28, lunge: 0.44, charge: 0.62, spore: 0.5, shoot: 0.46, swoop: 0.36, surge: 0.5 };
const HEAVY = new Set(['stomper', 'skull', 'shellback']);
const GUARD = 1.2, TURN = 0.4, TIP = 200; // a shell: half the angle it covers, seconds before it turns, and the push that tips it over
const NEAR = { hop: 62, lunge: 50, charge: 104, spore: 96, shoot: 128, swoop: 74, surge: 124 }; // how close each style starts an attack
const RING = { hop: 42, lunge: 36, charge: 72, swoop: 58 }; // where it waits for its turn
const RANGED = new Set(['spore', 'shoot', 'surge']), MEMORY = 6, LOOK = 2.2; // seconds: shortest search for a lost hero, then looking about

// Shared by every foe of one world: path maps and the buckets that keep them apart, refreshed once a frame.
const packs = new WeakMap();
function packOf(G) {
  let k = packs.get(G);
  if (!k) packs.set(G, (k = { time: NaN, frame: 0, fields: new FieldCache(), buckets: new Buckets() }));
  if (k.time !== G.time0) { k.time = G.time0; k.frame++; k.fields.tick(G.time0); k.buckets.fill(G.enemies); }
  return k;
}

export class Foe {
  constructor(G, kind, x, y, camp) {
    this.G = G; this.kind = kind; this.def = ENEMIES[kind]; this.camp = camp; this.x = this.hx = x; this.y = this.hy = y; this.hw = 5; this.hh = 4; this.r = 7; this.z = 0;
    this.hp = this.maxHp = this.def.hp; this.dir = 0; this.mode = 'idle'; this.t = Math.random(); this.wait = 0.5 + Math.random(); this.vx = this.vy = this.kx = this.ky = 0; this.flash = 0; this.anim = Math.random() * 4; this.side = Math.random() < 0.5 ? 1 : -1; this.fade = 0; this.cool = 0.3 + Math.random() * 0.6;
    this.seen = false; this.sx = this.sy = 0; this.lost = 0; this.deaf = 0; // memory of the hero
    this.wp = { x: 0, y: 0 }; this.hasWp = false; this.navT = 0; this.gx = this.gy = 0; this.detour = 0; this.stuck = 0; // path following
    this.waitSince = null; this.askFrame = 0; this.turnT = 0; this.faceT = 0; this.want = -1; this.wantT = 0; this.round = 0; this.patience = MEMORY; // group turns and smoothing
    this.shadow = G.take('shadow').setOrigin(0.5); this.spr = G.take(`mon/${kind}/0/0`).setOrigin(0.5, 1);
  }
  get grid() { return this.def.fly ? this.G.flyGrid : this.G.grid; }
  set(mode, wait = 0) {
    if (mode !== 'tell' && mode !== 'act') this.release(); // only an announced or running attack holds a token
    if (mode === 'idle' || mode === 'home') { this.seen = false; this.waitSince = null; }
    this.want = -1; this.mode = mode; this.t = 0; this.wait = wait; this.navT = 0; this.hasWp = false;
  }
  release() { if (this.token) { this.token = false; this.G.tokens--; } }

  /** The hero is here: remember it. */
  notice(P) { this.seen = true; this.sx = P.x; this.sy = P.y; this.lost = 0; }
  /** Close enough to the last seen place to start looking: nearer is pointless when a friend already stands there. */
  arrived() {
    const d = Math.hypot(this.sx - this.x, this.sy - this.y);
    return d < 10 || (d < 30 && this.G.enemies.some((o) => o !== this && o.mode === 'look' && Math.hypot(o.x - this.sx, o.y - this.sy) < 14));
  }
  giveUp() { this.deaf = 1.5; this.set(this.def.night ? 'idle' : 'home'); }

  /** The heading that leads to (gx, gy): straight when a body can go straight, else along the path map. */
  path(gx, gy, dt, short = 0) {
    this.navT -= dt;
    if (this.navT <= 0 || Math.abs(gx - this.gx) + Math.abs(gy - this.gy) > 24 || (this.hasWp && Math.hypot(this.wp.x - this.x, this.wp.y - this.y) < 3)) {
      this.gx = gx; this.gy = gy; this.navT = 0.1 + Math.random() * 0.05;
      if (this.detour <= 0 && boxSweep(this.grid, this.x, this.y, gx, gy, this.hw, this.hh, short)) this.hasWp = false;
      else {
        const G = this.G, field = packOf(G).fields.get(this.grid, Math.floor(gx / TILE), Math.floor(gy / TILE), gx === this.hx && gy === this.hy ? 2 : 0.3);
        if (field) this.hasWp = field.waypoint(this.x, this.y, this.hw, this.hh, this.wp); else this.navT = 0; // no map yet: ask again next frame
      }
    }
    return this.hasWp ? Math.atan2(this.wp.y - this.y, this.wp.x - this.x) : Math.atan2(gy - this.y, gx - this.x);
  }
  /** True when the body has room to move a short way in direction a. */
  open(a) { return boxSweep(this.grid, this.x, this.y, this.x + Math.cos(a) * 10, this.y + Math.sin(a) * 10, this.hw, this.hh); }
  /** The heading nearest to a that is not blocked (own side tried first), or null when cornered. */
  freeDir(a) {
    for (const o of [0, 0.8, -0.8, 1.6, -1.6]) if (this.open(a + o * this.side)) return a + o * this.side;
    return null;
  }
  /** Would an attack started now get through, or hit a wall at once? */
  lineOfAttack(P, d) {
    const G = this.G, D = this.def;
    if (!D.fly && !clearLine(G.grid, this.x, this.y, P.x, P.y)) return false;
    if (RANGED.has(D.ai)) return !G.shotWall || boxSweep(G.shotWall, this.x, this.y - 2, P.x, P.y - 2, 1, 1); // shots fly 2 px above the ground line
    return boxSweep(this.grid, this.x, this.y, P.x, P.y, this.hw, this.hh, Math.min(10, d));
  }
  /** On its back after a charge, with nothing to hide behind. */
  get tipped() { return !!this.def.guard && this.mode === 'rest'; }
  /** Does the shell stop a blow that travels in direction a? */
  guards(a) { return !!this.def.guard && !this.tipped && angDiff(a + Math.PI, Math.atan2(DIR[this.dir][1], DIR[this.dir][0])) < GUARD; }
  /** Turns the sprite, without flickering when the heading sits near a diagonal or changes for a moment. */
  face(x, y) {
    if (this.faceT > 0 || Math.hypot(x, y) < 8) return;
    const d = dirOf(x, y, this.dir); if (d === this.dir) { this.want = -1; return; }
    const wasSide = this.dir >= 2;
    if (d >= 2 !== wasSide && (wasSide ? Math.abs(y) < Math.abs(x) * 1.35 : Math.abs(x) < Math.abs(y) * 1.35)) return;
    if (this.def.guard) { // a heavy shell turns late, so a quick hero gets round it
      if (this.want !== d) { this.want = d; this.wantT = 0; }
      if (this.wantT < TURN) return; this.want = -1;
    }
    this.dir = d; this.faceT = 0.18;
  }

  update(dt) {
    const G = this.G, P = G.player, D = this.def, dx = P.x - this.x, dy = P.y - this.y, d = Math.hypot(dx, dy) || 1, a = Math.atan2(dy, dx);
    this.t += dt; this.anim += dt * 6; this.flash = Math.max(0, this.flash - dt); this.fade = Math.min(1, this.fade + dt * 3); this.cool = Math.max(0, this.cool - dt);
    this.deaf = Math.max(0, this.deaf - dt); this.detour = Math.max(0, this.detour - dt); this.turnT = Math.max(0, this.turnT - dt); this.round = Math.max(0, this.round - dt); this.faceT = Math.max(0, this.faceT - dt); this.wantT += dt;
    const pack = packOf(G);
    const kd = Math.exp(-dt * 8); this.kx *= kd; this.ky *= kd;
    let tx = 0, ty = 0, grip = 9; const go = (ang, v) => { tx = Math.cos(ang) * v; ty = Math.sin(ang) * v; };
    const home = Math.hypot(this.hx - this.x, this.hy - this.y), hunted = !P.dead && !G.calm && !G.safeAt(P.x, P.y);

    let look = false; // true: keep facing the hero while moving

    switch (this.mode) {
      case 'idle':
        if (hunted && this.deaf <= 0 && d < D.sight && clearLine(this.grid, this.x, this.y, P.x, P.y)) { this.set('hunt'); this.notice(P); G.ui.float(this.x, this.y - 20, '!', '#ffe08a'); G.sound.play('alert', { vol: 0.35, gap: 0.4 }); break; }
        if (this.t > this.wait) { this.t = 0; this.wait = 0.8 + Math.random() * 1.8; this.wander = Math.random() < 0.45 ? null : home > 40 ? 'home' : Math.random() * TAU; }
        if (this.wander != null) go(this.wander === 'home' ? this.path(this.hx, this.hy, dt) : this.wander, D.speed * 0.35);
        break;
      case 'home': this.sore = Math.max(0, (this.sore || 0) - dt); if (!this.sore) this.hp = Math.min(this.maxHp, this.hp + dt * this.maxHp * 0.3); if (home < 14 || this.t > 6) this.set('idle', 1); else go(this.path(this.hx, this.hy, dt), D.speed * 1.3); break;
      case 'look': // at the last place the hero was seen
        if (!hunted) this.giveUp();
        else if (d < D.sight * 1.2 && clearLine(this.grid, this.x, this.y, P.x, P.y)) { this.set('hunt'); this.notice(P); }
        else if (this.t > this.wait) this.giveUp();
        else if (Math.floor(this.t / 0.55) !== Math.floor((this.t - dt) / 0.55)) this.dir = [2, 3, 1, 0][this.dir]; // down, left, up, right
        break;
      case 'hunt': {
        if (!hunted || (!this.minion && (d > D.sight * 2.1 || home > (D.night ? 1e9 : 250)))) { this.giveUp(); break; } // a boss's helper never leaves the fight
        if (!this.seen) this.notice(P); // woken by a friend or summoned
        const pace = D.ai === 'hop' ? 0.45 : RANGED.has(D.ai) ? 0.8 : 1; // how fast this style closes in
        if (this.minion || clearLine(this.grid, this.x, this.y, P.x, P.y)) this.notice(P);
        else { // out of sight: go where the hero was last seen, then look around
          // Slow foes get longer to walk there, so that a tree does not end the hunt.
          if (!this.lost) this.patience = Math.min(12, Math.max(MEMORY, 2 + (2 * Math.hypot(this.sx - this.x, this.sy - this.y)) / (D.speed * pace)));
          this.lost += dt;
          if (this.lost > this.patience || this.arrived()) this.set('look', LOOK);
          else go(this.path(this.sx, this.sy, dt), D.speed * pace);
          break;
        }
        const ready = this.cool <= 0 && d < NEAR[D.ai] && (!D.guard || dirOf(dx, dy, this.dir) === this.dir) && this.lineOfAttack(P, d);
        if (ready) {
          let turn = D.ai === 'hop';
          if (!turn) { this.waitSince ??= G.time0; this.askFrame = pack.frame; turn = mayAttack(this, G.enemies, pack.frame, 2 - G.tokens); if (turn) { this.token = true; G.tokens++; this.waitSince = null; } }
          if (turn) { this.set('tell'); this.aim = a; if (D.ai !== 'hop') G.sound.play('voice', { vol: 0.25, rate: 0.6, gap: 0.15 }); break; }
        }
        // Something between the two bodies, or a ranged foe with no shot: take the way round.
        if (!boxSweep(this.grid, this.x, this.y, P.x, P.y, this.hw, this.hh, 10) || (RANGED.has(D.ai) && d < NEAR[D.ai] && !this.lineOfAttack(P, d))) this.round = 0.15; // held briefly, so the two ways of steering do not alternate
        if (this.round > 0) { go(this.path(P.x, P.y, dt), D.speed * pace); break; }
        this.hasWp = false; this.navT = 0; // the way is clear: drop the old path
        look = d < 120;
        const push = spreadPush(this, G.enemies, P.x, P.y);
        // Circle towards the emptier side (heading a + side * 90 deg turns the foe against the angle); hold it a while so it never trembles.
        if (Math.abs(push) > 0.25 && this.turnT <= 0 && Math.sign(push) === this.side) { this.side = -Math.sign(push); this.turnT = 0.8; }
        if (RANGED.has(D.ai)) {
          const want = D.ai === 'spore' ? 72 : 88, back = d < want - 14, strafe = !back && d <= want + 16;
          let h = back ? a + Math.PI : strafe ? a + this.side * 1.57 : a;
          if (strafe && !this.open(h) && this.turnT <= 0) { this.side *= -1; this.turnT = 0.8; h = a + this.side * 1.57; }
          h = back ? this.freeDir(h) : this.open(h) ? h : null;
          if (h != null) go(h, D.speed * (back ? 1.15 : 0.8));
        } else if (D.ai === 'swoop') {
          let h = d > 74 ? a : a + this.side * (1.35 + Math.sin(this.anim) * 0.3);
          if (!this.open(h) && this.turnT <= 0) { this.side *= -1; this.turnT = 0.8; }
          h = this.freeDir(h); if (h != null) go(h, D.speed);
        } else if ((this.cool > 0 || (D.ai !== 'hop' && G.tokens >= 2)) && d < RING[D.ai] + 28) {
          // Waiting: hold the ring and drift away from the others round the hero.
          let t = Math.abs(push) < 0.2 ? 0 : Math.max(-1, Math.min(1, push)); const r = Math.abs(d - RING[D.ai]) < 5 ? 0 : Math.max(-1, Math.min(1, (d - RING[D.ai]) / 14));
          if (t && !this.open(a - Math.sign(t) * 1.57)) t = 0;
          const x = Math.cos(a) * r + Math.cos(a - 1.5708) * t, y = Math.sin(a) * r + Math.sin(a - 1.5708) * t, m = Math.min(1, Math.hypot(x, y));
          if (m > 0.1) { const h = this.freeDir(Math.atan2(y, x)); if (h != null) go(h, D.speed * 0.8 * pace * m); }
        } else go(a + Math.sin(this.anim * 0.4 + this.side) * 0.35, D.speed * pace);
        break;
      }
      case 'tell': grip = 14; if (this.t < TELL[D.ai] * 0.6 && (!D.guard || dirOf(dx, dy, this.dir) === this.dir)) this.aim = a; if (this.t > TELL[D.ai]) { this.mode = 'act'; this.t = 0; this.begin(d); } break;
      case 'act': {
        const len = { hop: 0.42, lunge: 0.32, charge: 0.85, spore: 0.2, shoot: 0.2, swoop: 0.62, surge: 0.2 }[D.ai]; grip = 40;
        if (D.ai === 'hop') { go(this.aim, D.speed * 1.5); this.z = Math.sin(Math.min(1, this.t / len) * Math.PI) * 13; } else if (D.burst) go(this.aim, D.burst * (D.ai === 'swoop' ? 1 : 1 - (this.t / len) * 0.3));
        if (D.burst || D.ai === 'hop') if (d < 14 && this.z < 12 && !this.touched && P.hurt(D.dmg, this.x, this.y)) this.touched = true;
        if (this.t > len) { this.z = 0; this.rest(D.guard ? 1.5 : D.ai === 'surge' ? 1.1 : D.ai === 'charge' ? 0.9 : 0.5); }
        break;
      }
      case 'rest': if (this.t > this.wait) this.set('hunt'); break;
      case 'hit': if (this.t > this.wait) this.set('hunt'); break;
    }
    const k = 1 - Math.exp(-dt * grip); this.vx += (tx - this.vx) * k; this.vy += (ty - this.vy) * k;
    // Keep foes from standing inside each other.
    for (const o of pack.buckets.near(this.x, this.y)) if (o !== this && !o.gone) {
      let ex = this.x - o.x, ey = this.y - o.y; const q = ex * ex + ey * ey;
      if (q >= 169) continue;
      if (q <= 0.01) { ex = this.side; ey = 0.5; } // exactly on top of each other
      // Threading a gap, they give way more, or two of them would wedge each other in a one-tile opening.
      const m = Math.hypot(ex, ey), f = (13 - Math.min(13, Math.sqrt(q))) * (this.hasWp ? 1.2 : 5); this.kx += (ex / m) * f * dt * 14; this.ky += (ey / m) * f * dt * 14;
    }
    const ox = this.x, oy = this.y;
    const m = moveBox(this.grid, this, (this.vx + this.kx) * dt, (this.vy + this.ky) * dt, 0.7);
    if (this.minion && G.boss?.awake) G.boss.hold(this, ox, oy, this.grid);
    if (m.hitX || m.hitY) {
      if (this.mode === 'idle') this.wander = null;
      if (this.mode === 'act' && D.ai === 'charge' && !D.fly) { G.sound.play('slam', { vol: 0.6 }); G.shake(0.2); G.fx.play('dust', this.x, this.y); this.rest(1.4); this.stun = true; }
    }
    // Wanting to move and not getting anywhere: stop trusting the straight line for a moment.
    this.stuck = Math.hypot(tx, ty) > 12 && Math.hypot(this.x - ox, this.y - oy) < Math.hypot(tx, ty) * dt * 0.25 ? this.stuck + dt : 0;
    if (this.stuck > 0.3) { this.stuck = 0; this.detour = 0.7; this.navT = 0; if (this.turnT <= 0) { this.side *= -1; this.turnT = 0.8; } }
    if (this.mode === 'tell') this.dir = dirOf(Math.cos(this.aim), Math.sin(this.aim), this.dir);
    else if (look && this.mode === 'hunt') this.face(dx, dy);
    else if (this.mode !== 'hit' && this.mode !== 'rest' && this.mode !== 'look' && (tx || ty)) this.face(this.vx, this.vy);
  }
  rest(t) { this.release(); this.set('rest', t); this.cool = (this.def.ai === 'surge' ? 2.1 : 0.7) + Math.random() * 0.9; this.stun = false; }
  begin() {
    const G = this.G, D = this.def, x = this.x, y = this.y - 6; this.touched = false;
    if (D.ai === 'hop') G.sound.play('hop', { vol: 0.4 });
    else if (D.ai === 'spore') { for (const o of [-0.4, 0, 0.4]) G.shoot({ kind: D.shot, x, y, a: this.aim + o, speed: 82, dmg: D.dmg, life: 1.9 }); G.sound.play('shoot', { vol: 0.5 }); }
    else if (D.ai === 'shoot') { const n = D.shots; for (let i = 0; i < n; i++) G.shoot({ kind: D.shot, x, y, a: this.aim + (i - (n - 1) / 2) * 0.3, speed: 118, dmg: D.dmg, life: 1.9 }); G.sound.play('shoot', { vol: 0.5, rate: 1.1 }); }
    else if (D.ai === 'surge') { // the ground under the hero is marked, then stays charged for a while
      const P = G.player, px = P.x, py = P.y, r = G.world?.terrain[(py >> 4) * 256 + (px >> 4)] === T.SHOAL ? 30 : 20;
      G.fx.play('spark', x, y - 8, { fps: 16 }); G.sound.play('magic', { vol: 0.45, rate: 1.5 });
      G.fx.zone(px, py, r, 0.75, () => { G.fx.pool(px, py, r, 3, D.dmg); G.teach?.('surge'); });
    } else G.sound.play('roll', { vol: 0.5, rate: 0.75 });
  }
  hurt(n, a, push, ground = a) {
    if (this.gone) return false; const G = this.G;
    if (push < TIP && this.guards(ground)) { // the blow slides off, but it is noticed
      G.sound.play('stone', { vol: 0.5, rate: 1.7, gap: 0.05 }); G.fx.play('cut', this.x - Math.cos(a) * 7, this.y - 6 - Math.sin(a) * 5, { fps: 24 }); G.fx.burst('px', this.x - Math.cos(a) * 7, this.y - 4, 3, { speed: 70, life: 0.25, tint: 0xffe08a }); G.teach?.('shell');
      this.alarm(); if (this.mode === 'idle' || this.mode === 'home' || this.mode === 'look') this.set('hunt'); return false;
    }
    this.hp -= n; this.flash = 0.09; const w = HEAVY.has(this.kind) ? 0.45 : 1; this.kx = Math.cos(a) * push * w * 1.35; this.ky = Math.sin(a) * push * w * 1.35;
    if (this.hp <= 0) { this.die(a); return true; }
    this.sore = 2; // no healing for a moment after a hit
    if (!HEAVY.has(this.kind) || this.mode === 'idle' || this.mode === 'home' || this.mode === 'look') { this.z = 0; this.release(); this.set('hit', 0.2); this.cool = Math.max(this.cool, 0.25); }
    if (this.def.guard && push >= TIP) this.rest(1.5);
    this.alarm(); return true;
  }
  /** A blow tells it, and its camp, where the hero is. */
  alarm() {
    const G = this.G; if (G.player && !G.player.dead) this.notice(G.player);
    for (const o of G.enemies) if (o.camp === this.camp && (o.mode === 'idle' || o.mode === 'look') && o.camp && o !== this) { o.set('hunt'); o.seen = false; }
  }
  die() {
    const G = this.G, s = G.state, D = this.def; this.gone = true; this.release(); s.kills++;
    G.fx.play('smoke', this.x, this.y - 6, { fps: 15 }); G.fx.burst('px', this.x, this.y - 4, 8, { speed: 120, up: 90, tint: 0xffe08a }); G.sound.play('kill', { vol: 0.8 }); G.freeze(0.07);
    G.fx.drop('coin', this.x, this.y, Math.max(1, Math.round(D.coins * (0.7 + Math.random() * 0.6)))); if (Math.random() < 0.2) G.fx.drop('heart', this.x, this.y); if (Math.random() < 0.035) G.fx.drop('potion', this.x, this.y);
    G.ui.float(this.x, this.y - 26, tr`${D.xp} xp`, '#7fd0e8'); const ups = gainXp(s, D.xp); if (ups) G.levelUp(ups);
    for (const id of questEvent(s, 'kill', this.kind)) { G.ui.toast(tr`${tr(QUESTS[id].name)}: done! Return to the village`, 'item/petal'); G.sound.play('success', { vol: 0.6 }); }
    if (this.camp && !G.enemies.some((o) => o !== this && !o.gone && o.camp === this.camp)) { this.camp.cool = G.time0 + 240; }
  }
  draw() {
    const G = this.G, s = this.spr, tell = this.mode === 'tell', shake = tell ? Math.round(Math.sin(this.t * 60)) : 0, fly = this.def.fly ? 5 + Math.sin(this.anim * 0.7) * 2 : 0;
    G.frame(s, `mon/${this.kind}/${this.dir}/${this.mode === 'tell' || this.mode === 'rest' ? 0 : Math.floor(this.anim) % 4}`);
    s.setFlipY(this.tipped).setAlpha(this.fade * (this.def.night ? 0.85 : 1)); G.tintFlash(s, this.flash > 0 && G.settings.flash, tell && Math.floor(this.t * 14) % 2 ? 0xff8a70 : 0xffffff);
    G.place(s, this.x + shake, this.y + 4 - this.z - fly, this.y); this.shadow.setAlpha(0.35 * this.fade); G.place(this.shadow, this.x, this.y + 3, -700);
  }
  remove() { this.release(); this.G.give(this.spr); this.G.give(this.shadow); }
}
