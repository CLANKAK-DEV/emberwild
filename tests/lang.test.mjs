import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { LANGS, guessLang, missed, setLang, tr } from '../game/src/lang.js';
import { FR } from '../game/src/fr.js';
import { buildFont } from '../game/src/font.js';
import { BOSSES, GOALS, QUESTS, SHOP, SWORDS, newGame, parseSave, readFile } from '../game/src/rules/state.js';
import { BIOME_NAMES, generate } from '../game/src/rules/worldgen.js';
import { CREDITS, ENDING, INTRO, LETTERS, TAGLINE, objective } from '../game/src/content.js';
import { FISH } from '../game/src/rules/fish.js';
import { UI } from '../game/src/ui.js';

const FILES = ['content.js', 'scenes/world.js', 'ui.js', 'main.js', 'bosses.js', 'foes.js', 'fx.js', 'player.js', 'angler.js'], read = (f) => readFileSync(`game/src/${f}`, 'utf8'), world = generate();

/** Every text given to tr() in the code: tr('..') and tr`..${..}..`, with {0} for each value. */
function asked(src) {
  const out = [], skip = (i) => { const q = src[i++]; while (src[i] !== q) { if (src[i] === '\\') i++; else if (q === '`' && src[i] === '$' && src[i + 1] === '{') i = hole(i + 2); i++; } return i; };
  const hole = (i) => { for (let d = 1; ; i++) { if ("'\"`".includes(src[i])) i = skip(i); else if (src[i] === '{') d++; else if (src[i] === '}' && !--d) return i; } };
  for (const m of src.matchAll(/(?<![.\w$])tr(?:\((?=['"])|(?=`))/g)) {
    let i = m.index + m[0].length, text = '', n = 0; const q = src[i++];
    for (; src[i] !== q; i++) if (src[i] === '\\') { text += src[i] + src[i + 1]; i++; } else if (q === '`' && src[i] === '$' && src[i + 1] === '{') { i = hole(i + 2); text += `{${n++}}`; } else text += src[i];
    out.push(text.replace(/\\u([0-9a-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/\\n/g, '\n').replace(/\\(.)/g, '$1'));
  }
  return out;
}
const html = readFileSync('game/index.html', 'utf8');
const data = [...Object.values(BOSSES).flatMap((b) => [b.name, b.title, b.gift, b.giftText]), ...SWORDS.map((s) => s.name), ...GOALS.flatMap((g) => [g.name, g.text]), ...SHOP.flatMap((s) => [s.name, s.text]), ...Object.values(QUESTS).map((q) => q.name), ...BIOME_NAMES, ...world.fires.map((f) => f.name), ...world.shrines.map((s) => s.name),
  ...FISH.map((f) => f.name), ...INTRO, ...ENDING, ...LETTERS, CREDITS, TAGLINE, 'Hearthvale', ...read('content.js').match(/const FLAMES = \{(.*)\}/)[1].match(/'[^']+'/g).map((s) => s.slice(1, -1)), ...[...read('rules/state.js').matchAll(/error: '([^']+)'/g)].map((m) => m[1]),
  ...[...html.matchAll(/<p[^>]*>([^<]+)<\/p>/g)].map((m) => m[1]), html.match(/aria-label="([^"]+)"/)[1]].filter(Boolean);
const wanted = new Set([...FILES.flatMap((f) => asked(read(f))), ...data]);

test('French: every text in the game has a translation, and none is left over', () => {
  assert.ok(wanted.size > 200, `only ${wanted.size} texts found`);
  assert.deepEqual([...wanted].filter((k) => !(k in FR)), [], 'missing'); assert.deepEqual(Object.keys(FR).filter((k) => !wanted.has(k)), [], 'not used any more');
});
test('French: the same values appear in both languages, and every letter can be drawn', () => {
  const font = buildFont(), marks = (s) => (s.match(/\{\d\}/g) || []).sort().join();
  for (const [en, fr] of Object.entries(FR)) { assert.equal(marks(fr), marks(en), en); assert.ok(fr.trim(), en); for (const ch of fr) assert.ok(ch === '\n' || font.at[ch], `${en}: cannot draw ${ch}`); assert.ok(!/[^ \u00a0][!?;:»](?!\S)|  +[!?;:]/.test(fr), `French spacing: ${fr}`); }
});
test('languages: values, fixed spaces, unknown text and going back to English', () => {
  setLang('fr'); assert.equal(tr`Level ${7}`, 'Niveau 7'); assert.equal(tr('Start over?'), 'Tout recommencer\u00a0?'); assert.equal(tr`Travel to: ${'{1} $& ?'}`, 'Voyager vers\u00a0: {1} $& ?');
  missed.clear(); assert.equal(tr('Not in the book'), 'Not in the book'); assert.deepEqual([...missed], ['Not in the book']); missed.clear();
  setLang('en'); assert.equal(tr`Level ${7}`, 'Level 7'); setLang('constructor'); assert.equal(tr('Map'), 'Map'); setLang('en'); assert.deepEqual(Object.keys(LANGS), ['en', 'fr']);
});
test('languages: a French browser starts in French, all others in English', () => {
  for (const q of ['fr', 'fr-FR', 'fr-CA', 'FR']) assert.equal(guessLang(q), 'fr'); for (const q of ['en-US', 'fy', 'frr', 'ar-MA', '', undefined]) assert.equal(guessLang(q), 'en');
});
test('languages: French goals and key hints fit where they are shown', () => {
  const ui = Object.assign(Object.create(UI.prototype), { letters: buildFont() }); setLang('fr');
  const s = newGame(world), goals = [objective(s)]; s.met.push('elder'); goals.push(objective(s)); s.embers = ['forest', 'snow', 'desert', 'swamp']; goals.push(objective(s)); s.king = true; goals.push(objective(s)); s.won = true; goals.push(objective(s));
  for (const g of goals) for (const q of Object.values(QUESTS)) { const lines = [...ui.wrap(g, 112), ...ui.wrap(`${tr(q.name)} ${tr('- return!')}`, 112)]; assert.ok(lines.length <= 6 && lines.every((l) => ui.width(l) <= 112), lines.join(' / ')); }
  for (const k of asked(read('scenes/world.js')).filter((k) => /^(W A S|Left stick|Slide|Space or|A to|Tap |Shift to|B to|E to|Y to|A speech)/.test(k))) assert.ok(ui.width(tr(k)) <= 386, `${tr(k)}: ${ui.width(tr(k))} wide`);
  setLang('en');
});
test('languages: changing language never changes a save', () => {
  const s = { ...newGame(world), met: ['elder', 'z:Whisperwood'] }, en = JSON.stringify(parseSave(JSON.stringify(s), world)); setLang('fr'); assert.equal(JSON.stringify(readFile(JSON.stringify(s), world).state), en); setLang('en');
  // Places are remembered by their English name, and translated only when shown.
  assert.match(read('scenes/world.js'), /name = home \? 'Hearthvale' : BIOME_NAMES\[b\]/); assert.match(read('scenes/world.js'), /label = shrine \? shrine\.name : name;/); assert.match(read('scenes/world.js'), /tag = 'z:' \+ label\.slice/);
});
test('languages: everyone keeps the same voice in every language', () => {
  const faces = [...read('content.js').matchAll(/(?:dialog\(|quest\(G, '\w+', )'(\w+)'/g)].map((m) => m[1]); assert.ok(new Set(faces).size >= 6, faces.join());
  const voice = (name, lang) => { setLang(lang); const rate = [], ui = Object.assign(Object.create(UI.prototype), { t: 0, toasts: [], floats: [], fade: 0, fadeTo: 0, hurt: 0, input: { show() {}, take: () => false, clear() {} }, sound: { play: (_, q) => rate.push(q.rate) } }); ui.dialog('elder', tr(name), 'Hello there'); ui.update(0.06, {}); setLang('en'); return rate[0]; };
  assert.ok(voice('Elder Maren', 'en') > 1); assert.equal(voice('Elder Maren', 'fr'), voice('Elder Maren', 'en'));
});
