// Cooking: what each fish does once it is cooked at a campfire. One meal works at a time, and its clock runs only while playing.
import { B } from './tiles.js';
import { FISH, fishFor } from './fish.js';

/**
 * Each land has its own kind of meal: [kind, strength of the common fish, strength of the shy one].
 * heal: quarter hearts a minute. quick, roll, sword: percent. ward: quarter hearts taken off a hit.
 * luck: times as many lucky hits. rise: hearts left after the one fall it saves you from.
 */
const LANDS = { [B.MEADOW]: ['heal', 4, 8], [B.FOREST]: ['quick', 10, 18], [B.SNOW]: ['ward', 1, 2], [B.DESERT]: ['luck', 2, 3], [B.SWAMP]: ['roll', 15, 30], [B.ASH]: ['sword', 12, 22], [B.COAST]: ['rise', 2, 5] };
export const MEALS = Object.fromEntries(FISH.map((f) => { const [kind, a, b] = LANDS[f.land]; return [f.id, { kind, n: f.when ? b : a, time: f.when ? 300 : 180 }]; }));

export const mealPower = (s, kind) => (s.meal && MEALS[s.meal.id].kind === kind ? MEALS[s.meal.id].n : 0);
/** Cooks one fish from the basket. It takes the place of any meal still working. */
export function cookFish(s, id) {
  if (!s.basket[id]) return false;
  if (!--s.basket[id]) delete s.basket[id];
  s.meal = { id, t: MEALS[id].time }; return true;
}
/** Runs the clock. True at the moment the meal wears off. */
export function tickMeal(s, dt) { if (!s.meal || (s.meal.t -= dt) > 0) return false; s.meal = null; return true; }
/** Reads the meal of an untrusted save. */
export function readMeal(raw, s) {
  const q = raw.meal, f = q && typeof q === 'object' && fishFor(s).find((o) => o.id === q.id);
  if (f && Number.isFinite(q.t) && q.t > 0) s.meal = { id: f.id, t: Math.min(MEALS[f.id].time, q.t) };
}
