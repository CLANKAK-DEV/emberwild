import test from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../game/src/rules/worldgen.js';
import * as S from '../game/src/rules/state.js';

const world = generate();
const fresh = (more) => ({ ...S.newGame(world), ...more });
const reload = (s) => S.parseSave(JSON.stringify(s), world);

test('easy: hits do half the damage, never none, and Normal is unchanged', () => {
  for (let dmg = 1; dmg <= 12; dmg++) { assert.equal(S.wound(dmg, false), dmg); const q = S.wound(dmg, true); assert.ok(Number.isInteger(q) && q >= 1 && q >= dmg / 2 && q < dmg / 2 + 1, `${dmg} becomes ${q}`); }
});
test('easy: offered once, on the third fall to the same guardian', () => {
  const s = fresh(); assert.equal(S.offerEasy(s, 'forest', false), false); assert.equal(S.offerEasy(s, 'snow', false), false); assert.equal(S.offerEasy(s, 'forest', false), false); assert.equal(S.offerEasy(s, 'snow', false), false);
  assert.equal(S.offerEasy(s, 'forest', false), true); assert.equal(S.offerEasy(s, 'forest', false), false); assert.equal(S.offerEasy(s, 'snow', false), false, 'only once in an adventure');
});
test('easy: never offered to someone who already plays on Easy', () => {
  const s = fresh(); for (let i = 0; i < 5; i++) assert.equal(S.offerEasy(s, 'forest', true), false); assert.equal(S.offerEasy(s, 'forest', false), true, 'back on Normal and still losing');
});
test('easy: falls are saved, older saves start at none, and bad values are dropped', () => {
  const s = fresh(); S.offerEasy(s, 'forest', false); S.offerEasy(s, 'forest', false); const back = reload(s); assert.deepEqual(back.falls, { forest: 2 }); assert.equal(S.offerEasy(back, 'forest', false), true); assert.equal(S.offerEasy(reload(back), 'forest', false), false, 'the offer is remembered');
  const old = fresh(); delete old.falls; assert.deepEqual(reload(old).falls, {}); assert.notEqual(S.newGame(world).falls, S.newGame(world).falls);
  for (const bad of [null, 3, 'x', [], { forest: 'a' }, { forest: -2 }, { forest: 0.5 }, { forest: null }, { toString: 4 }, { nobody: 2 }]) assert.deepEqual(reload({ ...fresh(), falls: bad }).falls, {}, JSON.stringify(bad));
  assert.deepEqual(reload({ ...fresh(), falls: { ash: 1e99 } }).falls, { ash: 999 });
});
