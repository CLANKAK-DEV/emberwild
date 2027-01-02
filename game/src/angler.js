// The hero fishing: cast, wait for the float to sink, pull in time. Walking away, rolling or being hit ends it.
import { bites, castable, fishAt, landFish } from './rules/fish.js';
import { gainXp } from './rules/state.js';
import { tr } from './lang.js';

const CAST = 0.4, ROD = 7, LINE = 18;

export class Angler {
  constructor(G) { this.G = G; this.spot = null; this.s = null; }
  get on() { return this.spot !== null; }
  get biting() { return this.on && this.t >= this.plan.at && this.t < this.plan.at + this.plan.hold; }

  start(i) {
    const G = this.G, P = G.player, q = G.world.spots[i]; this.stop(); this.spot = i; this.t = -CAST; this.plan = bites(Math.random(), Math.random()); this.free = false; this.tugs = 0; this.bit = false;
    P.mode = 'fish'; P.vx = P.vy = P.charge = 0; P.dir = q.dy > 0 ? 0 : q.dy < 0 ? 1 : q.dx < 0 ? 2 : 3; this.x = (q.x + q.dx * 2) * 16 + 8; this.y = (q.y + q.dy * 2) * 16 + 8;
    this.s = { float: G.take('fish/float'), ring: G.take('fish/ring/0').setVisible(false), bang: G.take('fish/bang').setVisible(false), line: Array.from({ length: ROD * 2 + LINE }, () => G.take('px')) };
    G.input.take('attack', 'interact', 'accept'); G.sound.play('roll', { vol: 0.5, rate: 1.3 }); G.teach('fish');
  }
  /** Puts everything away. Safe to call at any time. */
  stop() {
    if (!this.on) return; const { float, ring, bang, line } = this.s; for (const q of [float, ring, bang, ...line]) this.G.give(q);
    this.s = this.spot = null; if (this.G.player.mode === 'fish') this.G.player.mode = 'walk';
  }
  prompt() { return this.biting ? { x: this.G.player.x, y: this.G.player.y - 18, text: tr('Pull!'), act() {} } : null; }

  update(dt) {
    if (!this.on) return; const G = this.G, a = G.input.axis(), was = this.t; this.t += dt;
    const push = Math.hypot(a.x, a.y) > 0.4; if (!push) this.free = true; if (G.player.mode !== 'fish' || (push && this.free)) return this.stop();
    if (was < 0 && this.t >= 0) { G.sound.play('splash', { vol: 0.5 }); G.fx.burst('splash', this.x, this.y, 5, { speed: 24, up: 30, life: 0.4 }); }
    if (this.tugs < this.plan.nibbles.length && this.t >= this.plan.nibbles[this.tugs]) { this.tugs++; G.sound.play('splash', { vol: 0.18, rate: 1.7 }); }
    if (!this.bit && this.biting) { this.bit = true; G.sound.play('splash', { vol: 0.8, rate: 0.8 }); G.sound.play('alert', { vol: 0.45, rate: 1.4 }); G.fx.burst('splash', this.x, this.y, 8, { speed: 34, up: 46, life: 0.45 }); }
    if (G.input.take('attack', 'interact', 'accept')) { if (this.biting) this.land(); else this.lose(tr('Too soon. Wait until the float sinks')); } else if (this.t >= this.plan.at + this.plan.hold) this.lose(tr('It got away'));
  }
  lose(why) { this.stop(); this.G.sound.play('cancel', { vol: 0.5 }); this.G.hintText(why, 2.5); }
  land() {
    const G = this.G, s = G.state, i = this.spot, f = fishAt(G.world.spots[i].land, s.clock, Math.random()), { first } = landFish(s, i, f.id); this.stop();
    G.player.hold(`fish/${f.id}`, first ? 1.5 : 0.9); G.sound.play(first ? 'secret' : 'pickup'); G.fx.burst('splash', this.x, this.y, 8, { speed: 40, up: 50, life: 0.5 });
    G.ui.toast(first ? tr`New fish: ${tr(f.name)}` : tr(f.name), `fish/${f.id}`); if (!castable(s, i)) G.ui.toast(tr('The fish here are wary now. Try again tomorrow'));
    G.teach('cook'); const ups = gainXp(s, first ? 20 : 4); if (ups) G.levelUp(ups); G.save();
  }

  draw() {
    if (!this.on) return; const G = this.G, P = G.player, { float, ring, bang, line } = this.s, side = [1, 1, -1, 1][P.dir], up = P.dir === 1;
    const hx = P.x + side * 5, hy = P.y - 4, tx = hx + side * (P.dir > 1 ? 11 : 5), ty = hy - (P.dir === 0 ? 7 : 12), c = Math.min(1, 1 + this.t / CAST), calm = this.t > 0;
    const tug = this.plan.nibbles.some((n) => this.t >= n && this.t < n + 0.16), sunk = this.biting ? 4 + Math.sin(this.t * 40) * 0.8 : tug ? 2 : calm ? Math.sin(this.t * 2.4) * 0.7 : 0;
    const x = tx + (this.x - tx) * c, y = ty + (this.y - ty) * c - Math.sin(c * Math.PI) * 14 + sunk, top = up ? P.y - 1 : P.y + 1;
    for (let k = 0; k < ROD * 2; k++) { const f = (k % ROD) / (ROD - 1), lit = k >= ROD; G.tint(line[k], lit ? 0xffcb8d : 0x3b2a20); G.place(line[k], hx + (tx - hx) * f, hy + (ty - hy) * f + (lit ? 0 : 1), top + (lit ? 0.1 : 0)); } // a light rod with a dark edge below
    for (let k = 0; k < LINE; k++) { const f = (k + 1) / (LINE + 1); G.place(line[ROD * 2 + k].setScale(0.5).setAlpha(0.85), tx + (x - tx) * f, ty + (y - 3 - ty) * f + Math.sin(f * Math.PI) * (this.biting ? 0 : 5), P.y + 400); }
    G.place(float.setAlpha(this.biting ? 0.75 : 1), x, y, calm ? -600 : P.y + 401); ring.setVisible(calm); if (calm) { G.frame(ring, `fish/ring/${Math.floor(this.t * (this.biting ? 12 : 3)) % 3}`); G.place(ring, this.x, this.y + 2, -601); }
    bang.setVisible(this.biting); if (this.biting) G.place(bang, this.x, this.y - 14, 4500);
  }
}
