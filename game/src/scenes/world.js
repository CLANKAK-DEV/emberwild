// The world scene: streams the island around the camera, runs the simulation and connects every system.
import Phaser from '../../vendor/phaser.esm.min.js';
import { W, H, T, B, P as PR, PROPS, BIOME_NAMES, idx, inside } from '../rules/worldgen.js';
import { boxFree } from '../rules/motion.js';
import { hash2, rand2 } from '../rules/rng.js';
import { COLD, DECO, propOffset } from '../rules/dress.js';
import { Critters } from '../critters.js';
import { Angler } from '../angler.js';
import { castable, FISH, fishFor, held, spotLeft } from '../rules/fish.js';
import { cookFish, MEALS, tickMeal } from '../rules/meals.js';
import { LANGS, tr } from '../lang.js';
import { pickText, saveText } from '../files.js';
import { beaten, BOSSES, CELLS, EMBERS, FILE_MAX, QUESTS, REMATCH_MAX, decodeExplored, die, encodeExplored, gainXp, goalCount, goalsFor, heal, maxHp, maxPotions, newGame, newGoals, offerEasy, parseSave, questCount, questEvent, questState, readFile, rematchCoins, rematchLevel, canRematch, showTime, startQuest, winRematch, writeFile } from '../rules/state.js';
import { CHUNK, SIZE, paintMap } from '../terrain.js';
import { Fx } from '../fx.js';
import { Player } from '../player.js';
import { Foe } from '../foes.js';
import { Boss } from '../bosses.js';
import { Sky } from '../sky.js';
import { mealText, TALK, INTRO, ENDING, CREDITS, LETTERS, objective } from '../content.js';

const SAVE = 'emberwild.save', KEEP = 48, NC = W / CHUNK, FILL = Phaser.TintModes.FILL, MUL = Phaser.TintModes.MULTIPLY;
const TRACK = { [B.MEADOW]: 'meadow', [B.FOREST]: 'forest', [B.SNOW]: 'snow', [B.DESERT]: 'desert', [B.SWAMP]: 'swamp', [B.ASH]: 'ash', [B.COAST]: 'title' };
const SHORE = 'z:' + BIOME_NAMES[B.COAST].slice(0, 18); // in state.met once the hero has been there
const DISC = { red: [226, 56, 77], dark: [20, 27, 27], charge: [126, 72, 214] };
const tileXY = (q) => ({ x: q.x * 16 + 8, y: q.y * 16 + 8 });

export class World extends Phaser.Scene {
  constructor(deps) {
    super('world'); this.deps = deps; Object.assign(this, deps); this.zoom = deps.size.zoom;
    this.grid = { solid: this.world.solid, w: W, h: H }; this.enemies = []; this.shots = []; this.tokens = 0; this.time0 = 0; this.trauma = 0; this.stop = 0; this.started = false; this.jobs = []; this.regrow = []; this.oreHp = new Map();
    this.chunks = new Map(); this.pool = []; this.discs = []; this.boss = null; this.prompt = null; this.hint = null; this.calm = false; this.view = { x: 0, y: 0, w: 480, h: 270 };
  }

  // --- set-up -----------------------------------------------------------------------------------------------------
  create() {
    Object.assign(this, this.deps); // Phaser injects its own input and sound; the game uses its own
    const w = this.world, S = w.solid;
    this.textures.addAtlasJSONHash('a', this.atlas, this.atlasData);
    this.shotWall = { solid: new Uint8Array(W * H), w: W, h: H }; this.flyGrid = { solid: new Uint8Array(W * H), w: W, h: H };
    for (let i = 0; i < W * H; i++) { const t = w.terrain[i], wet = t === T.WATER || t === T.DEEP || t === T.LAVA; this.shotWall.solid[i] = S[i] && !wet ? 1 : 0; this.flyGrid.solid[i] = t === T.CLIFF ? 1 : 0; }
    for (const h of w.houses) for (let y = h.y; y < h.y + h.h; y++) for (let x = h.x; x < h.x + h.w; x++) this.flyGrid.solid[idx(x, y)] = 1;
    this.mapImage = paintMap(w);
    this.scenery = new Map(); // landmark pieces, by the chunk their foot stands in
    this.built = new Set(); for (const m of w.landmarks) for (let y = m.y; y < m.y + m.h; y++) for (let x = m.x; x < m.x + m.w; x++) this.built.add(idx(x, y));
    for (const m of w.landmarks) for (const q of m.pieces) { const k = ((q.ty / CHUNK) | 0) * NC + ((q.tx / CHUNK) | 0); if (!this.scenery.has(k)) this.scenery.set(k, []); this.scenery.get(k).push(q); }
    const land = new Uint8Array(CELLS * CELLS); for (let i = 0; i < W * H; i++) if (w.reach[i] && w.biome[i] !== B.COAST) land[(((i / W) | 0) >> 2) * CELLS + ((i % W) >> 2)] = 1;
    this.land = land; this.landCells = land.reduce((a, b) => a + b, 0);
    this.state = newGame(w); this.explored = decodeExplored(''); this.saved = this.readSave();
    // Phaser sorts with its own merge sort. The browser's sort is stable too, and far quicker on a list that is almost in order.
    const list = this.children; list.depthSort = () => { if (!list.sortChildrenFlag) return; list.list.sort((a, b) => a._depth - b._depth); list.sortChildrenFlag = false; };
    this.camera = this.cameras.main.setOrigin(0, 0);
    this.fx = new Fx(this); this.player = new Player(this); this.angler = new Angler(this); this.sky = new Sky(this); this.critters = new Critters(this); this.fixtures(); this.fit(this.size);

    this.worker = new Worker(new URL(import.meta.painter || '../ground.worker.js', import.meta.url), { type: 'module' });
    const broken = (e) => { console.error('Ground painter failed:', e); if (this.onReady) this.onFail(new Error(tr`The ground could not be painted. ${e}`)); };
    this.worker.onerror = (e) => broken(e.message || 'The painter did not load.');
    this.worker.onmessage = ({ data }) => (data.error && data.cx === undefined ? broken(data.error) : this.addChunk(data));
    this.worker.postMessage({ seed: w.seed }); this.painting = 0;
    // The plain map, enlarged, lies under the painted ground: if the painter falls behind, there is colour instead of a hole.
    if (this.textures.exists('under')) this.textures.remove('under'); this.textures.addCanvas('under', this.mapImage); this.add.image(0, 0, 'under').setOrigin(0).setScale(16).setDepth(-1001);
    this.cam = { x: 128 * 16, y: 126 * 16 }; this.ui.fade = 1; this.ui.fadeTo = 1; this.toTitle(true);
  }
  fit(size) {
    this.size = size; this.zoom = size.zoom; if (!this.camera) return;
    this.camera.setSize(size.w, size.h).setZoom(size.zoom); this.view.w = size.w / size.zoom; this.view.h = size.h / size.zoom;
    this.ui.resize(size.w, size.h, size.zoom, size.dpr); this.sky.resize();
  }

  // --- sprites ----------------------------------------------------------------------------------------------------
  take(name) { const s = this.pool.pop() || this.add.image(0, 0, 'a', name); s.tc = undefined; s.setVisible(true).setAlpha(1).setScale(1).setRotation(0).setFlipX(false).setFlipY(false); this.tint(s, 0xffffff, MUL); this.frame(s, name); return s.setOrigin(0.5); }
  give(s) { if (!s) return; s.setVisible(false); (s.disc ? this.discs : this.pool).push(s); }
  frame(s, name) { if (s.fname !== name) { s.fname = name; s.setFrame(name); } }
  tint(s, c, mode) { if (s.tc !== c || s.tm !== mode) { s.tc = c; s.tm = mode; s.setTint(c).setTintMode(mode); } }
  tintFlash(s, on, c = 0xffffff) { this.tint(s, on ? 0xffffff : c, on ? FILL : MUL); }
  /** Moves a sprite to the nearest screen pixel, so art stays crisp while motion stays smooth. */
  place(s, x, y, depth) {
    const z = this.zoom; s.x = Math.round(x * z) / z; s.y = Math.round(y * z) / z;
    if (s.displayOriginX % 1 || s.displayOriginY % 1) s.setDisplayOrigin(Math.round(s.displayOriginX), Math.round(s.displayOriginY));
    if (s.depth !== depth) s.setDepth(depth);
  }
  discKey(r, color, ring) {
    const key = `disc:${color}:${r}:${ring}`; if (this.textures.exists(key)) return key;
    const c = document.createElement('canvas'), n = r * 2; c.width = c.height = n; const g = c.getContext('2d'), im = g.createImageData(n, n), [R, G, Bl] = DISC[color];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const d = Math.hypot(x - r + 0.5, y - r + 0.5); if (d > r) continue; const i = (y * n + x) * 4; im.data[i] = R; im.data[i + 1] = G; im.data[i + 2] = Bl; im.data[i + 3] = ring ? (d > r - 1.4 ? 255 : (x + y) % 2 ? 90 : 40) : color === 'dark' ? 255 : 110; }
    g.putImageData(im, 0, 0); this.textures.addCanvas(key, c); return key;
  }
  takeDisc(r, color, ring) { const s = this.discs.pop() || this.add.image(0, 0, this.discKey(r, color, ring)); s.disc = true; s.dkey = null; s.setVisible(true).setAlpha(1).setScale(1); this.setDisc(s, r, color, ring); return s; }
  setDisc(s, r, color, ring) { const k = this.discKey(r, color, ring); if (s.dkey !== k) { s.dkey = k; s.setTexture(k).setOrigin(0.5); } }

  /** Buildings, fires, chests and people exist for the whole session. */
  fixtures() {
    const w = this.world, put = (f, x, y, oy = 1, depth = y) => { const s = this.add.image(0, 0, 'a', f).setOrigin(0.5, oy); this.place(s, x, y, depth); return s; };
    for (const h of w.houses) put(`house/${h.kind}`, (h.x + h.w / 2) * 16, (h.y + h.h) * 16);
    this.flags = [];
    for (const d of w.decor) { const s = put(d.s, (d.x + d.w / 2) * 16, (d.y + d.h) * 16); if (d.s.startsWith('flag')) this.flags.push(s); }
    for (const q of w.shrines) put('mandala/0', q.x * 16 + 8, q.y * 16 + 8, 0.5, -850).setAlpha(0.8);
    this.fires = w.fires.map((f) => { const p = tileXY(f), n = f.id === 0 ? 5 : 3; return { ...p, id: f.id, base: put(f.id === 0 ? 'hearth/0' : 'camp/0', p.x, p.y + 12, 1, p.y), flames: Array.from({ length: n }, (_, i) => put('p/fire/2', p.x + (i - (n - 1) / 2) * 4, p.y + 4 - (i % 2) * 3, 1, p.y + 1 + (i % 2))) }; });
    this.chestSpr = w.chests.map((c) => put(c.rich ? 'bigchest/0' : 'chest/0', c.x * 16 + 8, c.y * 16 + 16));
    this.folk = w.npcs.map((q) => ({ ...q, ...tileXY(q), dir: 0, sh: put('shadow', q.x * 16 + 8, q.y * 16 + 14, 0.5, -700).setAlpha(0.35), s: put(`npc/${q.id}/0/0`, q.x * 16 + 8, q.y * 16 + 15), mark: put('ui/talk/0', q.x * 16 + 8, q.y * 16 - 2, 1, 4500) }));
    this.bottles = w.bottles.map((q, i) => ({ ...tileXY(q), i, s: put('coast/bottle', q.x * 16 + 8, q.y * 16 + 13) }));
    this.shoals = w.spots.map((q) => ({ x: (q.x + q.dx * 2) * 16 + 8, y: (q.y + q.dy * 2) * 16 + 8, s: [0, 1, 2].map((k) => put(k ? 'fish/shade' : 'fish/ring/0', q.x * 16, q.y * 16, 0.5, -895)) }));
    this.cat = { ...tileXY(w.cat), s: put('cat/0', w.cat.x * 16 + 8, w.cat.y * 16 + 14) };
    this.pierSpr = w.pierTiles.map((i, k) => put(`coast/jam/${k}`, (i % W) * 16 + 8, ((i / W) | 0) * 16 + 17));
    this.gateSpr = w.gateTiles.map((i) => put('spire/1', (i % W) * 16 + 8, ((i / W) | 0) * 16 + 16));
  }
  refresh() {
    const s = this.state, w = this.world; s.chests && this.chestSpr.forEach((c, i) => c.setFrame(`${w.chests[i].rich ? 'bigchest' : 'chest'}/${s.chests.includes(i) ? 1 : 0}`));
    const gate = (tiles, sprites, open) => { for (const i of tiles) w.solid[i] = this.shotWall.solid[i] = this.flyGrid.solid[i] = open ? 0 : 1; for (const g of sprites) g.setVisible(!open); };
    gate(w.gateTiles, this.gateSpr, s.embers.length === 4); gate(w.pierTiles, this.pierSpr, s.won);
    const q = questState(s, 'cat'); this.cat.at = q === 'done' ? { x: 120 * 16, y: 145 * 16 } : this.cat; this.cat.hide = q === 'ready';
  }

  // --- ground and vegetation --------------------------------------------------------------------------------------
  addChunk({ cx, cy, buf, error }) {
    this.painting--; const q = this.chunks.get(cy * NC + cx); if (!q || q.img) return;
    if (error) { console.error('Ground piece failed:', cx, cy, error); q.bad = true; return; } // the plain ground below stays visible
    const c = document.createElement('canvas'); c.width = c.height = SIZE; c.getContext('2d').putImageData(new ImageData(new Uint8ClampedArray(buf), SIZE, SIZE), 0, 0);
    const key = `g${cx},${cy}`; if (this.textures.exists(key)) this.textures.remove(key); this.textures.addCanvas(key, c); q.key = key; q.img = this.add.image(cx * SIZE, cy * SIZE, key).setOrigin(0).setDepth(-1000);
  }
  stream() {
    const v = this.view, x0 = Math.floor((v.x - 40) / SIZE), x1 = Math.floor((v.x + v.w + 40) / SIZE), y0 = Math.floor((v.y - 24) / SIZE), y1 = Math.floor((v.y + v.h + 64) / SIZE); let missing = 0, built = 0;
    // One spare chunk all round, and a second one on the side the hero is heading for.
    const P = this.player, l = P.vx < -20 ? 2 : 1, r = P.vx > 20 ? 2 : 1, u = P.vy < -20 ? 2 : 1, d = P.vy > 20 ? 2 : 1;
    for (let y = y0 - u; y <= y1 + d; y++) for (let x = x0 - l; x <= x1 + r; x++) {
      if (x < 0 || y < 0 || x >= NC || y >= NC) continue;
      const k = y * NC + x, on = x >= x0 && x <= x1 && y >= y0 && y <= y1; let q = this.chunks.get(k);
      if (!q) { q = { cx: x, cy: y, img: null, props: null, asked: false }; this.chunks.set(k, q); }
      q.used = this.time0; q.on = on;
      if (on) { if (!q.img && !q.bad) missing++; if (!q.props && (built++ < 1 || this.loading)) this.grow(q); }
    }
    for (const q of this.chunks.values()) if (q.used !== this.time0) { q.on = false; if (q.props) this.shed(q); if (!q.asked) this.chunks.delete(q.cy * NC + q.cx); }
    // Few requests at a time, nearest first, so what the player is about to see never waits behind what they may not.
    while (this.painting < 3) {
      let best = null, near = Infinity;
      for (const q of this.chunks.values()) if (!q.asked && q.used === this.time0) { const m = (q.on ? 0 : 1e6) + Math.hypot((q.cx + 0.5) * SIZE - P.x, (q.cy + 0.5) * SIZE - P.y); if (m < near) { near = m; best = q; } }
      if (!best) break;
      best.asked = true; this.painting++; this.worker.postMessage({ cx: best.cx, cy: best.cy });
    }
    if (this.chunks.size > KEEP) { let old = null; for (const q of this.chunks.values()) if (q.img && q.used !== this.time0 && (!old || q.used < old.used)) old = q; if (old) { old.img.destroy(); this.textures.remove(old.key); this.chunks.delete(old.cy * NC + old.cx); } }
    return missing;
  }
  propSprite(i, x, y) {
    const w = this.world, p = PROPS[w.prop[i]].id, b = w.biome[i], h = hash2(x, y, 31), n = (k) => h % k, r = (h >>> 8) % 100; let f, flat = false, tall = false, ani = null, glow = false;
    switch (p) {
      case 'tree': f = r < 34 ? 'tree/2' : r > 95 && b === B.MEADOW ? 'tree/3' : `tree/${n(2)}`; tall = true; break;
      case 'pine': f = `pine/${r < 80 ? 0 : 1}`; tall = true; break;
      case 'snowpine': f = r < 20 ? 'snowpine/3' : `snowpine/${n(3)}`; tall = true; break;
      case 'palm': f = `palm/${n(2)}`; tall = true; break;
      case 'cactus': f = `cactus/${n(4)}`; tall = n(4) < 2; break;
      case 'deadtree': f = 'deadtree/0'; tall = true; break;
      case 'rock': f = b === B.ASH ? (r < 24 ? 'spire/0' : r < 50 ? 'spire/1' : `deco/obsidian/${n(2)}`) : b === B.SNOW && r < 70 ? `deco/snowrock/${n(4)}` : b === B.SWAMP && r < 45 ? 'deco/bluerock/0' : `rock/${n(3) + (b === B.DESERT || w.terrain[i] === T.SAND ? 3 : 0)}`; tall = f.startsWith('spire'); break;
      case 'bush': f = `bush/${n(4)}`; break;
      case 'flower': if (r < 24) { f = 'daisy/0'; ani = 'daisy'; } else f = r < 40 ? 'tuft/3' : r < 78 ? `flower/${n(3)}` : 'flower/3'; flat = r < 40; break;
      case 'reed': f = `tuft/${n(3)}`; flat = true; break;
      case 'stump': f = `stump/${n(2)}`; break;
      case 'grass': f = `grass/${n(5)}`; break;
      case 'ore': f = `ore/${n(2) + (b === B.DESERT ? 2 : b === B.SNOW ? 4 : b === B.ASH ? 6 : 0)}`; break;
      case 'glowcap': f = 'glowcap/0'; glow = COLD; break;
      case 'crystal': f = `crystal/${n(2)}`; glow = r < 60 && COLD; break;
      case 'pot': f = `pot/${n(2)}`; break;
      case 'ruin': f = `ruin/${r < 45 ? n(2) : 2 + n(2)}`; tall = r < 45; break;
      case 'bones': f = `bones/${n(2)}`; flat = true; break;
      default: return null;
    }
    const [ox, oy] = propOffset(w.prop[i], x, y), s = this.take(f).setOrigin(0.5, 1), px = x * 16 + 8 + ox, py = y * 16 + 16 + oy; this.place(s, px, py, flat ? -800 : py - 1);
    return { s, i, x: px, y: py, tall, ani, glow };
  }
  /** Small plants, stones and lily pads that never block. */
  decoSprite(d, x, y) {
    const h = hash2(x, y, 57), reach = d.water ? 3 : 5, px = x * 16 + 8 + (h % (reach * 2 + 1)) - reach, py = y * 16 + 14 + ((h >>> 8) % 5) - 2;
    const s = this.take(d.f).setOrigin(0.5, 1); this.place(s, px, py, d.water ? -890 : d.flat ? -800 : py - 1); if (h & 4096 && !d.ani) s.setFlipX(true);
    return { s, i: -1, x: px, y: py, ani: d.ani, glow: d.glow, off: h % 9 };
  }
  pieceSprite(q) {
    const s = this.take(q.f).setOrigin(0.5, 1); this.place(s, q.x, q.y, q.flat ? -850 : q.y - 1);
    return { s, i: -1, x: q.x, y: q.y, tall: !q.flat && s.height > 24, glow: q.glow };
  }
  grow(q) {
    const w = this.world, out = [];
    for (let y = q.cy * CHUNK; y < (q.cy + 1) * CHUNK; y++) for (let x = q.cx * CHUNK; x < (q.cx + 1) * CHUNK; x++) {
      const i = idx(x, y), t = w.terrain[i], r = rand2(x, y, 44);
      if (w.prop[i]) { const o = this.propSprite(i, x, y); if (o) out.push(o); }
      else if (w.deco[i]) out.push(this.decoSprite(DECO[w.deco[i]], x, y));
      else if ((t === T.GRASS || t === T.FOREST || t === T.SWAMP) && r < 0.03 && !w.solid[i] && !w.mark[i] && !this.built.has(i)) { const s = this.take(`tuft/${hash2(x, y, 2) % (t === T.SWAMP ? 3 : 6)}`).setOrigin(0.5, 1); this.place(s, x * 16 + 8, y * 16 + 15, -801); out.push({ s, i: -1 }); }
      else if ((t === T.WATER || t === T.MURK) && r < 0.11) {
        let ok = true; for (let dy = -1; ok && dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (!inside(x + dx, y + dy) || w.terrain[idx(x + dx, y + dy)] !== t) { ok = false; break; }
        if (ok) { const n = t === T.WATER ? 'ripple' : 'ripplep', s = this.take(`${n}/0`).setOrigin(0); this.place(s, x * 16, y * 16, -900); out.push({ s, i: -1, ani: n, off: hash2(x, y, 9) % 9 }); }
      }
    }
    for (const p of this.scenery.get(q.cy * NC + q.cx) || []) out.push(this.pieceSprite(p));
    q.props = out;
  }
  shed(q) { for (const o of q.props) this.give(o.s); q.props = null; }
  dropProp(i) { const q = this.chunks.get(((((i / W) | 0) / CHUNK) | 0) * NC + (((i % W) / CHUNK) | 0)); if (!q?.props) return; const k = q.props.findIndex((o) => o.i === i); if (k >= 0) { this.give(q.props[k].s); q.props.splice(k, 1); } }
  animateProps(dt) {
    const f = Math.floor(this.time0 * 5), P = this.player; this.glows = [];
    for (const q of this.chunks.values()) if (q.on && q.props) for (const o of q.props) {
      if (o.ani) this.frame(o.s, `${o.ani}/${Math.floor((f + (o.off || 0)) / (o.ani === 'daisy' ? 1 : 2)) % 4}`);
      if (o.glow) this.glows.push(o);
      if (o.tall) { const hid = this.started && Math.abs(P.x - o.x) < o.s.width / 2 && P.y < o.y - 3 && P.y > o.y - o.s.height + 2, a = o.s.alpha + ((hid ? 0.42 : 1) - o.s.alpha) * Math.min(1, dt * 9); if (Math.abs(a - o.s.alpha) > 0.004) o.s.setAlpha(a > 0.99 ? 1 : a); }
    }
  }
  solidAt(x, y) { const tx = x >> 4, ty = y >> 4; return !inside(tx, ty) || this.world.solid[idx(tx, ty)] === 1; }
  terrainAt(x, y) { const tx = x >> 4, ty = y >> 4; return inside(tx, ty) ? this.world.terrain[idx(tx, ty)] : T.DEEP; }
  safeAt(x, y) { return Math.hypot(x / 16 - 128, y / 16 - 128) < 21 || this.fires.some((f) => this.state.fires.includes(f.id) && Math.hypot(f.x - x, f.y - y) < 88); }

  cutArea(ox, oy, reach, inArc, seen) {
    const w = this.world, r = reach + 8;
    for (let ty = (oy - r) >> 4; ty <= (oy + r) >> 4; ty++) for (let tx = (ox - r) >> 4; tx <= (ox + r) >> 4; tx++) {
      if (!inside(tx, ty)) continue; const i = idx(tx, ty), p = PROPS[w.prop[i]]; if (!p?.cut || seen.has(i) || !inArc(tx * 16 + 8, ty * 16 + 8, 6)) continue;
      seen.add(i); this.breakProp(i, p.id, tx * 16 + 8, ty * 16 + 10);
    }
  }
  breakProp(i, id, x, y) {
    const w = this.world, fx = this.fx;
    if (id === 'ore') { const n = (this.oreHp.get(i) ?? 3) - 1; this.oreHp.set(i, n); fx.burst('stone', x, y, 4, { speed: 70 }); this.sound.play('stone', { vol: 0.8 }); this.shake(0.12); if (n > 0) return; fx.drop('ore', x, y, 1 + (Math.random() < 0.45 ? 1 : 0)); this.oreHp.delete(i); }
    else if (id === 'pot') { fx.burst('vase', x, y, 6, { speed: 80 }); this.sound.play('stone', { vol: 0.6, rate: 1.3 }); if (Math.random() < 0.6) fx.drop('coin', x, y, 1 + Math.floor(Math.random() * 3)); if (Math.random() < 0.25) fx.drop('heart', x, y); }
    else if (id === 'glowcap') { fx.burst('spark', x, y - 4, 6, { speed: 50, g: 60, life: 0.8 }); this.sound.play('magic', { vol: 0.5, rate: 1.4 }); fx.drop('petal', x, y); }
    else { fx.burst(id === 'grass' ? 'grass' : 'leaf', x, y - 4, id === 'grass' ? 3 : 6, { speed: 60, g: 120 }); this.sound.play('cut', { vol: 0.45, vary: 0.15 }); if (Math.random() < (id === 'grass' ? 0.1 : 0.22)) fx.drop('coin', x, y); if (Math.random() < 0.06) fx.drop('heart', x, y); }
    this.regrow.push({ i, p: w.prop[i], solid: w.solid[i], t: this.time0 + (id === 'ore' ? 420 : id === 'glowcap' ? 300 : 160) }); w.prop[i] = 0; w.solid[i] = 0; this.shotWall.solid[i] = 0; this.dropProp(i);
  }
  /** Puts back everything that was cut, broken or mined, for a new session. */
  restoreAll() {
    for (const q of this.regrow) { this.world.prop[q.i] = q.p; this.world.solid[q.i] = this.shotWall.solid[q.i] = q.solid; }
    this.regrow = []; this.oreHp.clear(); this.hint = null; for (const q of this.chunks.values()) if (q.props) this.shed(q);
  }
  growBack() {
    this.regrow = this.regrow.filter((q) => {
      const x = q.i % W, y = (q.i / W) | 0; if (q.t > this.time0 || Math.hypot(x * 16 - this.player.x, y * 16 - this.player.y) < 420) return true;
      const c = this.chunks.get(((y / CHUNK) | 0) * NC + ((x / CHUNK) | 0)); if (c?.props) return true; // never pops back into view
      this.world.prop[q.i] = q.p; this.world.solid[q.i] = this.shotWall.solid[q.i] = q.solid; return false;
    });
  }

  // --- flow -------------------------------------------------------------------------------------------------------
  readSave() { try { const t = localStorage.getItem(SAVE); return t && parseSave(t, this.world); } catch { return null; } }
  save() {
    if (!this.started || this.player.dead) return;
    this.state.explored = encodeExplored(this.explored);
    try { localStorage.setItem(SAVE, JSON.stringify(this.state)); } catch (e) { if (!this.warned) { this.warned = true; this.ui.toast(tr('Saving is blocked by the browser')); } console.warn('Save failed:', e); }
  }
  /** Adds the falls to the stored save at once, and nothing else: a player who quits on the death menu has still fallen. */
  saveFalls() { const old = this.readSave(); if (old) try { localStorage.setItem(SAVE, JSON.stringify({ ...old, falls: this.state.falls })); } catch { /* save() reports it */ } }
  saveSettings() { try { localStorage.setItem('emberwild.settings', JSON.stringify(this.settings)); } catch { /* private mode */ } }
  onHide() { this.save(); if (this.started && !this.ui.modal && !this.player.dead && !this.loading) this.pauseMenu(); }
  later(t, fn) { this.jobs.push({ t, fn }); }
  /** Fade out, run fn, wait for the ground to be ready, fade in. */
  fadeThrough(fn, done) { if (this.trans) return; this.trans = { fn, done }; this.ui.fadeTo = 1; this.player.frozen = true; }
  clearField() { this.angler.stop(); for (const e of this.enemies) e.remove(); this.enemies = []; this.tokens = 0; for (const q of this.shots) this.give(q.s); this.shots = []; this.critters.clear(); this.fx.clear(); this.jobs = []; this.ending = false; this.ui.banner = null; for (const c of this.world.camps) c.live = false; if (this.boss) { this.boss.remove(); this.boss = null; } this.recall = null; this.hush = 0; }
  toTitle(first = false) {
    const go = () => { this.save(); this.clearField(); this.started = false; this.saved = this.readSave(); this.state = newGame(this.world); this.refresh(); this.ui.toasts = []; this.ui.banner = null; this.titleMenu(); this.cam = { x: 128 * 16, y: 126 * 16 }; };
    if (first) { go(); this.trans = { ready: true }; } else this.fadeThrough(go);
  }
  titleMenu() {
    const ui = this.ui, s = this.saved, items = [];
    if (s) items.push({ label: tr('Continue'), right: tr`Level ${s.level}`, pick: () => this.begin(s) });
    items.push({ label: tr('New Game'), pick: () => (s ? ui.menu({ title: tr('Start over?'), clear: true, note: tr('Your saved adventure will be replaced.'), y: ui.h * 0.5, items: [{ label: tr('No, go back'), pick: () => this.titleMenu() }, { label: tr('Yes, start a new game'), pick: () => this.begin(newGame(this.world), true) }], back: () => this.titleMenu() }) : this.begin(newGame(this.world), true)) });
    items.push({ label: tr('Save files'), pick: () => this.filesMenu(() => this.titleMenu()) }, { label: tr('Settings'), pick: () => this.settingsMenu(() => this.titleMenu()) }, { label: tr('Controls'), pick: () => this.controls(() => this.titleMenu()) }, { label: tr('Credits'), pick: () => ui.dialog(null, tr('Credits'), [tr(CREDITS), tr('Thank you for playing.')], () => this.titleMenu()) });
    ui.menu({ title: tr('An ember still burns'), width: 170, clear: true, y: ui.h * 0.47, items });
  }
  begin(state, fresh = false) {
    if (this.trans) return; // still loading: keep the menu open
    this.ui.close();
    this.fadeThrough(() => {
      this.clearField(); this.restoreAll(); this.state = state; this.explored = decodeExplored(state.explored); this.started = true; this.ending = false; this.calm = false; for (const c of this.world.camps) c.cool = 0; this.player.reset(); this.player.teleport(...this.standAt(state.x, state.y)); this.snap(); this.refresh(); this.zoneName = null; this.save();
    }, () => { if (fresh) this.ui.dialog('hero', tr('The last ember'), INTRO.map((p) => tr(p)), () => { const say = (...q) => this.hintText(this.input.say(...q), 5); say(tr('W A S D or arrows to move'), tr('Left stick to move'), tr('Slide your left thumb to move')); this.later(6, () => say(tr('Space or click to swing your sword'), tr('A to swing your sword'), tr('Tap the sword to attack'))); this.later(12, () => say(tr('Shift to roll through danger'), tr('B to roll through danger'), tr('Tap the arrows to roll through danger'))); this.later(18, () => say(tr('E to talk and interact'), tr('Y to talk and interact'), tr('A speech button appears near people'))); }); });
  }
  /** An older save may sit where scenery now stands, so step to the nearest open ground. */
  standAt(x, y) {
    const w = this.world, free = (px, py) => boxFree(w.solid, W, H, px, py, 5, 4);
    if (free(x, y)) return [x, y];
    const tx = x >> 4, ty = y >> 4;
    for (let r = 0; r < 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const px = (tx + dx) * 16 + 8, py = (ty + dy) * 16 + 8;
      if (inside(tx + dx, ty + dy) && w.reach[idx(tx + dx, ty + dy)] && free(px, py)) return [px, py];
    }
    return [x, y];
  }
  snap() { this.cam.x = this.player.x; this.cam.y = this.player.y - 8; }
  pauseMenu() {
    const ui = this.ui, s = this.state, quests = Object.keys(QUESTS).filter((id) => ['active', 'ready'].includes(questState(s, id))); this.save();
    const mins = Math.floor(s.playtime / 60);
    ui.menu({ title: tr`Day ${s.day}   ${Math.floor(mins / 60)}h ${mins % 60}m`, note: quests.length ? quests.map((id) => `${tr(QUESTS[id].name)} ${Math.min(questCount(s, id), QUESTS[id].need)}/${QUESTS[id].need}`).join('   ') : tr('The game saves on its own, and at every campfire.'), width: 210,
      items: [{ label: tr('Resume'), pick: () => ui.close() }, { label: tr('Map'), pick: () => ui.map() }, { label: tr('Achievements'), right: `${s.goals.length}/${goalsFor(s).length}`, pick: () => this.goalsMenu(() => this.pauseMenu()) }, { label: tr('Fish book'), right: `${fishFor(s).filter((f) => s.fish[f.id]).length}/${fishFor(s).length}`, pick: () => this.fishBook(() => this.pauseMenu()) }, { label: tr('Save files'), pick: () => this.filesMenu(() => this.pauseMenu()) }, { label: tr('Settings'), pick: () => this.settingsMenu(() => this.pauseMenu()) }, { label: tr('Controls'), pick: () => this.controls(() => this.pauseMenu()) }, { label: tr('Save and quit to title'), pick: () => { ui.close(); this.toTitle(); } }], back: () => ui.close() });
  }
  /** How much of the island has been seen, 0 to 100. */
  found() { return Math.min(100, Math.round((this.explored.reduce((q, v, i) => q + (v & this.land[i]), 0) / this.landCells) * 100)); }
  /** Announces new achievements, but never in the middle of a guardian fight. */
  award() {
    if (this.boss?.awake) return; const won = newGoals(this.state, this.world, this.found()); if (!won.length) return;
    if (won.length > 2) this.ui.toast(tr`${won.length} achievements earned`, 'item/container'); else for (const g of won) this.ui.toast(tr`Achievement: ${tr(g.name)}`, g.icon);
    this.sound.play('success', { vol: 0.6 }); this.save();
  }
  goalsMenu(back) {
    const s = this.state, found = this.found(), goals = goalsFor(s);
    this.ui.menu({ title: tr`Achievements   ${s.goals.length}/${goals.length}`, width: 236, note: ' ', items: [...goals.map((g) => {
      const done = s.goals.includes(g.id), [n, need] = goalCount(g, s, this.world, found);
      return { label: tr(g.name), icon: g.icon, right: done ? tr('Won') : g.id === 'map' ? `${n}%` : `${n}/${need}`, note: tr(g.text), info: true, soft: !done };
    }), { label: tr('Back'), note: tr('Achievements are saved with your adventure.'), pick: back }], back });
  }
  fishBook(back) {
    const s = this.state, list = fishFor(s);
    this.ui.menu({ title: tr`Fish book   ${list.filter((f) => s.fish[f.id]).length}/${list.length}`, width: 236, note: ' ', items: [...list.map((f) => {
      const n = s.fish[f.id], when = f.when === 'night' ? tr('only at night') : f.when ? tr('only by day') : tr('at any time');
      return { label: n ? tr(f.name) : '???', icon: n ? `fish/${f.id}` : 'fish/shade', wide: true, right: n ? `x${n}` : '', note: tr`${tr(BIOME_NAMES[f.land])}, ${when}` + (n ? '   ' + tr`Cooked: ${mealText(f.id)}.` : ''), info: true, soft: !n };
    }), { label: tr('Back'), note: tr('Cast where the water ripples.'), pick: back }], back });
  }
  settingsMenu(back) {
    const st = this.settings, ui = this.ui, vol = (k) => { const setLevel = (v) => { st[k] = Math.round(Math.min(1, Math.max(0, v)) * 10) / 10; this.saveSettings(); }; return { right: () => `${Math.round(st[k] * 100)}%`, level: () => st[k], setLevel, adjust: (d) => setLevel(st[k] + d * 0.1) }; }, sw = (k) => ({ right: () => (st[k] ? tr('On') : tr('Off')), adjust: () => { st[k] = !st[k]; this.saveSettings(); } });
    ui.menu({ title: tr('Settings'), width: 236, clear: !this.started, y: this.started ? undefined : ui.h * 0.47, items: [{ label: tr('Language (Langue)'), right: () => LANGS[st.lang], adjust: () => { st.lang = st.lang === 'fr' ? 'en' : 'fr'; this.saveSettings(); this.onLang(); ui.banner = this.hint = null; ui.toasts = []; const { sel, scroll } = ui.modal; this.settingsMenu(back); Object.assign(ui.modal, { sel, scroll }); } }, { label: tr('Difficulty'), right: () => (st.easy ? tr('Easy') : tr('Normal')), adjust: () => { st.easy = !st.easy; this.saveSettings(); ui.toasts = []; ui.toast(st.easy ? tr('Easy: hits hurt about half as much.') : tr('Normal: hits hurt as much as they should.')); } }, { label: tr('Music'), ...vol('music') }, { label: tr('Sounds'), ...vol('sfx') }, { label: tr('Screen shake'), ...sw('shake') }, { label: tr('Hit flashes'), ...sw('flash') },
      ...(document.fullscreenEnabled ? [{ label: tr('Full screen'), right: () => (document.fullscreenElement ? tr('On') : tr('Off')), adjust: () => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => ui.toast(tr('Full screen is not available'))); } }] : []), { label: tr('Back'), pick: back }], back });
  }
  /** Moves an adventure between devices as a small file. What is loaded is checked like any save, and nothing is replaced without asking. */
  filesMenu(back) {
    const ui = this.ui, place = { width: 236, clear: !this.started, y: this.started ? undefined : ui.h * 0.47 }, mine = this.started ? this.state : this.saved;
    const about = (s) => { const m = Math.floor(s.playtime / 60); return tr`level ${s.level}, day ${s.day}, ${Math.floor(m / 60)}h ${m % 60}m`; };
    const write = () => { this.save(); const f = writeFile(mine); saveText(f.name, f.text); ui.toast(tr('Look in your downloads')); };
    const read = (text) => {
      if (ui.modal !== menu) return;
      const { state, error } = readFile(text, this.world), again = () => this.filesMenu(back);
      if (error) { this.sound.play('cancel', { vol: 0.6 }); ui.menu({ ...place, title: tr('This file does not work'), note: tr(error), items: [{ label: tr('Back'), pick: again }], back: again }); return; }
      ui.menu({ ...place, title: tr('Load this adventure?'), note: `${tr`The file: ${about(state)}.`}   ${mine ? tr`It replaces yours: ${about(mine)}.` : tr('You have no adventure here yet.')}`, items: [{ label: tr('No, go back'), pick: again }, { label: tr('Yes, load it'), pick: () => this.begin(state) }], back: again });
    };
    const load = () => { if (navigator.userActivation?.isActive === false) ui.toast(tr('Use a key, the mouse or a finger here')); else pickText(FILE_MAX, read); };
    ui.menu({ ...place, title: tr('Save files'), note: tr('Keep a copy, or move your adventure to another device.'), items: [{ label: tr('Save to a file'), real: true, off: !mine, pick: write }, { label: tr('Load a file'), real: true, pick: load }, { label: tr('Back'), pick: back }], back });
    const menu = ui.modal;
  }
  controls(back) {
    const row = (label, right) => ({ label, right, pick: back });
    const touch = [row(tr('Move'), tr('Left thumb')), row(tr('Sword'), tr('Sword button')), row(tr('Roll'), tr('Arrows button')), row(tr('Talk, open, rest'), tr('Speech button')), row(tr('Tonic'), tr('Bottle button')), row(tr('Fire bolt (desert gift)'), tr('Flame button')), row(tr('Map'), tr('Tap the small map'))];
    this.ui.menu({ title: tr('Controls'), width: 260, clear: !this.started, y: this.started ? undefined : this.ui.h * 0.4, items: this.input.usingTouch ? touch : [row(tr('Move'), tr('WASD / arrows / stick')), row(tr('Sword'), tr('Space / click / A')), row(tr('Roll'), tr('Shift / right click / B')), row(tr('Talk, open, rest'), 'E / Y'), row(tr('Tonic'), 'R / LB'), row(tr('Fire bolt (desert gift)'), 'F / X'), row(tr('Map'), tr('Tab / View')), row(tr('Pause'), tr('Esc / Menu'))], back });
  }
  /** A tip the first time something new happens; remembered in the save. */
  teach(what) {
    const tag = `tip:${what}`, s = this.state; if (this.hint || this.boss?.awake || s.met.includes(tag)) return; s.met.push(tag); // another tip is up, or a guardian fight hides them: wait for the next time
    this.hintText({ shell: tr('Its shell stops blows. Get behind it, or wait until it tips over'), surge: tr('Charged water dries after a moment. In the shallows it spreads wider'), fish: tr('Wait until the float sinks, then pull!'), cook: tr('Sell fish to Tobias, or cook them at a campfire') }[what], 6);
  }
  hintText(text, t = 3) { this.hint = { text, t }; }
  objective() { const s = this.state, q = Object.keys(QUESTS).find((id) => questState(s, id) === 'ready') || Object.keys(QUESTS).find((id) => questState(s, id) === 'active'); return objective(s) + (q ? `\n${tr(QUESTS[q].name)} ${questState(s, q) === 'ready' ? tr('- return!') : `${questCount(s, q)}/${QUESTS[q].need}`}` : ''); }
  target() {
    const s = this.state, w = this.world; if (s.won) return !s.met.includes(SHORE) ? w.pier : s.tide ? null : w.shrines[5]; if (!s.met.includes('elder')) return w.npcs[0]; if (s.king) return w.fires[0]; if (s.embers.length === 4) return w.shrines[4];
    let best = null, bd = 1e9; for (const q of w.shrines) if (EMBERS.includes(q.id) && !s.embers.includes(q.id)) { const d = Math.hypot(q.x * 16 - s.x, q.y * 16 - s.y); if (d < bd) { bd = d; best = q; } } return best;
  }

  levelUp() { const s = this.state; this.ui.title(tr`Level ${s.level}`, s.level % 2 ? tr('One more heart, and a stronger arm') : tr('Your arm grows stronger')); this.sound.play('level'); this.fx.play('aura', 0, -4, { follow: this.player, fps: 9 }); this.fx.play('ringo', 0, -6, { follow: this.player, fps: 9 }); }
  playerDied() {
    this.sound.play('over'); this.sound.music(null); this.shake(0.7);
    const s = this.state, st = this.settings, b = this.boss, offer = !!b?.awake && !b.level && offerEasy(s, b.id, st.easy); this.saveFalls();
    const wake = () => { this.ui.close(); this.fadeThrough(() => {
      const lost = die(s), f = this.world.fires[s.lastFire]; this.clearField(); this.player.reset(); this.player.teleport(f.x * 16 + 8, (f.y + 2) * 16); this.snap(); this.save(); if (lost) this.ui.toast(tr`Lost ${lost} coins`, 'item/coin/0');
      if (offer) this.ui.toast(st.easy ? tr('Easy: hits hurt about half as much.') : tr('You can change the difficulty in Settings.'));
    }); };
    const easier = { label: tr('Kindle it again, on Easy'), pick: () => { st.easy = true; this.saveSettings(); wake(); } };
    this.later(1.5, () => this.ui.menu({ title: tr('The ember flickers...'), width: 200, note: tr`You wake at ${tr(this.world.fires[s.lastFire].name)}. A few coins are lost.` + (offer ? `   ${tr('This one is tough. On Easy, hits hurt about half as much.')}` : ''), items: [{ label: tr('Kindle it again'), pick: wake }, ...(offer ? [easier] : [])] }));
  }
  /** Records the win on the killing blow, so quitting during the collapse never loses it. */
  secure(id) {
    const s = this.state, b = this.boss;
    if (b?.level) { if (b.clean) s.clean = true; b.won = winRematch(s, id, b.level, b.time); this.save(); return; }
    if (beaten(s, id)) return;
    if (id === 'ash') s.king = true; else if (id === 'tide') s.tide = true; else s.embers.push(id);
    if (b?.clean) s.clean = true;
    this.wonLevels = gainXp(s, id === 'ash' || id === 'tide' ? 400 : 60 + 45 * s.embers.length); this.save();
  }
  bossDown(id, at) {
    const s = this.state, P = this.player, D = BOSSES[id]; this.boss = this.recall = null; this.hush = 4; // no rematch offer until the win has been shown
    if (at.level) return this.rematchDown(D, at);
    this.secure(id); heal(s, 999); P.hold('p/fire/3', 2.6); this.sound.play('power'); this.fx.play('ringo', P.x, P.y - 12, { fps: 8 }); this.fx.play('spark', at.x, at.y - 10, { fps: 12 });
    const ups = this.wonLevels; this.wonLevels = 0; this.refresh(); this.save();
    this.ui.title(id === 'ash' ? tr('The Hollow King has fallen') : tr`${tr(D.gift)} won`, id === 'ash' ? tr('The Hearth fire is yours to carry') : id === 'tide' ? tr('The sea lets go of the coast') : tr('A flame joins your ember'));
    this.later(2.8, () => {
      if (ups) this.levelUp(ups);
      this.ui.dialog('hero', id === 'ash' ? tr('The whole flame') : tr(D.gift), id === 'ash' ? [tr('It is warm. After all this, it is only warm.'), tr('Carry it home. The Great Hearth is waiting.')] : [tr(D.giftText), ...(id === 'tide' ? [tr('You can call her back to her court, whenever you like.')] : s.embers.length === 4 ? [tr('Far to the north-east, stone grinds against stone. The gate to the Hollow Throne is open.')] : s.embers.length === 1 ? [tr('You can fight this guardian again at its shrine, whenever you like.')] : [])], () => { this.hush = 1.5; this.save(); });
    });
  }
  /** A beaten guardian can be called back from the middle of its shrine. */
  rematchMenu(q) {
    const s = this.state, ui = this.ui, level = rematchLevel(s, q.id), was = s.again[q.id];
    ui.menu({ title: tr(BOSSES[q.id].name), width: 220, note: `${was ? tr`Rematches won: ${was.n}. Best time at strength ${Math.min(was.n, REMATCH_MAX)}: ${showTime(was.best)}.` : tr('This place remembers the fight. Your foe will be stronger this time.')}   ${tr`Reward: ${rematchCoins(level)} coins.`}`,
      items: [{ label: tr('Fight again'), right: tr`Strength ${level}`, pick: () => { ui.close(); this.rematch(q, level); } }, { label: tr('Leave'), pick: () => ui.close() }], back: () => ui.close() });
  }
  rematch(q, level) {
    this.fadeThrough(() => { this.clearField(); this.recall = q.id; this.boss = new Boss(this, q.id, level); this.player.teleport(...this.standAt(q.x * 16 + 8, q.y * 16 + 88)); this.snap(); });
  }
  /** The win and its coins were recorded on the killing blow; this only shows them. */
  rematchDown(D, at) {
    const P = this.player, { coins, record } = at.won, time = showTime(at.time); heal(this.state, 999); this.sound.play('success'); this.fx.play('ringo', P.x, P.y - 12, { fps: 8 }); this.fx.play('spark', at.x, at.y - 10, { fps: 12 });
    this.ui.title(tr`${tr(D.name)} falls again`, record ? tr`Best time: ${time}` : tr`Time: ${time}`); this.ui.toast(tr`${coins} coins`, 'item/coin/0'); this.refresh(); this.save();
  }
  travel(f) { this.sound.play('magic', { rate: 0.8 }); this.fadeThrough(() => { this.clearField(); this.state.lastFire = f.id; this.player.teleport(f.x * 16 + 8, (f.y + 2) * 16); this.snap(); this.save(); }, () => this.sound.play('ignite', { vol: 0.6 })); }

  // --- interactions -----------------------------------------------------------------------------------------------
  findPrompt() {
    const P = this.player, s = this.state, w = this.world; let best = null, bd = 27;
    const offer = (x, y, text, act, up = 14, extra = 0) => { const d = Math.hypot(P.x - x, P.y - y) - extra; if (d < bd) { bd = d; best = { x, y: y - up, text, act }; } };
    for (const q of this.folk) offer(q.x, q.y, tr('Talk'), () => this.talk(q), 18);
    for (const f of this.fires) if (Math.abs(f.x - P.x) < 50) {
      const lit = s.fires.includes(f.id), n = w.fires[f.id];
      if (f.id === 0 && s.king && !s.won) offer(f.x, f.y, tr('Give back the flame'), () => this.finale(), 24, 8); else if (!lit) offer(f.x, f.y, tr('Kindle'), () => this.kindle(f, n), 20, 6); else offer(f.x, f.y, tr('Rest'), () => this.rest(n), 20, 4);
    }
    w.chests.forEach((c) => { if (!s.chests.includes(c.id) && Math.abs(c.x * 16 - P.x) < 50) offer(c.x * 16 + 8, c.y * 16 + 8, tr('Open'), () => this.openChest(c)); });
    w.spots.forEach((q, i) => { if (castable(s, i)) offer(q.x * 16 + 8, q.y * 16 + 8, tr('Fish'), () => this.angler.start(i), 14); });
    if (!(this.hush > 0)) for (const q of w.shrines) if (canRematch(s, q.id)) offer(q.x * 16 + 8, q.y * 16 + 8, tr('Fight again'), () => this.rematchMenu(q), 14, 8);
    if (questState(s, 'bottles') === 'active') for (const q of this.bottles) if (!s.bottles.includes(q.i)) offer(q.x, q.y, tr('Pick up'), () => this.openBottle(q), 16);
    if (!this.cat.hide) offer(this.cat.at.x, this.cat.at.y, tr('Pet the cat'), () => this.petCat(), 16);
    return best;
  }
  talk(q) { const P = this.player, dx = P.x - q.x, dy = P.y - q.y; q.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 2 : 3) : dy < 0 ? 1 : 0; TALK[q.id](this); }
  kindle(f, n) {
    const s = this.state; s.fires.push(f.id); s.lastFire = f.id; heal(s, 999); this.sound.play('ignite'); this.sound.play('success', { vol: 0.5 }); this.fx.play('boom', f.x, f.y - 4, { fps: 16, tint: 0xffd9a0 }); this.fx.burst('fire', f.x, f.y - 4, 12, { speed: 60, up: 120, g: 90, life: 0.9 }); this.shake(0.25);
    this.ui.title(tr(n.name), tr('Campfire kindled')); const ups = gainXp(s, 12); if (ups) this.levelUp(ups); this.save();
  }
  rest(n, sel = 0) {
    const ui = this.ui, s = this.state, many = s.fires.length > 1; s.lastFire = n.id;
    const sleep = (clock) => { ui.close(); this.fadeThrough(() => { heal(s, 999); if (clock !== undefined) { if (clock < s.clock || s.clock < 0.24) s.day++; s.clock = clock; } this.clearField(); this.save(); }, () => { this.sound.play('heal'); ui.toast(tr('Rested. Progress saved.'), 'p/fire/3'); }); };
    heal(s, 999); this.save();
    ui.menu({ title: tr(n.name), width: 200, sel, note: tr('Your wounds close by the fire. Progress saved.'), items: [{ label: tr('Rest until morning'), pick: () => sleep(0.29) }, { label: tr('Rest until night'), pick: () => sleep(0.82) }, { label: tr('Travel to another fire'), dim: many ? null : tr('Kindle more campfires first'), pick: () => ui.map({ travel: true, sel: Math.max(0, this.world.fires.filter((f) => s.fires.includes(f.id)).findIndex((f) => f.id === n.id)) }) }, { label: tr('Cook a fish'), right: held(s), dim: held(s) ? null : tr('Your basket is empty'), pick: () => this.cookMenu(n) }, { label: tr('Leave'), pick: () => ui.close() }], back: () => ui.close() });
  }
  cookMenu(n) {
    const s = this.state, ui = this.ui, f = this.world.fires[n.id], back = () => this.rest(n, 3);
    ui.menu({ title: tr('Cook a fish'), width: 236, note: ' ', back, items: [...FISH.filter((q) => s.basket[q.id]).map((q) => ({
      label: tr(q.name), icon: `fish/${q.id}`, wide: true, right: `x${s.basket[q.id]}`, note: tr`For ${MEALS[q.id].time / 60} minutes: ${mealText(q.id)}.` + (s.meal ? '   ' + tr('It takes the place of your last meal.') : ''),
      pick: () => {
        if (!cookFish(s, q.id)) return; ui.close(); this.player.hold(`fish/${q.id}`, 1.1); this.sound.play('ignite', { vol: 0.6 }); this.sound.play('heal'); this.fx.burst('fire', f.x * 16 + 8, f.y * 16 + 4, 8, { speed: 30, up: 80, g: 60, life: 0.8 });
        ui.toast(tr`Warm meal: ${tr(q.name)}`, `fish/${q.id}`); this.save();
      },
    })), { label: tr('Back'), note: tr('One meal works at a time.'), pick: back }] });
  }
  openChest(c) {
    const s = this.state, x = c.x * 16 + 8, y = c.y * 16 + 14; s.chests.push(c.id); this.refresh(); this.sound.play('secret'); this.fx.play('spark', x, y - 8, { fps: 12 });
    if (c.id === 3 || c.id === 11) { s.vessels++; heal(s, 999); this.player.hold('item/container', 1.5); this.ui.title(tr('Heart Vessel'), tr('One more heart, for good')); this.sound.play('power'); }
    else {
      // Loot is credited at once; the flying items are only for show, so quitting early never loses it.
      let coins = c.rich ? 16 + (c.id % 5) * 3 : 7 + (c.id % 4) * 2; let tonic = c.rich || c.id % 3 === 0; const ore = c.rich ? 3 : c.id % 3 === 1 ? 2 : 0;
      if (tonic) { if (s.potions < maxPotions(s)) s.potions++; else { coins += 15; tonic = false; } } s.coins += coins; s.ore += ore;
      const show = { paid: true }; this.fx.drop('coin', x, y + 6, coins, show); this.fx.drop('ore', x, y + 6, ore, show); if (tonic) this.fx.drop('potion', x, y + 6, 1, show);
      this.ui.toast([tr`${coins} coins`, ore && tr`${ore} ore`, tonic && tr('a tonic')].filter(Boolean).join(', '), 'item/coin/0');
    }
    this.save();
  }
  openBottle(q) {
    const s = this.state; s.bottles.push(q.i); this.sound.play('secret'); this.fx.play('spark', q.x, q.y - 6, { fps: 12 }); this.save();
    this.ui.dialog('hero', tr`Letter ${s.bottles.length} of ${QUESTS.bottles.need}`, tr(LETTERS[s.bottles.length - 1]), () => { if (questState(s, 'bottles') === 'ready') { this.ui.toast(tr('All three letters! Return to Old Brine'), 'item/petal'); this.sound.play('success', { vol: 0.6 }); } });
  }
  petCat() {
    const s = this.state, st = questState(s, 'cat'); this.sound.play('voice', { rate: 2.2 }); this.fx.burst('pink', this.cat.at.x, this.cat.at.y - 8, 6, { speed: 26, up: 50, g: 50, life: 1 });
    if (st === 'done') return this.ui.dialog('cat', 'Biscuit', tr('Prrrrrt.'));
    startQuest(s, 'cat'); questEvent(s, 'flag', 'cat'); this.ui.dialog('cat', 'Biscuit', [tr('Mrow?'), tr('He sniffs your ember, decides you are warm, and trots off toward the village.')], () => { this.refresh(); this.ui.toast(tr('Tell Pip that Biscuit is safe'), 'item/petal'); this.sound.play('success', { vol: 0.6 }); this.save(); });
  }
  finale() {
    const s = this.state, f = this.fires[0]; this.ending = true; this.calm = true; this.player.hold('p/fire/3', 2.2); this.sound.play('power'); this.sound.music('ending');
    for (let i = 0; i < 14; i++) this.later(0.9 + i * 0.22, () => { this.fx.play(i % 3 ? 'spark' : 'boom', f.x + (Math.random() - 0.5) * 90, f.y - 10 + (Math.random() - 0.5) * 60, { fps: 12, depth: 4090 }); this.sound.play('ignite', { vol: 0.35 }); this.shake(0.2); });
    this.later(1.4, () => { s.clock = 0.3; });
    this.later(4.4, () => this.ui.dialog('elder', tr('Elder Maren'), ENDING.map((p) => tr(p)), () => { s.won = true; this.refresh(); this.save(); this.ui.dialog(null, 'Emberwild', [tr`Days on the road: ${s.day}. Foes beaten: ${s.kills}. Fires lit: ${s.fires.length} of ${this.world.main.fires}.`, tr(CREDITS)], () => { this.calm = false; this.ui.title(tr('The Hearth burns'), tr('Thank you for playing')); this.later(20, () => { this.ending = false; }); }); }));
  }

  // --- simulation -------------------------------------------------------------------------------------------------
  shake(t) { this.trauma = Math.min(1, Math.max(this.trauma, t)); }
  freeze(t) { this.stop = Math.max(this.stop, t); }
  targets() { const b = this.boss; return b?.awake && !b.dying ? [...this.enemies.filter((e) => !e.gone), b] : this.enemies.filter((e) => !e.gone); }
  shoot({ kind, hero = false, x, y, a, speed, dmg, life = 2 }) { const s = this.take(`shot/${kind}/0`); if (kind === 'ice' || kind === 'plant') s.setRotation(a); this.shots.push({ s, kind, hero, x, y, a, vx: Math.cos(a) * speed, vy: Math.sin(a) * speed, dmg, life, t: 0 }); }
  spawn(kind, x, y, camp = null) { const e = new Foe(this, kind, x, y, camp); this.enemies.push(e); return e; }
  updateShots(dt) {
    const P = this.player;
    this.shots = this.shots.filter((q) => {
      q.t += dt; q.x += q.vx * dt; q.y += q.vy * dt;
      const tx = q.x >> 4, ty = (q.y + 4) >> 4;
      if (!q.gone && (!inside(tx, ty) || this.shotWall.solid[idx(tx, ty)]) && !(this.boss?.awake && !q.hero)) q.gone = true;
      if (!q.gone && q.hero) { for (const e of this.targets()) if (Math.hypot(e.x - q.x, e.y - 5 - q.y) < e.r + 6) { P.strike(e, q.dmg, q.a, 110); q.gone = true; break; } }
      else if (!q.gone && Math.hypot(P.x - q.x, P.y - 5 - q.y) < 9 && P.hurt(q.dmg, q.x - q.vx, q.y - q.vy)) q.gone = true;
      if (this.boss?.awake && Math.hypot(q.x - this.boss.cx, q.y - this.boss.cy) > 156) q.gone = true;
      if (q.gone || q.t > q.life) { if (q.gone) this.fx.burst('px', q.x, q.y, 3, { speed: 50, life: 0.25, tint: q.kind === 'fire' ? 0xffad5d : q.kind === 'plant' ? 0x9fd05a : 0x9fe4ff }); this.give(q.s); return false; }
      const n = q.kind === 'ice' ? 8 : 4; this.frame(q.s, `shot/${q.kind}/${Math.floor(q.t * 12) % n}`); q.s.setOrigin(0.5); this.place(q.s, q.x, q.y, q.y + 10); return true;
    });
  }
  populate() {
    const P = this.player, s = this.state; if (this.boss?.awake) return;
    for (const c of this.world.camps) {
      const d = Math.hypot(c.x * 16 - P.x, c.y * 16 - P.y);
      if (!c.live && d < 352 && !(c.cool > this.time0)) { c.live = true; c.cool = 0; for (let i = 0; i < c.count; i++) for (let k = 0; k < 12; k++) { const x = c.x * 16 + 8 + (Math.random() - 0.5) * 64 * (k ? 1 : 0.4), y = c.y * 16 + 8 + (Math.random() - 0.5) * 64 * (k ? 1 : 0.4); if (!this.solidAt(x - 5, y - 4) && !this.solidAt(x + 5, y + 4) && !this.solidAt(x + 5, y - 4) && !this.solidAt(x - 5, y + 4)) { this.spawn(c.kind, x, y, c); break; } } }
      else if (c.live && d > 500) { c.live = false; this.enemies = this.enemies.filter((e) => (e.camp === c ? (e.remove(), false) : true)); }
    }
    const night = this.sky.night > 0.75, shades = this.enemies.filter((e) => e.kind === 'shade');
    for (const e of shades) if (!night || Math.hypot(e.x - P.x, e.y - P.y) > 420) { this.fx.play('smoke', e.x, e.y - 6); e.gone = true; }
    if (night && !this.safeAt(P.x, P.y) && shades.length < 3 && this.time0 > (this.shadeT || 0)) { this.shadeT = this.time0 + 7 + Math.random() * 7; const a = Math.random() * 6.283, x = P.x + Math.cos(a) * 170, y = P.y + Math.sin(a) * 130; if (!this.safeAt(x, y) && !this.solidAt(x, y)) { this.spawn('shade', x, y); this.fx.play('smoke', x, y - 6, { tint: 0x8888cc }); } }
    // The guardian of the nearest shrine waits there until its flame is won, or while it is called back.
    const q = this.world.shrines.find((o) => Math.hypot(o.x * 16 - P.x, o.y * 16 - P.y) < 420), want = q && (q.id === this.recall || (!beaten(s, q.id) && (q.id !== 'tide' || s.won))) ? q.id : null;
    if (this.boss && this.boss.id !== want) { this.boss.remove(); this.boss = null; } if (want && !this.boss) this.boss = new Boss(this, want);
  }
  chart() {
    const s = this.state, cx = (this.player.x / 64) | 0, cy = (this.player.y / 64) | 0;
    for (let y = -3; y <= 3; y++) for (let x = -4; x <= 4; x++) if (Math.hypot(x, y * 1.2) < 4.3) { const a = cx + x, b = cy + y; if (a >= 0 && b >= 0 && a < CELLS && b < CELLS) this.explored[b * CELLS + a] = 1; }
    const tx = this.player.x >> 4, ty = this.player.y >> 4, home = Math.hypot(tx - 128, ty - 128) < 20, b = this.world.biome[idx(tx, ty)], name = home ? 'Hearthvale' : BIOME_NAMES[b], shrine = this.world.shrines.find((q) => Math.hypot(q.x - tx, q.y - ty) < 13);
    const label = shrine ? shrine.name : name;
    if (!b && !home) return;
    if (label !== this.zoneName) { if (this.zoneNext !== label) { this.zoneNext = label; return; } this.zoneName = label; const tag = 'z:' + label.slice(0, 18); if (!s.met.includes(tag)) { s.met.push(tag); if (!this.boss?.awake) this.ui.title(tr(label), shrine ? tr('A guardian waits here') : home ? tr('The last warm village') : b === B.COAST ? tr('The sea has given it back') : ''); } }
  }
  soundtrack() {
    if (!this.started) return this.sound.music('title'); if (this.player.dead || this.boss?.dying) return; if (this.ending) return this.sound.music('ending');
    if (this.boss?.awake) return this.sound.music(this.boss.id === 'ash' || this.boss.id === 'tide' ? 'final' : 'boss');
    const P = this.player, d = Math.hypot(P.x / 16 - 128, P.y / 16 - 128), b = this.world.biome[idx(P.x >> 4, P.y >> 4)];
    this.sound.music(d < 24 ? 'village' : this.sky.night > 0.8 && b !== B.ASH ? 'night' : TRACK[b] || 'meadow');
  }

  simulate(dt) {
    const s = this.state, inp = this.input, P = this.player; s.playtime += dt; this.hush -= dt; const before = s.clock; s.clock = (s.clock + dt / 480) % 1; if (before < 0.24 && s.clock >= 0.24) s.day++;
    this.jobs = this.jobs.filter((j) => ((j.t -= dt) > 0 ? true : (j.go = true))); const due = this.jobs.filter((j) => j.go); this.jobs = this.jobs.filter((j) => !j.go); for (const j of due) j.fn();
    if (tickMeal(s, dt)) { this.ui.toast(tr('Your meal has worn off'), 'item/potion'); this.sound.play('cancel', { vol: 0.4 }); }
    P.update(dt); this.angler.update(dt); for (const e of this.enemies) if (!e.gone) e.update(dt); this.boss?.update(dt); this.updateShots(dt); this.critters.update(dt); this.fx.update(dt);
    this.enemies = this.enemies.filter((e) => (e.gone ? (e.remove(), false) : true));
    this.prompt = this.angler.on ? this.angler.prompt() : P.dead || P.frozen || P.mode !== 'walk' || this.boss?.awake || this.calm ? null : this.findPrompt();
    if (this.prompt && inp.take('interact', 'accept')) { this.sound.play('accept', { vol: 0.5 }); this.prompt.act(); }
    else if (inp.take('map') && !P.dead) { this.ui.map(); this.sound.play('move'); } else if (inp.take('pause') && !P.dead) this.pauseMenu();
    if ((this.tick = (this.tick || 0) - dt) < 0) { this.tick = 0.4; this.populate(); this.chart(); this.growBack(); this.award(); }
    if ((this.autosave = (this.autosave ?? 30) - dt) < 0) { this.autosave = 30; if (!this.boss?.awake) this.save(); }
  }

  update(_, delta) {
    const dt = Math.min(0.05, delta / 1000), ui = this.ui, P = this.player; this.time0 += dt; this.input.poll(dt);
    if (this.hint && !this.upright?.matches && ((this.hint.t -= dt) <= 0 || this.boss?.awake)) this.hint = null;
    const waiting = this.trans; ui.update(dt, this);
    if (this.stop > 0) this.stop -= dt; else if (this.started && !ui.modal && !waiting && !this.upright?.matches) this.simulate(dt); // waits while the phone is upright
    if (waiting) {
      if (!waiting.ready && ui.fade >= 1) { waiting.fn(); waiting.ready = true; this.loading = true; this.populateNow = true; }
      else if (waiting.ready && this.stream() === 0) { this.trans = null; this.loading = false; ui.fadeTo = 0; P.frozen = false; this.input.clear(); if (this.onReady) { this.onReady(); this.onReady = null; } waiting.done?.(); }
    }
    this.trauma = Math.max(0, this.trauma - dt * 1.9);
    if ((this.trackT = (this.trackT || 0) - dt) < 0) { this.trackT = 0.5; this.soundtrack(); }
    this.sound.update(dt); this.aimCamera(dt); this.stream(); this.present(dt); this.sky.update(dt); ui.draw(this);
  }
  aimCamera(dt) {
    const P = this.player, z = this.zoom, v = this.view; let ax, ay;
    if (this.started) {
      const b = this.boss?.awake ? this.boss : null, k = 1 - Math.exp(-dt * 7), look = b ? 0 : 0.2; let tx = P.x + P.vx * look, ty = P.y - 8 + P.vy * look; if (b) { tx += (b.x - P.x) * 0.22; ty += (b.y - P.y) * 0.22; }
      this.cam.x += (tx - this.cam.x) * k; this.cam.y += (ty - this.cam.y) * k; ax = P.x; ay = P.y;
    } else { const t = this.time0 * 0.05; this.cam.x = 128 * 16 + Math.sin(t) * 190; this.cam.y = 127 * 16 + Math.cos(t * 0.8) * 120; ax = ay = 0; }
    const q = (n) => Math.round(n * z) / z, s = this.settings.shake ? this.trauma ** 2 * 7 : 0, t = this.time0 * 34;
    // Offsets are rounded relative to the hero, so the two never shimmer against each other.
    v.x = q(Math.min(W * 16 - v.w, Math.max(0, q(ax) + q(this.cam.x - ax) - v.w / 2 + Math.sin(t) * s))); v.y = q(Math.min(H * 16 - v.h, Math.max(0, q(ay) + q(this.cam.y - ay) - v.h / 2 + Math.cos(t * 1.3) * s)));
    this.camera.setScroll(v.x, v.y);
  }
  project(x, y) { return { x: x - this.view.x, y: y - this.view.y }; }
  fromScreen(x, y) { const k = this.zoom / this.size.dpr; return { x: this.view.x + x / k, y: this.view.y + y / k }; }

  present(dt) {
    const t = this.time0, s = this.state, P = this.player; this.animateProps(dt);
    P.spr.setVisible(this.started); P.shadow.setVisible(this.started); if (this.started) P.draw(); this.angler.draw(); if (!this.started) { P.blade.setVisible(false); P.iconSpr?.setVisible(false); }
    for (const e of this.enemies) e.draw(); this.boss?.draw(); this.critters.draw();
    this.flags.forEach((f, i) => f.setFrame(`flag/${Math.floor(t * 6 + i) % 4}`));
    for (const f of this.fires) { const lit = f.id === 0 ? this.started ? true : true : s.fires.includes(f.id), big = f.id > 0 || s.won || this.ending; f.flames.forEach((q, i) => { q.setVisible(lit && (big || i === 2)); if (lit) q.setFrame(`p/fire/${2 + (Math.floor(t * 10 + i * 2.7 + f.id) % 6)}`); }); }
    for (const n of this.folk) {
      const near = this.started && Math.hypot(P.x - n.x, P.y - n.y) < 40; if (near) { const dx = P.x - n.x, dy = P.y - n.y; n.dir = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 2 : 3) : dy < 0 ? 1 : 0; } else n.dir = 0;
      n.s.setFrame(`npc/${n.id}/${n.dir}/0`); n.s.y = Math.round((n.y + 7 + (Math.sin(t * 2.4 + n.x) > 0.6 ? 1 : 0)) * this.zoom) / this.zoom;
      const id = Object.keys(QUESTS).find((q) => QUESTS[q].giver === n.id), st = id && questState(s, id), want = this.started && !near && (st === 'ready' || (st === 'new' && s.met.includes('elder')) || (n.id === 'elder' && !s.met.includes('elder')));
      n.mark.setVisible(!!want).setFrame(`ui/talk/${Math.floor(t * 3) % 4}`); n.mark.y = n.y - 10 + Math.round(Math.sin(t * 4));
    }
    const afloat = this.started && questState(s, 'bottles') === 'active'; for (const b of this.bottles) { b.s.setVisible(afloat && !s.bottles.includes(b.i)); b.s.y = Math.round((b.y + 5 + Math.sin(t * 2.2 + b.i)) * this.zoom) / this.zoom; }
    this.shoals.forEach((q, i) => {
      const on = this.started && spotLeft(s, i) > 0 && (s.won || this.world.spots[i].land !== B.COAST), near = on && Math.abs(q.x - this.view.x - this.view.w / 2) < this.view.w && Math.abs(q.y - this.view.y - this.view.h / 2) < this.view.h; q.s.forEach((e) => e.setVisible(near)); if (!near) return;
      const f = Math.floor(t * 1.6 + i) % 5; q.s[0].setVisible(f < 3); if (f < 3) this.frame(q.s[0], `fish/ring/${f}`);
      for (const k of [1, 2]) { const a = t * (k > 1 ? -0.7 : 0.9) + i + k * 2, vx = Math.cos(a + 1.57) * (k > 1 ? -1 : 1); this.place(q.s[k].setFlipX(vx > 0).setAlpha(0.5), q.x + Math.cos(a) * 9, q.y + Math.sin(a) * 4, -895); }
      this.place(q.s[0], q.x, q.y, -894);
    });
    const c = this.cat, q = questState(s, 'cat'); if (q !== 'ready') c.hide = false; if (q === 'done') c.at = { x: 120 * 16, y: 145 * 16 }; c.s.setVisible(!c.hide).setFrame(`cat/${Math.floor(t * 2) % 2}`); this.place(c.s, c.at.x, c.at.y + 6, c.at.y);
  }
}
