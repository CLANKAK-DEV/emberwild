// Player progress, numbers, quests and saves. Pure data and functions: no Phaser, no DOM.
import { FISH, readFish } from './fish.js';
import { readMeal } from './meals.js';
import { B, BIOME_NAMES } from './worldgen.js';

export const SAVE_VERSION = 1;
export const EMBERS = ['forest', 'snow', 'desert', 'swamp'];
export const MAX_LEVEL = 20;
export const MAX_VESSELS = 5; // two from chests, two from the shop, one from a quest

/** Enemy numbers. hp in points, dmg in quarter hearts, speeds in px/s. */
export const ENEMIES = {
  slime: { name: 'Meadow Slime', ai: 'hop', hp: 5, dmg: 2, speed: 78, xp: 5, coins: 2, sight: 78 },
  beast: { name: 'Duskhorn', ai: 'lunge', hp: 12, dmg: 3, speed: 50, xp: 11, coins: 4, sight: 110, burst: 190 },
  mushling: { name: 'Mushling', ai: 'spore', hp: 9, dmg: 2, speed: 30, xp: 9, coins: 3, sight: 100, shot: 'plant' },
  frostjaw: { name: 'Frostjaw', ai: 'lunge', hp: 18, dmg: 4, speed: 56, xp: 16, coins: 6, sight: 115, burst: 205 },
  wisp: { name: 'Pale Wisp', ai: 'shoot', hp: 11, dmg: 3, speed: 42, xp: 14, coins: 5, sight: 135, shot: 'ice', fly: true, shots: 1 },
  crawler: { name: 'Sandcrawler', ai: 'lunge', hp: 15, dmg: 3, speed: 66, xp: 14, coins: 5, sight: 120, burst: 180 },
  stomper: { name: 'Dunestomper', ai: 'charge', hp: 26, dmg: 5, speed: 44, xp: 21, coins: 8, sight: 135, burst: 215 },
  toxic: { name: 'Mire Eye', ai: 'hop', hp: 15, dmg: 3, speed: 88, xp: 13, coins: 5, sight: 90 },
  bat: { name: 'Fen Bat', ai: 'swoop', hp: 9, dmg: 2, speed: 74, xp: 10, coins: 3, sight: 130, fly: true, burst: 170 },
  kappa: { name: 'Kappa', ai: 'shoot', hp: 17, dmg: 3, speed: 40, xp: 16, coins: 6, sight: 130, shot: 'energy', shots: 1 },
  imp: { name: 'Cinder Imp', ai: 'shoot', hp: 22, dmg: 4, speed: 50, xp: 22, coins: 8, sight: 145, shot: 'fire', shots: 3 },
  skull: { name: 'Hollow Skull', ai: 'charge', hp: 30, dmg: 5, speed: 52, xp: 26, coins: 10, sight: 145, burst: 235, fly: true },
  shade: { name: 'Nightshade', ai: 'swoop', hp: 13, dmg: 3, speed: 58, xp: 13, coins: 4, sight: 200, fly: true, burst: 165, night: true },
  // The Sunken Coast, for a hero who has finished the story. guard: blows from the front slide off.
  shellback: { name: 'Shellback', ai: 'charge', hp: 66, dmg: 5, speed: 40, xp: 34, coins: 12, sight: 120, burst: 190, guard: true },
  octopus: { name: 'Storm Octopus', ai: 'surge', hp: 46, dmg: 4, speed: 46, xp: 32, coins: 11, sight: 140 },
};

export const BOSSES = {
  forest: { name: 'Old Rootmaw', title: 'Guardian of the Whisperwood', hp: 260, dmg: 4, speed: 42, radius: 15, gift: 'Gale Step', giftText: 'You can now roll twice in a row.' },
  snow: { name: 'The Pale Howl', title: 'Guardian of Frostpeak', hp: 280, dmg: 4, speed: 52, radius: 15, gift: 'Whirling Ember', giftText: 'Hold attack, then release to spin.' },
  desert: { name: 'Sunblade Ronin', title: 'Guardian of the Sunscar', hp: 250, dmg: 4, speed: 60, radius: 15, gift: 'Ember Bolt', giftText: 'You can now throw fire: F, X on a gamepad, or the flame button.' },
  swamp: { name: 'Grandmother Croak', title: 'Guardian of the Mirefen', hp: 270, dmg: 4, speed: 50, radius: 14, gift: 'Living Flame', giftText: 'You slowly heal while out of combat.' },
  ash: { name: 'The Hollow King', title: 'He who swallowed the Hearth', hp: 1450, dmg: 5, speed: 62, radius: 17, gift: '', giftText: '' },
  tide: { name: 'The Tide Queen', title: 'She who drank the coast', hp: 1550, dmg: 5, speed: 48, radius: 18, gift: 'Undertow', giftText: 'Your roll now carries you farther, and shallow water no longer slows you.' },
};

/** Guardians can be fought in any order, so each flame already won makes the next one tougher. */
export function bossStats(id, emberCount) {
  const b = BOSSES[id];
  if (id === 'ash' || id === 'tide') return { ...b, maxHp: b.hp };
  return { ...b, maxHp: Math.round(b.hp * (1 + 0.75 * emberCount)), dmg: b.dmg + (emberCount >= 2 ? 1 : 0) };
}

// Rematches: a beaten guardian can be called back at its shrine, stronger after each win up to REMATCH_MAX.
// s.again keeps, for each guardian, n wins and the best time in seconds at the highest strength beaten.
export const REMATCH_MAX = 5;
/** The King and the Tide Queen hold no flame of the four, so they are kept apart. */
export const beaten = (s, id) => (id === 'ash' ? s.king : id === 'tide' ? s.tide : s.embers.includes(id));
export const canRematch = (s, id) => (id === 'ash' ? s.won : beaten(s, id));
export const rematchLevel = (s, id) => Math.min(REMATCH_MAX, (s.again[id]?.n || 0) + 1);
export const rematchCoins = (level) => 25 + 15 * level;
export function rematchStats(s, id, level) { const b = bossStats(id, s.embers.length); return { ...b, maxHp: Math.round(b.maxHp * (1 + 0.25 * level)), dmg: b.dmg + Math.ceil(level / 2) }; }
/** Records a won rematch. record is true for a first win at a new strength, or a better time at the highest one. */
export function winRematch(s, id, level, seconds) {
  const was = s.again[id], best = Math.max(0.1, Math.round(seconds * 10) / 10), coins = rematchCoins(level), record = !was || was.n < REMATCH_MAX || best < was.best;
  s.again[id] = { n: (was?.n || 0) + 1, best: record ? best : was.best }; s.coins += coins;
  return { coins, record };
}
export function showTime(seconds) { const t = Math.round(seconds * 10), m = Math.floor(t / 600); return `${m}:${((t % 600) / 10).toFixed(1).padStart(4, '0')}`; }

export const SWORDS = [
  { name: 'Worn Blade', power: 0, tint: 0xffffff },
  { name: 'Iron Blade', power: 2, tint: 0xbfe8ff, ore: 6, coins: 60 },
  { name: 'Tempered Blade', power: 5, tint: 0xffe08a, ore: 12, coins: 160 },
  { name: 'Hearthsteel', power: 9, tint: 0xffa25c, ore: 20, coins: 340 },
];

export const SHOP = [
  { id: 'potion', name: 'Red Tonic', text: 'Restores four hearts.', price: 25 },
  { id: 'pouch', name: 'Bigger Pouch', text: 'Carry two more tonics.', price: 90, max: 3 },
  { id: 'vessel', name: 'Heart Vessel', text: 'One more heart, for good.', price: 220, max: 2 },
  { id: 'chart', name: "Tobias's Chart", text: 'Marks unopened chests on the map.', price: 120, max: 1 },
];

export const QUESTS = {
  horns: { name: 'Howls in the Whisperwood', giver: 'captain', kind: 'kill', target: 'beast', need: 6, text: 'Defeat Duskhorns in the western forest', reward: { coins: 90, xp: 60 } },
  petals: { name: 'Moonpetals', giver: 'herbalist', kind: 'item', target: 'petals', need: 6, text: 'Gather Moonpetals in the forest or swamp', reward: { potions: 3, pouch: 1, xp: 50 } },
  cat: { name: 'Where is Biscuit?', giver: 'child', kind: 'flag', target: 'cat', need: 1, text: "Find Pip's cat deep in the western forest", reward: { hearts: 1, xp: 40 } },
  bottles: { name: 'Three Bottles', giver: 'sailor', kind: 'set', target: 'bottles', need: 3, after: true, text: "Find the lost crew's letters on the Sunken Coast", reward: { coins: 200, potions: 3, xp: 150 } },
};

/** Achievements. Those with `after` stay out of sight until the ending. count gives [progress, needed] from the save alone, so older saves earn what they already did. found is the explored share, 0 to 100. */
export const GOALS = [
  { id: 'fire', name: 'First Light', text: 'Kindle your first campfire', icon: 'p/fire/3', count: (s) => [s.fires.length - 1, 1] },
  { id: 'fires', name: 'Every Flame', text: 'Kindle every campfire on the main island', icon: 'p/fire/3', count: (s, w) => [s.fires.filter((i) => i < w.main.fires).length, w.main.fires] },
  { id: 'lands', name: 'The Long Walk', text: 'Set foot in all six lands', icon: 'item/petal', count: (s) => [BIOME_NAMES.slice(1, 7).filter((n) => s.met.includes('z:' + n.slice(0, 18))).length, 6] },
  { id: 'map', name: 'Cartographer', text: 'Explore 95% of the island', icon: 'item/petal', count: (s, w, found) => [found, 95] },
  { id: 'chests', name: 'Treasure Hunt', text: 'Open 20 chests', icon: 'item/coin/0', count: (s) => [s.chests.length, 20] },
  { id: 'allchests', name: 'Nothing Left Behind', text: 'Open every chest on the main island', icon: 'item/coin/0', count: (s, w) => [s.chests.filter((i) => i < w.main.chests).length, w.main.chests] },
  { id: 'cat', name: "A Cat's Friend", text: 'Find Biscuit', icon: 'item/container', count: (s) => [s.quests.cat?.n || 0, 1] },
  { id: 'quests', name: 'Kind Heart', text: 'Finish the three village tasks', icon: 'item/container', count: (s) => [Object.keys(QUESTS).filter((id) => !QUESTS[id].after && s.quests[id]?.done).length, 3] },
  { id: 'fish', name: 'Gone Fishing', text: 'Catch a fish', icon: 'fish/minnow', count: (s) => [Object.keys(s.fish).length, 1] },
  { id: 'allfish', name: 'Every Last Fin', text: 'Catch all twelve kinds of fish on the main island', icon: 'fish/koi', count: (s) => [FISH.filter((f) => f.land !== B.COAST && s.fish[f.id]).length, 12] },
  { id: 'kills', name: 'A Hundred Fights', text: 'Beat 100 foes', icon: 'item/sword', count: (s) => [s.kills, 100] },
  { id: 'level', name: 'The Flame Grows', text: 'Reach level 10', icon: 'item/potion', count: (s) => [s.level, 10] },
  { id: 'sword', name: "Bram's Masterpiece", text: 'Forge the Hearthsteel sword', icon: 'item/sword', count: (s) => [s.sword, SWORDS.length - 1] },
  { id: 'flame', name: 'A Second Flame', text: 'Beat a guardian', icon: 'p/fire/3', count: (s) => [s.embers.length, 1] },
  { id: 'flames', name: 'Four Flames', text: 'Win all four flames', icon: 'p/fire/3', count: (s) => [s.embers.length, EMBERS.length] },
  { id: 'clean', name: 'Not a Scratch', text: 'Beat a guardian without being hit', icon: 'item/sword', count: (s) => [s.clean ? 1 : 0, 1] },
  { id: 'won', name: 'Home at Last', text: 'Bring the fire back to the Great Hearth', icon: 'p/fire/3', count: (s) => [s.won ? 1 : 0, 1] },
  { id: 'tide', after: true, name: 'The Tide Turns', text: 'Beat the Tide Queen', icon: 'item/sword', count: (s) => [s.tide ? 1 : 0, 1] },
  { id: 'shore', after: true, name: 'What the Sea Kept', text: 'Open every chest on the Sunken Coast', icon: 'item/coin/0', count: (s, w) => [s.chests.filter((i) => i >= w.main.chests).length, w.chests.length - w.main.chests] },
  { id: 'bottles', after: true, name: 'Letters Home', text: "Bring Old Brine his crew's letters", icon: 'item/container', count: (s) => [s.quests.bottles?.done ? 1 : 0, 1] },
];
export const goalsFor = (s) => GOALS.filter((g) => !g.after || s.won || s.goals.includes(g.id));
export function goalCount(g, s, world, found) { const [n, need] = g.count(s, world, found); return [Math.min(need, Math.max(0, n)), need]; }
/** Records the goals just reached and returns them. A goal once won is kept. */
export function newGoals(s, world, found) {
  const won = GOALS.filter((g) => { if (s.goals.includes(g.id)) return false; const [n, need] = goalCount(g, s, world, found); return n >= need; });
  s.goals.push(...won.map((g) => g.id)); return won;
}

export function newGame(world) {
  return {
    v: SAVE_VERSION, seed: world.seed, x: world.spawn.x * 16 + 8, y: world.spawn.y * 16 + 8, hp: 20, level: 1, xp: 0, coins: 0, ore: 0, petals: 0,
    potions: 2, sword: 0, vessels: 0, bought: {}, embers: [], fires: [0], lastFire: 0, chests: [], quests: {}, kills: 0, deaths: 0,
    clock: 0.3, day: 1, playtime: 0, explored: '', met: [], king: false, won: false, goals: [], clean: false, again: {}, falls: {}, tide: false, bottles: [], fish: {}, basket: {}, spots: {}, meal: null, // clean: a guardian fell without landing a hit
  };
}

export const maxHp = (s) => 4 * (5 + Math.floor((s.level - 1) / 2) + s.vessels);
export const power = (s) => 3 + SWORDS[s.sword].power + Math.floor(s.level * 0.7);
export const maxPotions = (s) => 3 + 2 * ((s.bought.pouch || 0) + (s.quests.petals?.done ? 1 : 0));
export const xpToNext = (level) => 24 + 20 * (level - 1) + 5 * (level - 1) ** 2;
export const hasGift = (s, id) => beaten(s, id);

/** One round at the very end, ±10% spread. roll and critRoll are 0..1. luck multiplies the chance of a lucky hit. */
export function damage(base, mult, roll, critRoll, luck = 1) {
  const crit = critRoll < 0.07 * luck;
  return { crit, amount: Math.max(1, Math.round(base * mult * (0.9 + 0.2 * roll) * (crit ? 1.75 : 1))) };
}

/** Adds experience and returns how many levels were gained. Levelling restores health. */
export function gainXp(s, n) {
  let ups = 0;
  s.xp += n;
  while (s.level < MAX_LEVEL && s.xp >= xpToNext(s.level)) { s.xp -= xpToNext(s.level); s.level++; ups++; }
  if (s.level >= MAX_LEVEL) s.xp = 0;
  if (ups) s.hp = maxHp(s);
  return ups;
}

export function heal(s, n) { const before = s.hp; s.hp = Math.min(maxHp(s), s.hp + n); return s.hp - before; }

export function drinkPotion(s) {
  if (s.potions < 1 || s.hp >= maxHp(s)) return false;
  s.potions--; heal(s, 16);
  return true;
}

export const questState = (s, id) => (!s.quests[id] ? 'new' : s.quests[id].done ? 'done' : questCount(s, id) >= QUESTS[id].need ? 'ready' : 'active');
export const questCount = (s, id) => (QUESTS[id].kind === 'item' ? s[QUESTS[id].target] : QUESTS[id].kind === 'set' ? s[QUESTS[id].target].length : s.quests[id]?.n || 0);
export function startQuest(s, id) { if (!s.quests[id]) s.quests[id] = { n: 0, done: false }; }

/** Feeds a world event to active quests. Returns the ids that just became ready to hand in. */
export function questEvent(s, kind, target) {
  const ready = [];
  for (const [id, q] of Object.entries(QUESTS)) {
    const p = s.quests[id];
    if (!p || p.done || q.kind !== kind || q.target !== target || q.kind === 'item' || p.n >= q.need) continue;
    if (++p.n >= q.need) ready.push(id);
  }
  return ready;
}

/** Hands a finished quest in. Returns the reward, or null if it is not ready. */
export function finishQuest(s, id) {
  if (questState(s, id) !== 'ready') return null;
  const q = QUESTS[id], r = q.reward;
  if (q.kind === 'item') s[q.target] -= q.need;
  s.quests[id].done = true;
  s.coins += r.coins || 0;
  s.vessels += r.hearts || 0;
  s.potions = Math.min(maxPotions(s), s.potions + (r.potions || 0));
  if (r.hearts) s.hp = maxHp(s);
  return { ...r, levels: gainXp(s, r.xp || 0) };
}

export const nextSword = (s) => SWORDS[s.sword + 1] || null;
export function upgradeSword(s) {
  const n = nextSword(s);
  if (!n || s.ore < n.ore || s.coins < n.coins) return false;
  s.ore -= n.ore; s.coins -= n.coins; s.sword++;
  return true;
}

export function canBuy(s, id) {
  const it = SHOP.find((q) => q.id === id);
  if (!it || s.coins < it.price) return false;
  if (it.max && (s.bought[id] || 0) >= it.max) return false;
  return id !== 'potion' || s.potions < maxPotions(s);
}
export function buy(s, id) {
  if (!canBuy(s, id)) return false;
  s.coins -= SHOP.find((q) => q.id === id).price;
  if (id === 'potion') s.potions++; else s.bought[id] = (s.bought[id] || 0) + 1;
  if (id === 'vessel') { s.vessels++; s.hp = maxHp(s); }
  return true;
}

/** What a hit really takes. Easy halves it, rounded up so that nothing is harmless. */
export const wound = (dmg, easy) => (easy ? Math.ceil(dmg / 2) : dmg);
/** Counts a fall to a guardian. True once in an adventure: on the third fall or later to the same one, while on Normal. */
export function offerEasy(s, id, easy) {
  s.falls[id] = (s.falls[id] || 0) + 1;
  if (easy || s.falls[id] < 3 || s.met.includes('easy')) return false;
  s.met.push('easy'); return true;
}

/** Falling costs a tenth of your coins, never progress. */
export function die(s) { const lost = Math.floor(s.coins * 0.1); s.coins -= lost; s.deaths++; s.hp = maxHp(s); return lost; }

// --- Explored map: one bit per 4x4 tiles (64x64 cells), stored as hex. ------------------------------------------------
export const CELLS = 64;
export function decodeExplored(hex) {
  const out = new Uint8Array(CELLS * CELLS);
  if (typeof hex !== 'string' || hex.length !== (CELLS * CELLS) / 4 || /[^0-9a-f]/.test(hex)) return out;
  for (let i = 0; i < hex.length; i++) { const v = parseInt(hex[i], 16); for (let b = 0; b < 4; b++) out[i * 4 + b] = (v >> b) & 1; }
  return out;
}
export function encodeExplored(bits) {
  let s = '';
  for (let i = 0; i < bits.length; i += 4) s += (bits[i] | (bits[i + 1] << 1) | (bits[i + 2] << 2) | (bits[i + 3] << 3)).toString(16);
  return s;
}

/**
 * Turns untrusted save text into a valid state, or null. Every field is checked and clamped, unknown fields are
 * dropped, so a damaged or edited save can never crash the game.
 */
export function parseSave(text, world) {
  let raw;
  try { raw = JSON.parse(text); } catch { return null; }
  if (!raw || typeof raw !== 'object' || raw.v !== SAVE_VERSION || raw.seed !== world.seed) return null;
  const s = newGame(world);
  const int = (k, lo, hi) => { if (Number.isFinite(raw[k])) s[k] = Math.min(hi, Math.max(lo, Math.floor(raw[k]))); };
  const ids = (k, ok) => { if (Array.isArray(raw[k])) s[k] = [...new Set(raw[k])].filter(ok); };
  int('level', 1, MAX_LEVEL); int('xp', 0, 1e6); int('coins', 0, 999999); int('ore', 0, 9999); int('petals', 0, 9999); int('sword', 0, SWORDS.length - 1);
  int('kills', 0, 1e9); int('deaths', 0, 1e9); int('day', 1, 1e6); int('playtime', 0, 1e9); int('vessels', 0, MAX_VESSELS);
  s.xp = Math.min(s.xp, xpToNext(s.level) - 1);
  if (Number.isFinite(raw.clock)) s.clock = ((raw.clock % 1) + 1) % 1;
  for (const it of SHOP) if (it.max && Number.isFinite(raw.bought?.[it.id])) s.bought[it.id] = Math.min(it.max, Math.max(0, Math.floor(raw.bought[it.id])));
  ids('embers', (e) => EMBERS.includes(e));
  s.king = raw.king === true; s.won = s.king && raw.won === true; s.tide = s.won && raw.tide === true;
  const open = s.won ? world : world.main, count = (list) => list.length ?? list; // the coast counts only once the flame is home
  ids('fires', (i) => Number.isInteger(i) && i >= 0 && i < count(open.fires));
  ids('chests', (i) => Number.isInteger(i) && i >= 0 && i < count(open.chests));
  ids('goals', (id) => GOALS.some((g) => g.id === id)); s.clean = raw.clean === true;
  ids('met', (m) => typeof m === 'string' && m.length < 24); s.met = s.met.slice(0, 64);
  if (!s.fires.includes(0)) s.fires.unshift(0);
  s.lastFire = s.fires.includes(raw.lastFire) ? raw.lastFire : 0;
  for (const id of Object.keys(QUESTS)) {
    const q = raw.quests?.[id];
    if (q && typeof q === 'object' && (s.won || !QUESTS[id].after)) s.quests[id] = { n: Number.isFinite(q.n) ? Math.min(QUESTS[id].need, Math.max(0, Math.floor(q.n))) : 0, done: q.done === true };
  }
  if (s.quests.bottles) ids('bottles', (i) => Number.isInteger(i) && i >= 0 && i < world.bottles.length);
  readFish(raw, s, world); readMeal(raw, s);
  for (const id of Object.keys(BOSSES)) {
    const fell = raw.falls?.[id]; if (Number.isFinite(fell) && fell >= 1) s.falls[id] = Math.min(999, Math.floor(fell));
    const q = canRematch(s, id) ? raw.again?.[id] : null, n = Number.isFinite(q?.n) ? Math.min(9999, Math.floor(q.n)) : 0;
    if (n > 0 && Number.isFinite(q.best)) s.again[id] = { n, best: Math.min(5999.9, Math.max(0.1, Math.round(q.best * 10) / 10)) };
  }
  s.explored = encodeExplored(decodeExplored(raw.explored));
  int('potions', 0, maxPotions(s)); int('hp', 1, maxHp(s));
  s.potions = Math.min(s.potions, maxPotions(s)); s.hp = Math.min(s.hp, maxHp(s));
  // Only accept a position on open, reachable ground outside boss rooms. When scenery stands there now, use open
  // ground close by; otherwise wake at the last campfire.
  const px = Number.isFinite(raw.x) ? raw.x : -1, py = Number.isFinite(raw.y) ? raw.y : -1, tx = Math.floor(px / 16), ty = Math.floor(py / 16);
  const ok = (x, y) => x >= 0 && y >= 0 && x < 256 && y < 256 && world.reach[y * 256 + x] && (s.won || world.biome[y * 256 + x] !== B.COAST) && !world.shrines.some((q) => Math.hypot(q.x - x, q.y - y) < 16);
  const f = world.fires[s.lastFire]; s.x = f.x * 16 + 8; s.y = (f.y + 2) * 16;
  if (ok(tx, ty)) { s.x = px; s.y = py; } else {
    let best = 6.5;
    for (let dy = -6; dy <= 6; dy++) for (let dx = -6; dx <= 6; dx++) { const d = Math.hypot(dx, dy); if (d < best && ok(tx + dx, ty + dy)) { best = d; s.x = (tx + dx) * 16 + 8; s.y = (ty + dy) * 16 + 8; } }
  }
  return s;
}

// --- Save files: the same save as text, so an adventure can move to another device. ----------------------------------
export const FILE_MAX = 65536; // bytes; a real one is about 2,000
export const writeFile = (s) => ({ name: `emberwild-level-${s.level}-day-${s.day}.json`, text: JSON.stringify(s) });
/** Reads a file the player picked. Returns { state } or { error } with words to show. Never trust what is inside. */
export function readFile(text, world) {
  let raw = null;
  if (typeof text === 'string' && text.length <= FILE_MAX) { text = text.replace(/^\uFEFF/, ''); try { raw = JSON.parse(text); } catch { /* not a save */ } }
  if (!raw || !Number.isInteger(raw.v) || !Number.isFinite(raw.seed)) return { error: 'This is not an Emberwild save file, or it is damaged.' };
  if (raw.v > SAVE_VERSION) return { error: 'This save comes from a newer version of the game. Reload the page, then try again.' };
  const state = parseSave(text, world);
  return state ? { state } : { error: 'This save belongs to another island, so it cannot be used here.' };
}
