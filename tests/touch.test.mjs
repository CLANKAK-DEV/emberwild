import test from 'node:test';
import assert from 'node:assert/strict';
import { layout, Touch } from '../game/src/touch.js';

// Interface size in game pixels, and how many screen pixels (CSS) one of them covers, on common phones held sideways.
const PHONES = [['small iPhone', 445, 250, 1.5], ['iPhone', 507, 234, 5 / 3], ['iPhone with browser bars', 633, 255, 4 / 3], ['Android with browser bars', 600, 228, 4 / 3], ['tablet', 512, 384, 2]];
const all = { talk: true, bolt: true };
const make = (state = all) => { const pressed = [], t = new Touch((a) => pressed.push(a)); t.show(layout(600, 270, 4 / 3, state)); return { t, pressed, at: (a) => t.pad.buttons.find((b) => b.a === a) }; };

test('touch: every button is big enough for a finger, on screen, and clear of the others', () => {
  for (const [name, w, h, k] of PHONES) {
    const { buttons, stick } = layout(w, h, k, all), rings = [...buttons, { a: 'stick', ...stick }];
    for (const b of rings) {
      assert.ok(b.r * 2 * k >= 40, `${name}: ${b.a} is ${Math.round(b.r * 2 * k)} px`);
      assert.ok(b.x - b.r >= 0 && b.x + b.r <= w && b.y - b.r >= 0 && b.y + b.r <= h, `${name}: ${b.a} leaves the screen`);
      for (const c of rings) if (b !== c) assert.ok(Math.hypot(b.x - c.x, b.y - c.y) >= b.r + c.r, `${name}: ${b.a} touches ${c.a}`);
    }
    // The small map (52 wide, top right) and the health plate (top left) stay visible.
    for (const b of rings) { assert.ok(b.x + b.r < w - 61 || b.y - b.r > 62, `${name}: ${b.a} covers the map`); assert.ok(b.x - b.r > 160 || b.y - b.r > 50, `${name}: ${b.a} covers the hearts`); }
  }
});

test('touch: talk and bolt show only when they can be used', () => {
  const names = (s) => layout(600, 270, 4 / 3, s).buttons.map((b) => b.a);
  assert.deepEqual(names({}).sort(), ['attack', 'map', 'pause', 'potion', 'roll']);
  assert.ok(names({ talk: true }).includes('interact')); assert.ok(names({ bolt: true }).includes('bolt'));
});

test('touch: the stick starts under the thumb, has a dead zone, and never goes past full speed', () => {
  const { t } = make(), R = t.pad.stick.r;
  t.down(1, 100, 150); assert.deepEqual(t.stick, { x: 0, y: 0 });
  t.move(1, 100 + R * 0.1, 150); assert.deepEqual(t.stick, { x: 0, y: 0 });
  t.move(1, 100 + R * 0.9, 150); assert.ok(Math.abs(t.stick.x - 1) < 1e-9 && t.stick.y === 0);
  t.move(1, 100 + R * 5, 150 + R * 5); assert.ok(Math.abs(Math.hypot(t.stick.x, t.stick.y) - 1) < 1e-9);
  t.move(1, 100 + R * 4, 150 + R * 5); assert.ok(t.stick.x < 0 || t.stick.x < 0.75, 'the base follows the thumb, so turning back answers at once');
  t.up(1); assert.deepEqual(t.stick, { x: 0, y: 0 });
});

test('touch: moving and fighting work at the same time, with each finger on its own', () => {
  const { t, pressed, at } = make(), a = at('attack'), r = at('roll');
  t.down(1, 80, 200); t.move(1, 80, 100); t.down(2, a.x, a.y);
  assert.ok(t.stick.y < -0.9); assert.ok(t.isDown('attack')); assert.deepEqual(pressed, ['attack']);
  t.down(3, r.x, r.y); assert.deepEqual(pressed, ['attack', 'roll']);
  t.up(2); assert.ok(!t.isDown('attack')); assert.ok(t.isDown('roll')); assert.ok(t.stick.y < -0.9);
});

test('touch: a finger a little beside a button still counts, and the nearest button wins', () => {
  const { t, pressed, at } = make(), b = at('potion');
  t.down(1, b.x, b.y - b.r * 1.2); assert.deepEqual(pressed, ['potion']);
  t.down(2, 330, 120); assert.deepEqual(pressed, ['potion'], 'an empty spot does nothing');
});

test('touch: tapping the small map opens the map', () => { const { t, pressed } = make(); t.down(1, 600 - 30, 30); assert.deepEqual(pressed, ['map']); });

test('touch: opening a menu lets go of everything', () => {
  const { t, pressed, at } = make(), a = at('attack');
  t.down(1, 80, 200); t.move(1, 200, 200); t.down(2, a.x, a.y); t.show(null);
  assert.deepEqual(t.stick, { x: 0, y: 0 }); assert.ok(!t.isDown('attack'));
  t.move(1, 10, 10); assert.deepEqual(t.stick, { x: 0, y: 0 }); assert.equal(t.down(3, a.x, a.y), false); assert.deepEqual(pressed, ['attack']);
});

test('touch: a held button that disappears is released', () => {
  const { t, at } = make(), b = at('interact'); t.down(1, b.x, b.y); assert.ok(t.isDown('interact'));
  t.show(layout(600, 270, 4 / 3, {})); assert.ok(!t.isDown('interact'));
});
