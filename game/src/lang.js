// The game's words. English lives in the code and is the key; other languages look their version up here.
// Use tr('Text') or tr`Text with ${value}`. Saves and ids always keep the English text, so a save works in every language.
import { FR } from './fr.js';

// French puts a space before : ; ! ? and inside « ». It must not break there, so it becomes a fixed space.
const fixed = (s) => s.replace(/ ([:;!?»])/g, '\u00a0$1').replace(/« /g, '«\u00a0');
const BOOKS = new Map([['fr', new Map(Object.entries(FR).map(([k, v]) => [k, fixed(v)]))]]);
export const LANGS = { en: 'English', fr: 'Français' };
/** English texts that were asked for and have no translation. Checks read it; players never see it. */
export const missed = new Set();
let book = null;

export function setLang(id) { book = BOOKS.get(id) ?? null; }
/** The language to start with: French for a browser set to French, otherwise English. */
export const guessLang = (tag) => (/^fr\b/i.test(tag || '') ? 'fr' : 'en');
export function tr(text, ...values) {
  const key = typeof text === 'string' ? text : text.reduce((a, part, i) => `${a}{${i - 1}}${part}`);
  let out = key; if (book) { out = book.get(key); if (out === undefined) { missed.add(key); out = key; } }
  return values.length ? out.replace(/\{(\d)\}/g, (_, i) => values[i]) : out;
}
