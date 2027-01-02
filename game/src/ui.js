// The interface lives on its own canvas at the same pixel size as the world: HUD, dialogue, menus and map.
import { castable } from './rules/fish.js';
import { beaten, maxHp, xpToNext, maxPotions, decodeExplored, CELLS, MAX_LEVEL, showTime } from './rules/state.js';
import { W, H } from './rules/worldgen.js';
import { TITLE, TAGLINE } from './content.js';
import { ACCENT_H, buildFont, FONT_H } from './font.js';
import { tr } from './lang.js';
import { layout } from './touch.js';

const CELL_H = ACCENT_H + FONT_H;
const VOICE = { elder: 1, smith: 4, merchant: 1, captain: 1, herbalist: 1, child: 3, cat: 2, hero: 4 }; // how high each one speaks
const INK = '#141b1b', CREAM = '#f2eaf1', ORANGE = '#ffad5d', RUST = '#e66a3a', BROWN = '#7d3e24', TEXT = '#3a2a33', DIM = '#75615a', GOLD = '#ffe08a', RED = '#e2384d';
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
// The logo uses the art pack's heavy lettering. Its R reads as an A at that size, so the logo draws its own.
const LOGO_R = ['#####.', '##..##', '##..##', '#####.', '##.##.', '##..##'];
// Logo face colours, one band per font row, from white heat down to deep ember.
const BANDS = ['#fff6d0', '#fff6d0', GOLD, '#ffc46e', ORANGE, RUST, '#cc4a32', '#cc4a32'];

// Button pictures the art pack does not have, drawn in code.
const ICONS = {
  roll: ['#...#....', '##..##...', '###.###..', '####.####', '###.###..', '##..##...', '#...#....'],
  pause: ['##..##', '##..##', '##..##', '##..##', '##..##', '##..##', '##..##'],
  map: ['..#####..', '.#######.', '###...###', '###...###', '.#######.', '..#####..', '...###...', '....#....'],
  talk: ['.#########.', '###########', '##.##.##.##', '###########', '.#########.', '...###.....', '..##.......'],
  close: ['#.....#', '##...##', '.##.##.', '..###..', '.##.##.', '##...##', '#.....#'],
};

export class UI {
  constructor(canvas, atlas, frames, fontImage, input, sound) {
    Object.assign(this, { cv: canvas, g: canvas.getContext('2d'), atlas, frames, input, sound });
    this.modal = null; this.toasts = []; this.banner = null; this.floats = []; this.fade = 0; this.fadeTo = 0; this.hurt = 0; this.t = 0; this.tints = {}; this.edges = {}; this.lines = new Map();
    this.loadLogoFont(fontImage);
    this.letters = buildFont(); const c = (this.fontMask = document.createElement('canvas')); c.width = this.letters.width; c.height = CELL_H; this.letters.paint(c.getContext('2d'));
  }

  // --- drawing primitives -----------------------------------------------------------------------------------------
  loadLogoFont(img) {
    const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
    const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(img, 0, 0);
    this.logoMask = c; this.logoGlyph = [];
    for (let i = 0; i < 95; i++) {
      const gx = (i % 15) * 8, gy = Math.floor(i / 15) * 8, d = g.getImageData(gx, gy, 8, 8).data;
      let a = 8, b = -1;
      for (let x = 0; x < 8; x++) for (let y = 0; y < 8; y++) if (d[(y * 8 + x) * 4 + 3] > 40) { a = Math.min(a, x); b = Math.max(b, x); }
      this.logoGlyph.push(b < 0 ? { x: gx, y: gy, w: 3 } : { x: gx + a, y: gy, w: b - a + 1 });
    }
  }
  font(color) {
    if (this.tints[color]) return this.tints[color];
    const c = document.createElement('canvas'); c.width = this.fontMask.width; c.height = this.fontMask.height;
    const g = c.getContext('2d'); g.drawImage(this.fontMask, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, c.width, c.height);
    return (this.tints[color] = c);
  }
  glyph(ch) { return this.letters.at[ch] ?? this.letters.at['?']; }
  width(s) { let w = 0; for (const ch of String(s)) w += this.glyph(ch).w + 1; return Math.max(0, w - 1); }
  /** Draws one line. Capitals fill rows 1 to 7 below y; tails reach row 9. */
  text(s, x, y, color = CREAM, { align = 'left', shadow = null, scale = 1, keep = true } = {}) {
    s = String(s); const w = this.width(s) * scale; if (!w) return 0;
    x = Math.round(align === 'center' ? x - w / 2 : align === 'right' ? x - w : x); y = Math.round(y) + scale;
    if (!keep) { if (shadow) this.runEdge(s, x, y, shadow, scale); this.run(s, x, y, color, scale); return w; }
    // Most lines are the same frame after frame, so each is drawn letter by letter once and then copied whole.
    const key = `${color}|${shadow}|${scale}|${s}`; let c = this.lines.get(key);
    if (!c) {
      c = document.createElement('canvas'); c.width = w + scale * 2; c.height = (CELL_H + 2) * scale; const g = this.g; this.g = c.getContext('2d'); this.g.imageSmoothingEnabled = false;
      const top = scale * (1 + ACCENT_H); if (shadow) this.runEdge(s, scale, top, shadow, scale); this.run(s, scale, top, color, scale); this.g = g;
      if (this.lines.size >= 300) this.lines.delete(this.lines.keys().next().value); this.lines.set(key, c);
    }
    this.g.drawImage(c, x - scale, y - scale * (1 + ACCENT_H));
    return w;
  }
  run(s, x, y, color, k) {
    const f = this.font(color);
    for (const ch of s) { const q = this.glyph(ch); if (q.x) this.g.drawImage(f, q.x, 0, q.w, CELL_H, x, y - ACCENT_H * k, q.w * k, CELL_H * k); x += (q.w + 1) * k; }
  }
  /** The same letters grown by one pixel all round, so an outline costs one draw per letter instead of eight. */
  runEdge(s, x, y, color, k) {
    let f = this.edges[color];
    if (!f) {
      f = this.edges[color] = document.createElement('canvas'); f.width = this.letters.width * 3; f.height = CELL_H + 2; const g = f.getContext('2d'), src = this.font(color);
      for (const q of Object.values(this.letters.at)) if (q.x) for (let dx = 0; dx < 3; dx++) for (let dy = 0; dy < 3; dy++) g.drawImage(src, q.x, 0, q.w, CELL_H, q.x * 3 + dx, dy, q.w, CELL_H);
    }
    for (const ch of s) { const q = this.glyph(ch); if (q.x) this.g.drawImage(f, q.x * 3, 0, q.w + 2, CELL_H + 2, x - k, y - (1 + ACCENT_H) * k, (q.w + 2) * k, (CELL_H + 2) * k); x += (q.w + 1) * k; }
  }
  wrap(s, w) {
    const out = [];
    for (const para of String(s).split('\n')) { let line = ''; for (const word of para.split(' ')) { const t = line ? line + ' ' + word : word; if (this.width(t) > w && line) { out.push(line); line = word; } else line = t; } out.push(line); }
    return out;
  }
  sprite(name, x, y, k = 1) {
    const f = this.frames[name]; if (!f) return;
    this.g.drawImage(this.atlas, f.frame.x, f.frame.y, f.frame.w, f.frame.h, Math.round(x + f.spriteSourceSize.x * k), Math.round(y + f.spriteSourceSize.y * k), f.frame.w * k, f.frame.h * k);
  }
  rect(x, y, w, h, c) { this.g.fillStyle = c; this.g.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
  panel(x, y, w, h, fill = CREAM) {
    x = Math.round(x); y = Math.round(y); w = Math.round(w); h = Math.round(h);
    this.rect(x + 2, y, w - 4, h, INK); this.rect(x, y + 2, w, h - 4, INK); this.rect(x + 1, y + 1, w - 2, h - 2, INK);
    this.rect(x + 2, y + 1, w - 4, h - 2, RUST); this.rect(x + 1, y + 2, w - 2, h - 4, RUST);
    this.rect(x + 2, y + 2, w - 4, h - 5, ORANGE); this.rect(x + 4, y + 4, w - 8, h - 8, BROWN); this.rect(x + 5, y + 5, w - 10, h - 10, fill);
  }
  /** A soft dark backing, so text over the world stays easy to read on any ground. */
  plate(x, y, w, h, a = 0.55) { const g = this.g, was = g.globalAlpha; g.globalAlpha = was * a; this.rect(x + 1, y, w - 2, h, INK); this.rect(x, y + 1, 1, h - 2, INK); this.rect(x + w - 1, y + 1, 1, h - 2, INK); g.globalAlpha = was; }
  bar(x, y, w, h, v, color, back = '#3a2f36') { this.rect(x - 1, y - 1, w + 2, h + 2, INK); this.rect(x, y, w, h, back); this.rect(x, y, Math.round(w * clamp(v, 0, 1)), h, color); this.g.globalAlpha = 0.35; this.rect(x, y, Math.round(w * clamp(v, 0, 1)), 1, '#ffffff'); this.g.globalAlpha = 1; }

  resize(w, h, zoom, dpr) {
    this.w = Math.ceil(w / zoom); this.h = Math.ceil(h / zoom); this.k = zoom / dpr;
    this.cv.width = this.w; this.cv.height = this.h; this.cv.style.width = `${this.w * this.k}px`; this.cv.style.height = `${this.h * this.k}px`;
    this.g.imageSmoothingEnabled = false; this.input.k = this.k;
  }
  mouse() { return { x: this.input.mouse.x / this.k, y: this.input.mouse.y / this.k }; }

  // --- messages ---------------------------------------------------------------------------------------------------
  toast(text, icon = null) { if (this.toasts.length > 4) this.toasts.shift(); this.toasts.push({ text, icon, t: 0 }); }
  title(text, sub = '') { this.banner = { text, sub, t: 0 }; }
  float(x, y, text, color) { if (this.floats.length > 40) this.floats.shift(); this.floats.push({ x, y, text: String(text), color, t: 0, vx: (Math.random() - 0.5) * 22 }); }
  dialog(face, name, pages, done) { this.modal = { type: 'dialog', face, name, pages: [].concat(pages), i: 0, n: 0, done, fresh: true }; this.input.clear(); }
  menu(m) { this.modal = { type: 'menu', sel: Math.max(0, m.items.findIndex((i) => !i.off)), scroll: 0, ...m }; this.input.clear(); this.input.mouse.moved = false; }
  map(m = {}) { this.modal = { type: 'map', travel: false, sel: 0, ...m }; this.input.clear(); }
  close() { this.modal = null; this.input.clear(); }

  // --- update -----------------------------------------------------------------------------------------------------
  /** Rows grow under a finger: at least 34 CSS pixels tall. */
  rowH() { return this.input.usingTouch ? Math.max(15, Math.ceil(34 / this.k)) : 15; }
  /** On touch screens a cross closes whatever Esc would. True when it was tapped. */
  tapped(m) { const c = m.cross, p = this.mouse(); return !!c && this.input.queue.has('click') && Math.hypot(p.x - c.x, p.y - c.y) < c.r * 1.3 && this.input.take('click'); }
  cross(m, x, y) {
    if (!this.input.usingTouch) { m.cross = null; return; }
    const r = Math.round(20 / this.k); m.cross = { x: Math.min(x, this.w - r - 2), y: Math.max(y, r + 2), r };
    this.disc(m.cross.x, m.cross.y, r, 0.95, false); this.icon('close', m.cross.x, m.cross.y);
  }
  update(dt, game) {
    this.t += dt; const pads = this.input.usingTouch && game.started && !this.modal && !game.trans && !game.player.dead;
    this.input.show(pads ? layout(this.w, this.h, this.k, { talk: !!game.prompt || game.angler.on, bolt: game.state.embers.includes('desert') }) : null);
    const over = this.modal?.type, still = game.upright?.matches, held = over === 'dialog' || over === 'map' || still;
    if (!held) this.toasts = this.toasts.filter((q, i) => ((i > 2 && over !== 'menu') || (q.t += dt) < 3.4));
    if (!still && (!over || over === 'dialog')) { if (this.banner && (this.banner.t += dt) > 3.6) this.banner = null; }
    this.floats = this.floats.filter((f) => (f.t += dt) < 0.8);
    this.fade += clamp(this.fadeTo - this.fade, -dt * 2.4, dt * 2.4);
    this.hurt = Math.max(0, this.hurt - dt * 2.2);
    const m = this.modal, inp = this.input;
    if (!m) return;
    if (m.type === 'dialog') {
      const full = m.pages[m.i].length, before = Math.floor(m.n);
      m.n = Math.min(full, m.n + dt * 55);
      if (Math.floor(m.n) !== before && Math.floor(m.n) % 3 === 0) this.sound.play('voice', { vol: 0.22, rate: 1 + (VOICE[m.face] ?? 2) * 0.12, gap: 0.05 });
      if (inp.take('interact', 'accept', 'attack', 'click', 'back')) {
        inp.clear();
        if (m.n < full) m.n = full;
        else if (++m.i < m.pages.length) m.n = 0;
        else { this.close(); m.done?.(); }
      }
    } else if (m.type === 'menu') this.updateMenu(m, inp, game);
    else if (m.type === 'map') this.updateMap(m, inp, game);
  }
  step(m, n, off, dir) { let i = m.sel; for (let k = 0; k < n; k++) { i = (i + dir + n) % n; if (!off(i)) break; } if (i !== m.sel) { m.sel = i; this.sound.play('move', { vol: 0.5 }); } }
  updateMenu(m, inp) {
    const n = m.items.length, it = () => m.items[m.sel], p = this.mouse();
    if (m.back && this.tapped(m)) { this.sound.play('cancel', { vol: 0.6 }); m.back(); return; }
    if (inp.take('nav:up')) this.step(m, n, (i) => m.items[i].off, -1);
    if (inp.take('nav:down')) this.step(m, n, (i) => m.items[i].off, 1);
    const l = inp.take('nav:left'), r = inp.take('nav:right');
    if ((l || r) && it().adjust) { it().adjust(r ? 1 : -1); this.sound.play('move', { vol: 0.6 }); }
    const over = m.rows?.findIndex((q) => p.x >= q.x && p.x < q.x + q.w && p.y >= q.y && p.y < q.y + q.h) ?? -1;
    if (inp.mouse.moved && over >= 0 && !m.items[over].off && over !== m.sel) { m.sel = over; this.sound.play('move', { vol: 0.4 }); }
    inp.mouse.moved = false;
    // A finger has no hover and slips easily: a row with a price and a note is chosen only by a second tap on it.
    if (inp.usingTouch && over >= 0 && over !== m.armed && !m.items[over].off && m.items[over].note && !m.items[over].info && m.items[over].right !== undefined && inp.take('click')) { m.sel = m.armed = over; this.sound.play('move', { vol: 0.5 }); return; }
    const from = inp.take('grab') && { x: inp.grab.x / this.k, y: inp.grab.y / this.k }, held = from ? m.rows?.findIndex((q) => q.bar && from.y >= q.y && from.y < q.y + q.h && from.x >= q.bar.x && from.x < q.bar.x + q.bar.w) ?? -1 : -1;
    if (held >= 0) m.sel = held;
    if (inp.scroll) {
      const rows = Math.trunc(inp.scroll / (this.rowH() * this.k)); // the list follows the finger, row by row
      if (rows) { inp.scroll -= rows * this.rowH() * this.k; m.scroll = clamp(m.scroll + rows, 0, Math.max(0, n - m.show)); m.sel = clamp(m.sel, m.scroll, m.scroll + m.show - 1); m.armed = -1; }
    }
    const click = inp.take('click'); if (click) { inp.take('attack'); if (over >= 0 && !m.items[over].off) m.sel = over; } // a click counts even if the mouse has not moved
    // Volume rows: the arrows step down and up, and the bar follows the mouse while the button is held.
    if (!inp.mouse.down) m.drag = null; else if (held >= 0) m.drag = held;
    const row = m.rows?.[m.sel], inside = (z) => z && p.x >= z.x && p.x < z.x + z.w;
    if (click && over === m.sel && over >= 0 && it().adjust && !it().off) {
      const q = it(), less = inside(row.less), more = inside(row.more);
      if (q.level && inside(row.bar)) m.drag = m.sel;
      else if (less || more || !q.level) { q.adjust(less ? -1 : 1); this.sound.play('move', { vol: 0.6 }); }
    }
    if (m.drag != null) {
      const q = m.items[m.drag], z = m.rows[m.drag].bar, v = z && clamp(Math.ceil(((p.x - z.x) / z.w) * 10), 0, 10) / 10;
      if (z && v !== q.level()) { q.setLevel(v); this.sound.play('move', { vol: 0.6 }); }
      return;
    }
    if (click && over >= 0 && it().adjust) return;
    if ((click && over === m.sel && over >= 0) || inp.take('accept', 'interact', 'attack')) {
      const q = it(); if (q.info) return; // only to read
      if (q.off || q.dim) { this.sound.play('cancel', { vol: 0.6 }); if (q.dim) this.toast(q.dim); return; }
      if (q.real && !inp.usingPad) { m.ready = m.sel; return; } // gesture() picks it
      this.sound.play('accept', { vol: 0.7 });
      if (q.pick) q.pick(m); else if (q.level && q.level() >= 1) q.setLevel(0); else if (q.adjust) q.adjust(1); // choosing past full goes round to silent
    } else if (inp.take('pause', 'back', 'roll') && m.back) { this.sound.play('cancel', { vol: 0.6 }); m.back(); }
  }
  /** Called inside the browser's own click or key event. Rows marked `real` open a file chooser, which browsers allow only there. */
  gesture(click) {
    const m = this.modal; if (m?.type !== 'menu' || !m.items.some((q) => q.real)) return;
    if (!click) m.ready = -1; // a key must not finish an earlier press of the mouse or a finger
    this.updateMenu(m, this.input); const i = m.ready, p = this.mouse(), r = m.rows?.[i]; m.ready = -1;
    if (this.modal !== m || !(i >= 0) || (click && !(p.x >= r.x && p.x < r.x + r.w && p.y >= r.y && p.y < r.y + r.h))) return;
    this.sound.play('accept', { vol: 0.7 }); m.items[i].pick(m);
  }
  updateMap(m, inp, game) {
    const s = game.state;
    if (this.tapped(m)) { this.sound.play('cancel', { vol: 0.5 }); this.close(); return; }
    if (m.travel) {
      const list = game.world.fires.filter((f) => s.fires.includes(f.id)); m.list = list;
      if (inp.take('nav:up', 'nav:left')) this.step(m, list.length, () => false, -1);
      if (inp.take('nav:down', 'nav:right')) this.step(m, list.length, () => false, 1);
      const p = this.mouse(), far = (f) => Math.hypot(m.box.x + f.x * m.box.k - p.x, m.box.y + f.y * m.box.k - p.y);
      const near = m.box ? list.reduce((b, f, i) => (far(f) < (b < 0 ? (inp.usingTouch ? 24 / this.k : 7) : far(list[b])) ? i : b), -1) : -1;
      if (inp.usingTouch && near !== m.sel && inp.take('click')) { if (near >= 0) { m.sel = near; this.sound.play('move', { vol: 0.5 }); } return; } // first tap chooses, second travels
      if (inp.mouse.moved && near >= 0) m.sel = near;
      inp.mouse.moved = false;
      const click = inp.take('click'); if (click) inp.take('attack');
      if ((click && near >= 0) || inp.take('accept', 'interact', 'attack')) { const f = list[m.sel]; this.close(); game.travel(f); return; }
    }
    if (inp.take('map', 'pause', 'back', 'roll') || (!m.travel && inp.take('interact', 'accept', ...(inp.usingTouch ? ['click'] : [])))) { this.sound.play('cancel', { vol: 0.5 }); this.close(); }
  }

  // --- draw -------------------------------------------------------------------------------------------------------
  draw(game) {
    const g = this.g; g.clearRect(0, 0, this.w, this.h);
    const m = this.modal;
    if (game.started) this.hud(game); else this.logo(game);
    if (this.hurt > 0 && game.settings.flash) { g.globalAlpha = this.hurt * 0.4; for (let i = 0; i < 5; i++) { g.strokeStyle = RED; g.lineWidth = 2; g.strokeRect(i * 2 + 1, i * 2 + 1, this.w - i * 4 - 2, this.h - i * 4 - 2); } g.globalAlpha = 1; }
    if (this.fade > 0) { g.globalAlpha = this.fade; this.rect(0, 0, this.w, this.h, INK); g.globalAlpha = 1; }
    if (!m || m.type === 'dialog') this.drawBanner();
    if (!m) { this.drawTouch(game); this.drawToasts(game); }
    if (m?.type === 'dialog') this.drawDialog(m, game); else if (m?.type === 'menu') { this.drawMenu(m, game); this.drawNotice(); } else if (m?.type === 'map') this.drawMap(m, game);
  }

  // --- touch controls ---------------------------------------------------------------------------------------------
  /** A see-through round button with a crisp pixel edge. Each size is painted once. */
  disc(x, y, r, a, on) {
    r = Math.round(r); const key = `${r}${on}`, g = this.g; let c = (this.discs ||= {})[key];
    if (!c) {
      c = this.discs[key] = document.createElement('canvas'); c.width = c.height = r * 2; const d = c.getContext('2d');
      for (const [q, color] of [[r, INK], [r - 1, on ? GOLD : ORANGE], [r - 2, INK], [r - 3, on ? RUST : BROWN]]) { d.fillStyle = color; for (let i = -q; i < q; i++) { const s = Math.round(Math.sqrt(q * q - (i + 0.5) ** 2)); d.fillRect(r - s, r + i, s * 2, 1); } }
    }
    const was = g.globalAlpha; g.globalAlpha = was * a; g.drawImage(c, Math.round(x) - r, Math.round(y) - r); g.globalAlpha = was;
  }
  icon(name, x, y, color = CREAM) {
    const art = ICONS[name], key = name + color; let c = (this.icons ||= {})[key];
    if (!c) { c = this.icons[key] = document.createElement('canvas'); c.width = art[0].length + 1; c.height = art.length + 1; const d = c.getContext('2d'); for (const [o, q] of [[1, INK], [0, color]]) { d.fillStyle = q; art.forEach((row, j) => [...row].forEach((p, i) => { if (p === '#') d.fillRect(i + o, j + o, 1, 1); })); } }
    this.g.drawImage(c, Math.round(x - art[0].length / 2), Math.round(y - art.length / 2));
  }
  drawTouch(game) {
    const T = this.input.touch, L = T.pad, g = this.g; if (!L) return;
    const f = T.thumb(), bx = f ? f.x : L.stick.x, by = f ? f.y : L.stick.y;
    this.disc(bx, by, L.stick.r, f ? 0.4 : 0.28, false); this.disc(f ? f.tx : bx, f ? f.ty : by, L.stick.r * 0.45, f ? 0.85 : 0.55, !!f);
    for (const b of L.buttons) {
      const on = T.isDown(b.a), none = b.a === 'potion' && !game.state.potions; this.disc(b.x, b.y, b.r, on ? 0.95 : 0.6, on); g.globalAlpha = none ? 0.45 : 1;
      const art = { attack: 'item/sword', potion: 'item/potion', bolt: 'p/fire/3' }[b.a], q = art && this.frames[art].sourceSize, k = b.a === 'attack' ? 2 : 1;
      if (q) this.sprite(art, b.x - (q.w * k) / 2, b.y - (q.h * k) / 2, k); else this.icon({ interact: 'talk' }[b.a] || b.a, b.x, b.y, b.a === 'interact' ? GOLD : CREAM);
      g.globalAlpha = 1;
    }
  }

  // --- title screen -----------------------------------------------------------------------------------------------
  /** Sizes of the logo block. Menus on the title screen stay below its bottom edge. */
  titleLayout() {
    const units = [...TITLE].reduce((q, ch) => q + (ch === 'R' ? 6 : this.logoGlyph[ch.charCodeAt(0) - 32].w) + 2, -2), k = clamp(Math.floor(Math.min((this.w - 90) / units, (this.h * 0.17) / 8)), 2, 8);
    const edge = Math.max(1, Math.round(k / 3)), depth = Math.max(1, Math.round(k / 2)), top = Math.max(6, Math.round(this.h * 0.06)), lw = units * k + edge * 2, lh = 8 * k + edge * 2 + depth;
    return { k, edge, depth, top, lw, lh, x: Math.round((this.w - lw) / 2), bottom: top + lh + 13 };
  }
  /** The logo is painted once per size: ink outline, a short brown extrusion and a banded ember face. */
  logoCanvas({ k, edge, depth, lw, lh }) {
    if (this.logoCv?.k === k) return this.logoCv;
    const make = () => { const c = document.createElement('canvas'); c.width = lw; c.height = lh; const g = c.getContext('2d'); g.imageSmoothingEnabled = false; return [c, g]; };
    const tint = (src, color) => { const [c, g] = make(); g.drawImage(src, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, lw, lh); return c; };
    const [mask, mg] = make(); let x = 0;
    for (const ch of TITLE) {
      if (ch === 'R') { LOGO_R.forEach((row, j) => [...row].forEach((p, i) => { if (p === '#') mg.fillRect(x + i * k, (j + 1) * k, k, k); })); x += 8 * k; continue; }
      const q = this.logoGlyph[ch.charCodeAt(0) - 32]; mg.drawImage(this.logoMask, q.x, q.y, q.w, 8, x, 0, q.w * k, 8 * k); x += (q.w + 2) * k;
    }
    const [face, fg] = make(); fg.drawImage(mask, 0, 0); fg.globalCompositeOperation = 'source-atop'; BANDS.forEach((c, i) => { fg.fillStyle = c; fg.fillRect(0, i * k, lw, k); });
    const [out, g] = make(), ink = tint(mask, INK), side = tint(mask, BROWN);
    for (let dx = -edge; dx <= edge; dx++) for (let dy = -edge; dy <= edge + depth; dy++) g.drawImage(ink, edge + dx, edge + dy);
    for (let d = depth; d > 0; d--) g.drawImage(side, edge, edge + d);
    g.drawImage(face, edge, edge); out.k = k;
    return (this.logoCv = out);
  }
  logo(game) {
    const L = this.titleLayout(), g = this.g, { flash, shake } = game.settings, cx = this.w / 2;
    g.drawImage(this.logoCanvas(L), L.x, L.top);
    const f = this.frames['p/fire/2'], s = Math.max(2, L.k - 2), fw = f.sourceSize.w * s, fy = L.top + L.lh - f.sourceSize.h * s - L.depth;
    if (L.x >= fw + 8) [L.x - fw - 6, L.x + L.lw + 6].forEach((fx, i) => this.sprite(`p/fire/${flash ? 2 + (Math.floor(this.t * 9 + i * 2) % 4) : 3}`, fx, fy, s));
    if (shake) for (let i = 0; i < 14; i++) { // sparks drifting up past the letters
      const p = (this.t * 0.16 + i * 0.618) % 1, x = cx + (((i * 37) % 100) / 100 - 0.5) * (L.lw + 24) + Math.sin(this.t * 1.5 + i) * 3;
      g.globalAlpha = 1 - p; this.rect(x, L.top + L.lh - p * (L.lh + 8), i % 3 ? 1 : 2, i % 3 ? 1 : 2, i % 2 ? GOLD : ORANGE);
    }
    g.globalAlpha = 1;
    const tw = this.text(tr(TAGLINE), cx, L.top + L.lh + 5, CREAM, { align: 'center', shadow: INK });
    for (const side of [-1, 1]) { const x = Math.round(cx + side * (tw / 2 + 12)); this.rect(x - 6, L.top + L.lh + 8, 12, 3, INK); this.rect(x - 5, L.top + L.lh + 9, 10, 1, ORANGE); }
  }

  hud(game) {
    const s = game.state, g = this.g, sh = { shadow: INK }, hearts = maxHp(s) / 4, per = 10;
    const y = 9 + Math.ceil(hearts / per) * 13;
    this.plate(2, 2, Math.max(Math.min(hearts, per) * 15 + 6, this.statW || 100), y + 24); // sized from the last frame's text
    for (let i = 0; i < hearts; i++) {
      const v = clamp(s.hp - i * 4, 0, 4), low = game.settings.shake && s.hp <= 6 && i * 4 < s.hp ? Math.round(Math.sin(this.t * 9)) : 0;
      this.sprite(`ui/heart/${v}`, 5 + (i % per) * 15, 5 + Math.floor(i / per) * 13 + low);
    }
    const bx = Math.max(36, 12 + this.text(tr`Lv ${s.level}`, 7, y, GOLD, sh));
    this.bar(bx, y + 2, 54, 3, s.level >= MAX_LEVEL ? 1 : s.xp / xpToNext(s.level), '#7fd0e8');
    let x = 7; const row = y + 12;
    const item = (icon, n, dx = 0, dy = 0, color = CREAM) => { this.sprite(icon, x + dx, row + dy); x += 13; x += this.text(n, x, row + 1, color, sh) + 8; };
    item('item/coin/0', s.coins, 0, 0); item('item/potion', `${s.potions}/${maxPotions(s)}`, 0, -1, s.potions ? CREAM : '#ff9b86');
    if (s.ore) item('item/ore', s.ore, -3, -3); if (s.petals) item('item/petal', s.petals, -3, -4);
    this.statW = Math.max(bx + 58, x - 3);
    if (s.meal) { // the meal at work and its time left, blinking gently near the end
      const q = `fish/${s.meal.id}`, f = this.frames[q].sourceSize, t = showTime(Math.ceil(s.meal.t)).slice(0, -2); this.plate(2, y + 28, 30 + this.width(t), 16);
      if (s.meal.t > 15 || !game.settings.flash || this.t % 1 < 0.7) { this.sprite(q, 15 - f.w / 2, y + 36 - f.h / 2); this.text(t, 27, y + 32, s.meal.t > 15 ? CREAM : '#ff9b86', sh); }
    }
    this.minimap(game);
    // Objective: the story goal in gold, the side task in cream. It steps aside while a banner is up.
    const lines = game.objective().split('\n').flatMap((para, p) => this.wrap(para, 112).map((l) => [l, p ? CREAM : GOLD]));
    g.globalAlpha = 1 - this.bannerAlpha(); const ow = Math.max(...lines.map(([l]) => this.width(l))); this.plate(this.w - ow - 12, 67, ow + 10, Math.min(6, lines.length) * 12 + 3); lines.slice(0, 6).forEach(([l, c], i) => this.text(l, this.w - 7, 70 + i * 12, c, { align: 'right', ...sh })); g.globalAlpha = 1;
    // Flames won
    ['forest', 'snow', 'desert', 'swamp'].forEach((id, i) => { const on = s.embers.includes(id); g.globalAlpha = on ? 1 : 0.35; this.sprite(on ? `p/fire/${2 + (Math.floor(this.t * 9 + i * 2) % 4)}` : 'p/fire/9', this.w - 118 + i * 11, 8); g.globalAlpha = 1; });

    for (const f of this.floats) {
      const p = game.project(f.x + f.vx * f.t, f.y - 26 * f.t + 30 * f.t * f.t);
      g.globalAlpha = clamp((0.8 - f.t) * 4, 0, 1); this.text(f.text, p.x, p.y, f.color, { align: 'center', ...sh }); g.globalAlpha = 1;
    }
    for (const e of game.enemies) if (e.hp < e.maxHp && e.hp > 0) { const p = game.project(e.x, e.y - 21 - (e.z || 0)); this.bar(p.x - 8, p.y, 16, 2, e.hp / e.maxHp, RED); }
    if (game.prompt && !this.modal) {
      const p = game.project(game.prompt.x, game.prompt.y), key = this.input.say('E', 'Y', ''), w = this.width(game.prompt.text) + (key ? 16 : 5), bob = game.settings.shake ? Math.round(Math.sin(this.t * 4)) : 0;
      const px = Math.round(clamp(p.x - w / 2, 4, this.w - w - 4)), py = Math.round(p.y - 12 + bob);
      this.plate(px - 2, py - 2, w + 4, 15, 0.6); if (key) { this.rect(px, py, 11, 11, INK); this.rect(px + 1, py + 1, 9, 8, CREAM); this.text(key, px + 6, py + 1, TEXT, { align: 'center' }); } this.text(game.prompt.text, px + (key ? 15 : 3), py + 1, CREAM, sh);
    }
    const b = game.boss;
    if (b && b.awake) {
      const w = Math.min(220, this.w - 60), bx = Math.round((this.w - w) / 2), by = this.h - 18;
      this.text(tr(b.def.name), this.w / 2, by - 13, CREAM, { align: 'center', ...sh }); if (b.level) this.text(showTime(b.time).slice(0, -2), bx + w, by - 13, GOLD, { align: 'right', ...sh }); this.bar(bx, by, w, 5, b.shown / b.maxHp, '#fff0c0'); this.rect(bx, by, Math.round((w * Math.max(0, b.hp)) / b.maxHp), 5, RED);
    }
    if (game.hint && !this.modal) { this.g.globalAlpha = clamp(game.hint.t * 2, 0, 1); const hw = this.width(game.hint.text) + 14; this.plate(Math.round((this.w - hw) / 2), this.h - 38, hw, 17); this.text(game.hint.text, this.w / 2, this.h - 34, CREAM, { align: 'center', ...sh }); this.g.globalAlpha = 1; }
  }

  minimap(game) {
    const g = this.g, r = 52, x = this.w - r - 7, y = 8, s = game.state, cx = s.x / 16, cy = s.y / 16, span = 52;
    this.rect(x - 2, y - 1, r + 4, r + 2, INK); this.rect(x - 1, y - 2, r + 2, r + 4, INK); this.rect(x - 1, y - 1, r + 2, r + 2, ORANGE);
    g.save(); g.beginPath(); g.rect(x, y, r, r); g.clip(); this.rect(x, y, r, r, '#4fa5bd');
    const ox = Math.round(cx - span / 2), oy = Math.round(cy - span / 2), at = (q) => [x + q.x - ox, y + q.y - oy];
    g.drawImage(game.mapImage, ox, oy, span, span, x, y, r, r);
    for (const f of game.world.fires) if (s.fires.includes(f.id)) { const [a, b] = at(f); this.rect(a - 1, b - 1, 3, 3, INK); this.rect(a, b - 1, 1, 3, GOLD); }
    const t = game.target();
    if (t) {
      let [a, b] = at(t); const dx = a - (x + r / 2), dy = b - (y + r / 2), k = Math.max(Math.abs(dx), Math.abs(dy)) / (r / 2 - 3);
      if (k > 1) { a = x + r / 2 + dx / k; b = y + r / 2 + dy / k; }
      if (!game.settings.flash || this.t % 1 < 0.7) { this.rect(a - 2, b - 2, 5, 5, INK); this.rect(a - 1, b - 1, 3, 3, RED); }
    }
    this.rect(x + r / 2 - 2, y + r / 2 - 2, 4, 4, INK); this.rect(x + r / 2 - 1, y + r / 2 - 1, 2, 2, '#ffffff');
    g.restore();
    // Clock: a small sun or moon travelling along the bottom edge.
    const c = s.clock, day = c > 0.24 && c < 0.78, f = day ? (c - 0.24) / 0.54 : ((c + 1 - 0.78) % 1) / 0.46;
    this.rect(x, y + r + 4, r, 1, INK); const px = Math.round(x + f * (r - 4)); this.rect(px - 1, y + r + 2, 6, 5, INK); this.rect(px, y + r + 3, 4, 3, day ? GOLD : '#b8dce5');
  }

  bannerAlpha() { const b = this.banner; return b ? clamp(b.t * 3, 0, 1) * clamp((3.6 - b.t) * 2, 0, 1) : 0; }
  drawBanner() {
    if (!this.banner) return;
    const g = this.g, sh = { shadow: INK }, { text, sub } = this.banner, y = Math.max(72, Math.round(this.h * 0.26)), k = this.width(text) * 2 < this.w - 20 ? 2 : 1, w = this.width(text) * k;
    const bw = Math.max(w + 20, this.width(sub) + 16) + 8; g.globalAlpha = this.bannerAlpha(); this.plate(Math.round((this.w - bw) / 2), y - 5, bw, 8 * k + (sub ? 28 : 14), 0.45); this.rect(this.w / 2 - w / 2 - 10, y + 8 * k + 5, w + 20, 1, GOLD);
    this.text(text, this.w / 2, y, CREAM, { align: 'center', scale: k, ...sh }); this.text(sub, this.w / 2, y + 8 * k + 11, GOLD, { align: 'center', ...sh }); g.globalAlpha = 1;
  }
  toastBox(q, max) {
    const pad = q.icon ? 30 : 16, lines = this.wrap(q.text, max - pad);
    return { lines, w: Math.max(...lines.map((l) => this.width(l))) + pad, h: 6 + lines.length * 11 };
  }
  toast1(q, box, x, y) {
    const g = this.g, a = clamp(q.t * 5, 0, 1) * clamp((3.4 - q.t) * 3, 0, 1);
    g.globalAlpha = a * 0.88; this.rect(x, y, box.w, box.h, INK); this.rect(x, y, 2, box.h, ORANGE); g.globalAlpha = a;
    const f = q.icon && this.frames[q.icon]; if (f) this.sprite(q.icon, x + 12 - f.sourceSize.w / 2, y + box.h / 2 - f.sourceSize.h / 2);
    box.lines.forEach((l, i) => this.text(l, x + (q.icon ? 23 : 8), y + 3 + i * 11, CREAM)); g.globalAlpha = 1;
  }
  /** In play, notices stack up from the lower left, clear of the hero, the hint and the boss bar. */
  drawToasts(game) {
    if (this.input.touch.pad) { // the thumb covers the lower left, so notices go under the health plate
      let y = 40 + Math.ceil(maxHp(game.state) / 40) * 13 + (game.state.meal ? 18 : 0);
      for (const q of this.toasts.slice(0, 3)) { const box = this.toastBox(q, Math.min(180, Math.floor(this.w * 0.36))); this.toast1(q, box, 5 - Math.round((1 - clamp(q.t * 6, 0, 1)) * 20), y); y += box.h + 3; }
      return;
    }
    let y = game.hint ? this.h - 38 : this.h - (game.boss?.awake ? 36 : 6);
    for (const q of this.toasts.slice(0, 3).reverse()) {
      const box = this.toastBox(q, Math.min(180, Math.floor(this.w * 0.42)));
      y -= box.h; this.toast1(q, box, 5 - Math.round((1 - clamp(q.t * 6, 0, 1)) * 20), y); y -= 3;
    }
  }
  /** Over a menu only the newest notice shows, outside the panel wherever there is room. */
  drawNotice() {
    const q = this.toasts.at(-1); if (!q || !this.box) return;
    const box = this.toastBox(q, this.w - 16), below = this.box.y + this.box.h + 3;
    this.toast1(q, box, Math.round((this.w - box.w) / 2), below + box.h <= this.h - 2 ? below : Math.max(2, this.box.y - box.h - 3));
  }

  drawDialog(m, game) {
    const w = Math.min(330, this.w - 16), tx = m.face ? 58 : 12, lines = this.wrap(m.pages[m.i], w - tx - 14), h = Math.max(66, 26 + lines.length * 13), x = Math.round((this.w - w) / 2), y = this.h - h - 8;
    this.panel(x, y, w, h);
    if (m.name) { const nw = this.width(m.name) + 14; this.rect(x + 8, y - 9, nw, 13, INK); this.rect(x + 9, y - 8, nw - 2, 11, BROWN); this.text(m.name, x + 15, y - 6, GOLD); }
    if (m.face) { this.rect(x + 9, y + 10, 44, 44, INK); this.rect(x + 10, y + 11, 42, 42, '#53858a'); this.rect(x + 12, y + 13, 38, 38, INK); this.sprite(`face/${m.face}`, x + 12, y + 13); }
    let left = Math.floor(m.n);
    lines.forEach((l, i) => { if (left > 0) this.text(l.slice(0, left), x + tx, y + 10 + i * 13, TEXT, { keep: left >= l.length }); left -= l.length + 1; });
    if (m.n >= m.pages[m.i].length) this.sprite('ui/arrow', x + w - 20, y + h - 16 + (game.settings.shake ? Math.round(Math.sin(this.t * 6)) : 0));
  }

  /** A setting with a button on each side: [<] value [>], or [<] bar [>] 100% for a volume. The zones are what a click tests. */
  drawAdjust(it, v, r, sel) {
    const p = this.mouse(), bw = 14, right = r.x + r.w - 5, y = r.y + 1, level = it.level?.();
    const button = (x, mark, dead) => {
      const hot = !dead && p.x >= x && p.x < x + bw && p.y >= r.y && p.y < r.y + r.h;
      this.rect(x, y, bw, 12, dead ? DIM : BROWN); this.rect(x + 1, y + 1, bw - 2, 10, hot ? GOLD : CREAM);
      this.text(mark, x + bw / 2, r.y + 3, dead ? DIM : BROWN, { align: 'center' }); return { x, w: bw };
    };
    if (level === undefined) {
      const mid = Math.max(20, this.width(v) + 6); r.more = button(right - bw, '>'); r.less = button(right - bw * 2 - mid, '<');
      this.text(v, right - bw - mid / 2, r.y + 3, BROWN, { align: 'center' }); return;
    }
    this.text(v, right, r.y + 3, BROWN, { align: 'right' });
    const x = right - 120; r.less = button(x, '<', level <= 0); r.more = button(x + bw + 62, '>', level >= 1); r.bar = { x: x + bw, w: 62 };
    for (let i = 0; i < 10; i++) { const on = i < Math.round(level * 10); this.rect(x + bw + 2 + i * 6, r.y + 3, 5, 8, BROWN); if (!on) this.rect(x + bw + 3 + i * 6, r.y + 4, 3, 6, sel ? ORANGE : CREAM); else this.rect(x + bw + 3 + i * 6, r.y + 4, 3, 6, RUST); }
  }

  drawMenu(m, game) {
    const g = this.g, rowH = this.rowH(), pad = Math.floor((rowH - 15) / 2), n = m.items.length, val = (it) => (typeof it.right === 'function' ? it.right() : it.right);
    // The panel widens for long rows, and grows to hold the longest note, so nothing is cut or jumps while browsing.
    const rowW = (it) => { const v = val(it); return this.width(it.label) + (it.icon ? (it.wide ? 21 : 15) : 0) + (v === undefined ? 0 : (it.level ? 120 : this.width(v) + (it.adjust ? 34 : 0)) + 10) + 32; };
    const w = Math.min(this.w - 16, Math.max(m.width || 200, this.width(m.title) + 32, ...m.items.map(rowW)));
    const noteOf = (it) => (it.note === undefined ? m.note : it.note + (this.input.usingTouch && it.right !== undefined && !it.info && !it.dim && !it.off ? (m.items[m.armed] === it ? tr(' Tap again to choose.') : tr(' Tap twice to choose.')) : ''));
    const noteLines = (text) => String(text).split('   ').flatMap((part) => this.wrap(part, w - 28)), tall = m.note ? Math.max(2, ...m.items.map((it) => noteLines(noteOf(it)).length)) : 0, noteH = tall ? tall * 12 + 6 : 0;
    const top = game.started ? 4 : this.titleLayout().bottom + 4, show = Math.min(n, Math.max(3, Math.floor((this.h - top - 4 - 34 - noteH) / rowH)));
    m.scroll = clamp(m.scroll, m.sel - show + 1, m.sel); m.scroll = clamp(m.scroll, 0, Math.max(0, n - show));
    m.show = show; const h = 34 + show * rowH + noteH, x = Math.round(m.x ?? (this.w - w) / 2), y = Math.round(clamp(m.y ?? (this.h - h) / 2, top, Math.max(top, this.h - h - 4)));
    this.box = { x, y, w, h };
    if (!m.clear) { g.globalAlpha = 0.45; this.rect(0, 0, this.w, this.h, INK); g.globalAlpha = 1; }
    this.panel(x, y, w, h);
    this.text(m.title, x + w / 2, y + 10, BROWN, { align: 'center' }); this.rect(x + 14, y + 21, w - 28, 1, '#d8b79a');
    m.rows = m.items.map((it, i) => {
      const r = { x: x + 8, y: y + 25 + (i - m.scroll) * rowH, w: w - 16, h: rowH };
      if (i < m.scroll || i >= m.scroll + show) return { x: -99, y: -99, w: 0, h: 0 };
      if (i === m.sel) { this.rect(r.x, r.y, r.w, rowH - 1, ORANGE); this.rect(r.x, r.y, 2, rowH - 1, RUST); }
      const off = it.off || it.dim || it.soft, c = off ? (i === m.sel ? BROWN : DIM) : TEXT; let tx = r.x + 8;
      if (it.icon) { const f = this.frames[it.icon]; this.sprite(it.icon, tx + (it.wide ? 8 : 5) - f.sourceSize.w / 2, r.y + pad + 7 - f.sourceSize.h / 2); tx += it.wide ? 21 : 15; }
      this.text(it.label, tx, r.y + pad + 3, c);
      const v = val(it); if (v !== undefined && !it.adjust) this.text(v, r.x + r.w - 7, r.y + pad + 3, off ? c : BROWN, { align: 'right' });
      if (it.adjust) { const z = { ...r, y: r.y + pad }; this.drawAdjust(it, v, z, i === m.sel); Object.assign(r, { less: z.less, more: z.more, bar: z.bar }); }
      return r;
    });
    if (n > show) { const bh = show * rowH; this.rect(x + w - 8, y + 25, 2, bh, '#d8b79a'); this.rect(x + w - 8, y + 25 + (bh * m.scroll) / n, 2, (bh * show) / n, RUST); }
    if (m.note) noteLines(m.items[m.sel] ? noteOf(m.items[m.sel]) : m.note).forEach((l, i) => this.text(l, x + w / 2, y + h - noteH - 2 + i * 12, DIM, { align: 'center' }));
    if (m.back) this.cross(m, x + w, y);
  }

  drawMap(m, game) {
    const g = this.g, s = game.state, size = Math.min(this.h - 34, 256), pw = size + 14, x = Math.round((this.w - pw) / 2), y = Math.round((this.h - size - 14) / 2) - 4, k = size / W, bx = x + 7, by = y + 7;
    m.box = { x: bx, y: by, k };
    g.globalAlpha = 0.6; this.rect(0, 0, this.w, this.h, INK); g.globalAlpha = 1;
    this.panel(x, y, pw, size + 14, '#4fa5bd');
    g.imageSmoothingEnabled = true; g.drawImage(game.mapImage, 0, 0, W, H, bx, by, size, size);
    // Fog of war: unexplored cells are parchment, with soft edges.
    if (!this.fogCv) { this.fogCv = document.createElement('canvas'); this.fogCv.width = this.fogCv.height = CELLS; }
    const fg = this.fogCv.getContext('2d'), im = fg.createImageData(CELLS, CELLS), ex = game.explored || decodeExplored(s.explored);
    for (let i = 0; i < ex.length; i++) { im.data[i * 4] = 214; im.data[i * 4 + 1] = 176; im.data[i * 4 + 2] = 138; im.data[i * 4 + 3] = ex[i] ? 0 : 246; }
    fg.putImageData(im, 0, 0); g.drawImage(this.fogCv, bx, by, size, size); g.imageSmoothingEnabled = false;
    const at = (q) => [Math.round(bx + (q.x + 0.5) * k), Math.round(by + (q.y + 0.5) * k)], seen = (q) => ex[(Math.floor(q.y / 4)) * CELLS + Math.floor(q.x / 4)];
    if (s.bought.chart) for (const c of game.world.chests) if (!s.chests.includes(c.id) && (s.won || c.id < game.world.main.chests)) { const [a, b] = at(c); this.rect(a - 2, b - 1, 4, 3, INK); this.rect(a - 1, b, 2, 1, GOLD); }
    if (s.met.includes('elder')) for (const q of game.world.shrines) {
      if ((q.id === 'ash' && s.embers.length < 4) || (q.id === 'tide' && !s.won)) continue;
      const [a, b] = at(q), done = beaten(s, q.id);
      this.rect(a - 4, b - 4, 9, 9, INK); this.rect(a - 3, b - 3, 7, 7, done ? '#7fb069' : RED); if (!game.settings.flash || this.t % 1 < 0.6 || done) this.rect(a - 1, b - 1, 3, 3, CREAM);
    }
    for (const f of game.world.fires) {
      const lit = s.fires.includes(f.id); if (!lit && (!seen(f) || (f.id >= game.world.main.fires && !s.won))) continue;
      const [a, b] = at(f); if (lit) this.sprite(`p/fire/${2 + (Math.floor(this.t * 8 + f.id) % 3)}`, a - 4, b - 8); else { this.rect(a - 2, b - 2, 4, 4, INK); this.rect(a - 1, b - 1, 2, 2, '#8d977f'); }
    }
    if (s.met.includes('tip:fish')) game.world.spots.forEach((q, i) => { if (!seen(q) || !castable(s, i)) return; const [a, b] = at(q); this.rect(a - 2, b - 1, 4, 3, INK); this.rect(a - 1, b, 2, 1, '#9fe8f5'); });
    const [px, py] = at({ x: s.x / 16 - 0.5, y: s.y / 16 - 0.5 }); this.rect(px - 3, py - 3, 6, 6, INK); this.rect(px - 2, py - 2, 4, 4, !game.settings.flash || this.t % 0.6 < 0.3 ? '#ffffff' : GOLD);
    let label = tr('Island of Hearthvale');
    if (m.travel && m.list) { const f = m.list[clamp(m.sel, 0, m.list.length - 1)], [a, b] = at(f); g.lineWidth = 1; g.strokeStyle = INK; g.strokeRect(a - 7.5, b - 11.5, 15, 16); g.strokeRect(a - 5.5, b - 9.5, 11, 12); g.strokeStyle = GOLD; g.strokeRect(a - 6.5, b - 10.5, 13, 14); label = tr`Travel to: ${tr(f.name)}`; }
    const lw = this.width(label) + 16; this.rect(this.w / 2 - lw / 2, y - 5, lw, 13, INK); this.rect(this.w / 2 - lw / 2 + 1, y - 4, lw - 2, 11, BROWN); this.text(label, this.w / 2, y - 2, GOLD, { align: 'center' });
    // Only explored cells that hold land count, so open sea never inflates the figure.
    const foot = m.travel ? this.input.say(tr('Arrows: choose   E: travel   Esc: back'), tr('D-pad: choose   Y: travel   B: back'), tr('Tap a fire, then tap it again to travel')) : tr`Explored ${game.found()}%    Chests ${s.chests.length}/${s.won ? game.world.chests.length : game.world.main.chests}    ${this.input.say(tr('Tab: close'), tr('B: close'), tr('Tap: close'))}`, fw = this.width(foot) + 14;
    this.plate(Math.round((this.w - fw) / 2), y + size + 15, fw, 13); this.text(foot, this.w / 2, y + size + 17, CREAM, { align: 'center', shadow: INK }); this.cross(m, x + pw, y);
  }
}
