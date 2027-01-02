// Day and night, firelight, weather and drifting cloud shadows.
import Phaser from '../vendor/phaser.esm.min.js';
import { B, T, idx, inside } from './rules/worldgen.js';
import { COLD, WARM } from './rules/dress.js';

// Ambient colour through the day: [clock, r, g, b, night amount]
const KEYS = [[0, 78, 90, 158, 1], [0.2, 84, 96, 162, 1], [0.26, 236, 190, 190, 0.35], [0.33, 255, 255, 255, 0], [0.66, 255, 255, 255, 0], [0.74, 255, 206, 158, 0.15], [0.8, 150, 120, 176, 0.7], [0.86, 78, 90, 158, 1], [1, 78, 90, 158, 1]];
const MOOD = { [B.SWAMP]: [0.86, 0.93, 0.88], [B.ASH]: [0.86, 0.72, 0.72], [B.SNOW]: [0.95, 0.98, 1], [B.COAST]: [1, 0.99, 0.95] };
const lerp = (a, b, f) => a + (b - a) * f;

export class Sky {
  constructor(G) { this.G = G; this.night = 0; this.mood = [1, 1, 1]; this.lamps = {}; this.bits = []; this.clouds = []; this.n = 0;
    // Built while loading, because making them at the first dusk would drop a frame.
    for (let k = -2; k <= 2; k++) { this.lamp(58 + k, '255,214,168'); for (const r of [96, 104, 150]) this.lamp(r + k * 2, '255,206,150'); }
    this.lamp(176, '214,190,190'); this.lamp(26, COLD); this.lamp(26, WARM);
  }
  resize() {
    const G = this.G, w = Math.ceil(G.view.w) + 2, h = Math.ceil(G.view.h) + 2; this.img?.destroy(); if (this.key) G.textures.remove(this.key);
    this.cv = document.createElement('canvas'); this.cv.width = w; this.cv.height = h; this.g = this.cv.getContext('2d', { willReadFrequently: true }); this.key = `light${++this.n}`; this.tex = G.textures.addCanvas(this.key, this.cv);
    this.img = G.add.image(0, 0, this.key).setOrigin(0).setDepth(6000).setBlendMode(Phaser.BlendModes.MULTIPLY);
    if (!this.clouds.length) for (let i = 0; i < 5; i++) { const s = G.take('cloud').setAlpha(0.1); G.tint(s, 0x141b1b, Phaser.TintModes.MULTIPLY); this.clouds.push({ s, x: Math.random() * 900, y: Math.random() * 600 }); }
  }
  /** Stepped light circle; the steps keep it in the pixel-art style. */
  lamp(r, color) {
    const k = r + color; if (this.lamps[k]) return this.lamps[k]; const c = document.createElement('canvas'); c.width = c.height = r * 2; const g = c.getContext('2d'), [R, G, Bl] = color.split(',').map(Number), im = g.createImageData(r * 2, r * 2);
    for (let y = 0; y < r * 2; y++) for (let x = 0; x < r * 2; x++) { const d = Math.hypot(x - r + 0.5, y - r + 0.5) / r; if (d >= 1) continue; const v = Math.ceil((1 - d) * 7 + ((x + y) & 1) * 0.25 - 0.12) / 7, q = Math.min(1, v * 1.25), i = (y * r * 2 + x) * 4; im.data[i] = R * q; im.data[i + 1] = G * q; im.data[i + 2] = Bl * q; im.data[i + 3] = 255; }
    g.putImageData(im, 0, 0); return (this.lamps[k] = c);
  }
  update(dt) {
    const G = this.G, s = G.state, v = G.view, c = G.started ? s.clock : 0.76, cx = v.x + v.w / 2, cy = v.y + v.h / 2, tx = cx >> 4, ty = cy >> 4, biome = inside(tx, ty) ? G.world.biome[idx(tx, ty)] : 0;
    let i = 1; while (i < KEYS.length - 1 && KEYS[i][0] < c) i++; const a = KEYS[i - 1], b = KEYS[i], f = Math.min(1, Math.max(0, (c - a[0]) / (b[0] - a[0]))); this.night = lerp(a[4], b[4], f);
    const m = MOOD[biome] || [1, 1, 1]; this.mood = this.mood.map((q, k) => q + (m[k] - q) * Math.min(1, dt * 0.8));
    const amb = [1, 2, 3].map((k) => Math.round(lerp(a[k], b[k], f) * this.mood[k - 1])), g = this.g, ox = Math.floor(v.x), oy = Math.floor(v.y), t = G.time0;
    const dark = amb[0] + amb[1] + amb[2] < 750; this.img.setVisible(dark);
    if (dark) {
      g.globalCompositeOperation = 'source-over'; g.fillStyle = `rgb(${amb})`; g.fillRect(0, 0, this.cv.width, this.cv.height); g.globalCompositeOperation = 'lighten';
      const lamp = (x, y, r, col) => { x = Math.round(x - ox); y = Math.round(y - oy); if (x > -r && y > -r && x < this.cv.width + r && y < this.cv.height + r) g.drawImage(this.lamp(r, col), x - r, y - r); };
      const n = this.night, fl = (k) => Math.round(Math.sin(t * 7 + k) + Math.sin(t * 11.3 + k * 2)) * 1;
      if (G.started && n > 0.1) lamp(G.player.x, G.player.y - 6, 58 + fl(0), '255,214,168');
      for (const q of G.fires) if (s.fires.includes(q.id)) lamp(q.x, q.y - 4, (q.id === 0 ? (s.won ? 150 : 96) : 104) + fl(q.id) * 2, '255,206,150');
      if (n > 0.1) { for (const h of G.world.houses) lamp((h.x + h.w / 2) * 16, (h.y + h.h) * 16 + 2, 44, '255,200,130'); for (const o of G.glows) lamp(o.x, o.y - 6, 26, o.glow); }
      for (const q of G.shots) lamp(q.x, q.y, 24, q.kind === 'fire' ? '255,190,120' : '190,220,255');
      for (const q of G.fx.anims) if (q.name === 'boom' || q.name === 'spin' || q.name === 'ringo') lamp(q.follow ? q.follow.x : q.x, q.follow ? q.follow.y : q.y, 54, '255,220,170');
      if (G.boss) { lamp(G.boss.x, G.boss.y - 12, 60, '255,190,170'); if (G.boss.awake) lamp(G.boss.cx, G.boss.cy, 176, '214,190,190'); }
      this.tex.refresh(); this.img.setPosition(ox, oy);
    }
    this.weather(dt, biome, v);
    const show = this.night < 0.5 && biome !== B.ASH; for (const q of this.clouds) { q.x += dt * 7; q.y += dt * 1.5; const w = 900, h = 640, x = ((((q.x - v.x) % w) + w) % w) - 160, y = ((((q.y - v.y) % h) + h) % h) - 100; q.s.setVisible(show); G.place(q.s, v.x + x, v.y + y, 5000); }
  }
  weather(dt, biome, v) {
    const G = this.G, night = this.night > 0.6; let kind = { [B.FOREST]: night ? 'fly' : 'leaf', [B.MEADOW]: night ? 'fly' : 'pink', [B.SNOW]: 'snow', [B.SWAMP]: 'rain', [B.DESERT]: night ? null : 'dust', [B.ASH]: 'ash' }[biome] || null, want = { leaf: 12, pink: 9, fly: 16, snow: 60, rain: 60, dust: 26, ash: 34 }[kind] || 0;
    if (kind === 'rain' && Math.sin(G.time0 / 40) < -0.2) { kind = night ? 'fly' : 'leaf'; want = 10; }
    if (kind !== this.kind) { this.kind = kind; for (const b of this.bits) b.old = true; }
    const live = this.bits.filter((b) => !b.old).length;
    if (live < want && Math.random() < dt * want) {
      const f = { leaf: 'p/leaf/0', pink: 'p/pink/0', fly: 'px', snow: `p/snow/${Math.floor(Math.random() * 4)}`, rain: `p/rain/${Math.floor(Math.random() * 3)}`, dust: 'px', ash: 'px' }[kind], s = G.take(f), z = 0.6 + Math.random() * 0.8;
      if (kind === 'fly') G.tint(s, 0xe8ff9a, Phaser.TintModes.MULTIPLY); if (kind === 'dust') G.tint(s, 0xffe1b0, Phaser.TintModes.MULTIPLY); if (kind === 'ash') G.tint(s, Math.random() < 0.6 ? 0xff9554 : 0xb0a8a4, Phaser.TintModes.MULTIPLY);
      this.bits.push({ s, kind, x: v.x + Math.random() * v.w, y: v.y + Math.random() * v.h, z, t: Math.random() * 9, a: 0 });
    }
    this.bits = this.bits.filter((b) => {
      b.t += dt; b.a = Math.min(1, Math.max(0, b.a + (b.old ? -dt * 1.5 : dt))); if (b.old && b.a <= 0) { G.give(b.s); return false; } const w = Math.sin(b.t * 1.7);
      const [vx, vy] = { leaf: [16 + w * 22, 15 * b.z], pink: [14 + w * 16, 12 * b.z], fly: [w * 14, Math.cos(b.t * 1.1) * 10], snow: [-12 + w * 9, 32 * b.z], rain: [-52, 240 * b.z], dust: [120 * b.z, 8 + w * 10], ash: [8 + w * 12, -22 * b.z] }[b.kind]; b.x += vx * dt; b.y += vy * dt;
      const W = v.w + 40, H = v.h + 40; b.x = v.x - 20 + ((((b.x - v.x + 20) % W) + W) % W); b.y = v.y - 20 + ((((b.y - v.y + 20) % H) + H) % H);
      if (b.kind === 'leaf' || b.kind === 'pink') G.frame(b.s, `p/${b.kind}/${Math.floor(b.t * 6) % 6}`);
      b.s.setAlpha(b.a * (b.kind === 'fly' ? 0.35 + 0.65 * Math.max(0, Math.sin(b.t * 2.3)) : b.kind === 'rain' ? 0.5 : 0.85)); G.place(b.s, b.x, b.y, b.kind === 'fly' || b.kind === 'ash' ? 6100 : 5500); return true;
    });
  }
}
