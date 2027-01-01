import test from 'node:test';
import assert from 'node:assert/strict';
import { generate } from '../game/src/rules/worldgen.js';
import * as S from '../game/src/rules/state.js';

const world = generate();
const fresh = (more) => ({ ...S.newGame(world), ...more });
const reload = (s) => S.parseSave(JSON.stringify(s), world);

test('rematches: only a beaten guardian can be called back, and the King only after the ending', () => {
  const s = fresh({ embers: ['snow'] });
  assert.ok(S.canRematch(s, 'snow')); assert.ok(!S.canRematch(s, 'forest')); assert.ok(!S.canRematch(s, 'ash'));
  s.embers = [...S.EMBERS]; s.king = true; assert.ok(!S.canRematch(s, 'ash'), 'the flame must come home first');
  s.won = true; assert.ok(S.canRematch(s, 'ash')); assert.ok(!S.canRematch(s, 'constructor'));
});
test('rematches: each win makes the next one harder, up to strength 5', () => {
  const s = fresh({ embers: [...S.EMBERS], king: true, won: true });
  for (const id of Object.keys(S.BOSSES)) {
    let last = S.bossStats(id, s.embers.length), pay = 0;
    for (let level = 1; level <= S.REMATCH_MAX; level++) {
      assert.equal(S.rematchLevel(s, id), level); const now = S.rematchStats(s, id, level);
      assert.ok(now.maxHp > last.maxHp && now.dmg >= last.dmg && now.dmg <= 8, `${id} ${level}: ${now.maxHp} hp, ${now.dmg} dmg`); last = now;
      const coins = s.coins, won = S.winRematch(s, id, level, 90); assert.ok(won.coins > pay); assert.equal(s.coins, coins + won.coins); pay = won.coins;
    }
    assert.equal(S.rematchLevel(s, id), S.REMATCH_MAX); assert.equal(S.winRematch(s, id, S.REMATCH_MAX, 90).coins, pay); assert.equal(s.again[id].n, S.REMATCH_MAX + 1);
  }
});
test('rematches: the strongest one is a fair fight for a hero at full strength', () => {
  const s = fresh({ embers: [...S.EMBERS], king: true, won: true, level: S.MAX_LEVEL, sword: 3, vessels: S.MAX_VESSELS });
  for (const id of Object.keys(S.BOSSES)) { const q = S.rematchStats(s, id, S.REMATCH_MAX), blows = q.maxHp / S.power(s), hits = S.maxHp(s) / q.dmg; assert.ok(blows > 60 && blows < 140, `${id}: ${blows} blows`); assert.ok(hits >= 8 && hits < 16, `${id}: ${hits} hits`); }
});
test('rematches: a win never changes flames, story or level', () => {
  const s = fresh({ embers: ['forest'] }), was = structuredClone(s); S.winRematch(s, 'forest', 1, 50);
  for (const k of Object.keys(was)) if (k !== 'coins' && k !== 'again') assert.deepEqual(s[k], was[k], k);
});
test('rematches: the best time belongs to the highest strength beaten', () => {
  const s = fresh({ embers: ['forest'] }), win = (level, t) => S.winRematch(s, 'forest', level, t), best = () => s.again.forest.best;
  for (let level = 1; level <= S.REMATCH_MAX; level++) { assert.ok(win(level, 50 + level).record); assert.equal(best(), 50 + level); }
  assert.ok(!win(5, 70).record); assert.equal(best(), 55); assert.ok(!win(5, 55).record, 'the same time is no record'); assert.ok(win(5, 41.26).record); assert.equal(best(), 41.3);
});
test('rematches: times read as minutes, seconds and tenths', () => {
  assert.equal(S.showTime(0), '0:00.0'); assert.equal(S.showTime(9.96), '0:10.0'); assert.equal(S.showTime(84.3), '1:24.3'); assert.equal(S.showTime(59.97), '1:00.0'); assert.equal(S.showTime(754), '12:34.0');
});
test('rematches: saved, kept, and empty for older saves', () => {
  const s = fresh({ embers: ['forest', 'snow'] }); S.winRematch(s, 'forest', 1, 62.4); assert.deepEqual(reload(s).again, { forest: { n: 1, best: 62.4 } });
  const old = fresh({ embers: ['forest'] }); delete old.again; assert.deepEqual(reload(old).again, {}); assert.equal(S.rematchLevel(reload(old), 'forest'), 1);
  const a = S.newGame(world), b = S.newGame(world); S.winRematch(a, 'forest', 1, 5); assert.deepEqual(b.again, {}, 'two adventures share nothing');
});
test('rematches: damaged or edited values are corrected or dropped', () => {
  const put = (again, more = {}) => reload({ ...fresh({ embers: ['forest'], ...more }), again }).again;
  assert.deepEqual(put({ snow: { n: 4, best: 9 } }), {}, 'never beaten'); assert.deepEqual(put({ ash: { n: 1, best: 9 } }, { king: true }), {}, 'before the ending');
  assert.deepEqual(put({ forest: { n: 1e99, best: -5 } }), { forest: { n: 9999, best: 0.1 } }); assert.deepEqual(put({ forest: { n: 2.9, best: 1e99 } }), { forest: { n: 2, best: 5999.9 } });
  for (const bad of [null, 5, 'x', [], { forest: null }, { forest: 3 }, { forest: {} }, { forest: { n: '4', best: 3 } }, { forest: { n: 0, best: 3 } }, { forest: { n: 2, best: null } }, { __proto__: { n: 3 } }, { toString: { n: 3, best: 3 } }]) assert.deepEqual(put(bad), {}, JSON.stringify(bad));
});
