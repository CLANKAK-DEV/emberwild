import test from 'node:test';
import assert from 'node:assert/strict';

// Just enough of a browser for the real Input class and the real menu code.
const on = {}; globalThis.addEventListener = (n, f) => (on[n] ||= []).push(f); globalThis.matchMedia = () => ({ matches: true });
Object.defineProperty(globalThis, 'navigator', { value: { getGamepads: () => [] }, configurable: true });
const { Input } = await import('../game/src/input.js'), { UI } = await import('../game/src/ui.js'), { layout } = await import('../game/src/touch.js');

function setup() {
  for (const k of Object.keys(on)) delete on[k];
  const own = {}, input = new Input({ addEventListener: (n, f) => { own[n] = f; } }), e = (id, x, y) => ({ pointerId: id, pointerType: 'touch', clientX: x, clientY: y });
  const ui = Object.assign(Object.create(UI.prototype), { input, k: 1, w: 600, h: 270, sound: { play() {} }, toast() {} });
  return { input, ui, wheel: (deltaY, more) => own.wheel?.({ deltaY, deltaMode: 0, ...more }), press: (x, y) => own.pointerdown({ pointerType: 'mouse', button: 0, clientX: x, clientY: y }), down: (id, x, y) => own.pointerdown(e(id, x, y)), move: (id, x, y) => own.pointermove(e(id, x, y)), up: (id, x, y) => on.pointerup.forEach((f) => f(e(id, x, y))),
    // A menu as drawMenu leaves it: rows 30 high from y = 0, volume bars from x = 100 to 200, five rows in view.
    menu: (items) => { const m = { type: 'menu', items, sel: 0, scroll: 0, show: 5 }; m.draw = () => { m.rows = items.map((it, i) => (i < m.scroll || i >= m.scroll + 5 ? { x: -99, y: -99, w: 0, h: 0 } : { x: 0, y: (i - m.scroll) * 30, w: 300, h: 30, ...(it.level && { less: { x: 80, w: 20 }, more: { x: 200, w: 20 }, bar: { x: 100, w: 100 } }) })); }; m.draw(); return m; } };
}
const PAD = layout(600, 270, 1, {});
const volume = () => { const q = { v: 0.5, level: () => q.v, setLevel: (v) => { q.v = v; }, adjust: (d) => { q.v += d / 10; } }; return q; };

test('touch menus: a thumb that lands during a fade drives the stick when play starts', () => {
  const { input, down, move } = setup(); input.show(null); down(1, 90, 200); assert.ok(input.mouse.down);
  input.show(PAD); assert.equal(input.mouse.down, false, 'attacks must not aim at the thumb'); move(1, 140, 200); input.poll(0.016); assert.ok(input.axis().x > 0.9);
});
test('touch menus: a thumb held through a conversation keeps moving the hero after it', () => {
  const { input, down, move, up } = setup(); input.show(PAD); down(1, 90, 200); move(1, 140, 200); input.show(null); input.poll(0.016); assert.equal(input.axis().x, 0);
  input.show(PAD); move(1, 190, 200); input.poll(0.016); assert.ok(input.axis().x > 0.9); up(1, 190, 200); input.poll(0.016); assert.equal(input.axis().x, 0);
});
test('touch menus: a finger waiting on the right never presses a button by itself', () => {
  const { input, down } = setup(), b = PAD.buttons[0]; input.show(null); down(1, b.x, b.y); input.show(PAD); assert.equal(input.isDown('attack'), false); assert.equal(input.take('attack'), false);
});
test('touch menus: buying always takes two taps on the same row', () => {
  const { input, ui, down, up, menu } = setup(); let bought = 0; const item = () => ({ label: 'x', right: 5, note: 'n', pick: () => bought++ }), m = menu([item(), item()]);
  const tap = (y) => { down(1, 50, y); up(1, 50, y); ui.updateMenu(m, input); };
  tap(15); assert.equal(bought, 0, 'the first row is already selected, but not yet tapped'); tap(45); assert.equal(bought, 0); tap(15); assert.equal(bought, 0); tap(15); assert.equal(bought, 1);
});
test('touch menus: the first touch after keys or a gamepad only switches the layout', () => {
  const { input, ui, down, up, menu } = setup(); let picked = 0; const m = menu([{ label: 'a', pick: () => picked++ }]); input.usingTouch = false;
  down(1, 50, 15); up(1, 50, 15); ui.updateMenu(m, input); assert.equal(picked, 0); assert.ok(input.usingTouch); down(2, 50, 15); up(2, 50, 15); ui.updateMenu(m, input); assert.equal(picked, 1);
});
test('touch menus: swiping up over a volume bar scrolls and leaves the volume alone', () => {
  const { input, ui, down, move, up, menu } = setup(), q = volume(), m = menu([{ label: 'v', ...q, level: q.level, setLevel: q.setLevel }, ...Array.from({ length: 9 }, () => ({ label: 'r', pick() {} }))]);
  down(1, 120, 25); ui.updateMenu(m, input); for (let y = 20; y > -80; y -= 5) { move(1, 121, y); ui.updateMenu(m, input); m.draw(); } up(1, 121, -80); ui.updateMenu(m, input);
  assert.equal(q.v, 0.5); assert.ok(m.scroll >= 2, `scrolled ${m.scroll}`);
});
test('touch menus: a sideways drag sets the volume, and nothing jumps when the finger lifts', () => {
  const { input, ui, down, move, up, menu } = setup(), q = volume(), m = menu([{ label: 'v', ...q, level: q.level, setLevel: q.setLevel }, ...Array.from({ length: 9 }, () => ({ label: 'r', pick() {} }))]);
  down(1, 120, 15); ui.updateMenu(m, input); for (let i = 1; i <= 14; i++) { move(1, 120 + i * 5, 15 - i * 4); ui.updateMenu(m, input); } assert.equal(q.v, 0.9);
  up(1, 190, -41); for (let i = 0; i < 4; i++) ui.updateMenu(m, input); assert.equal(m.scroll, 0); assert.equal(m.sel, 0); assert.equal(q.v, 0.9);
});
test('touch menus: a tap on a volume bar still sets it', () => {
  const { input, ui, down, up, menu } = setup(), q = volume(), m = menu([{ label: 'v', ...q, level: q.level, setLevel: q.setLevel }]); down(1, 175, 15); ui.updateMenu(m, input); up(1, 175, 15); ui.updateMenu(m, input); assert.equal(q.v, 0.8);
});
test('touch menus: notices wait while the phone is upright', () => {
  const { ui } = setup(), game = { upright: { matches: true }, player: {}, state: { embers: [] } }; Object.assign(ui, { t: 0, modal: null, toasts: [{ t: 0 }], banner: { t: 0 }, floats: [], fade: 0, fadeTo: 0, hurt: 0 });
  ui.update(1, game); assert.equal(ui.toasts[0].t, 0); assert.equal(ui.banner.t, 0); game.upright.matches = false; ui.update(1, game); assert.equal(ui.toasts[0].t, 1); assert.equal(ui.banner.t, 1);
});

// A browser opens its file chooser only from inside a real click or key press, never a frame later.
test('file rows: a tap waits for the browser\'s own click', () => {
  const { input, ui, down, up, menu } = setup(); let n = 0; const m = ui.modal = menu([{ label: 'Load', real: true, pick: () => n++ }, { label: 'b', pick() {} }]);
  down(1, 50, 15); up(1, 50, 15); ui.updateMenu(m, input); assert.equal(n, 0, 'not from a frame'); ui.gesture(true); assert.equal(n, 1); ui.gesture(true); assert.equal(n, 1, 'once per tap');
  down(1, 50, 15); up(1, 50, 15); ui.gesture(true); assert.equal(n, 2, 'also when the click comes before the next frame');
});
test('file rows: letting go outside the row cancels', () => {
  const { input, ui, down, up, menu } = setup(); let n = 0; const m = ui.modal = menu([{ label: 'Load', real: true, pick: () => n++ }]);
  down(1, 50, 15); up(1, 50, 15); ui.updateMenu(m, input); input.mouse.y = 250; ui.gesture(true); assert.equal(n, 0); input.mouse.y = 15; ui.gesture(true); assert.equal(n, 0);
});
test('file rows: the Enter key and a gamepad work too, and other menus are left alone', () => {
  const { input, ui, menu } = setup(); let n = 0, k = 0; const m = ui.modal = menu([{ label: 'Load', real: true, pick: () => n++ }]); input.usingTouch = false;
  input.press('accept'); ui.gesture(false); assert.equal(n, 1); ui.gesture(false); assert.equal(n, 1);
  input.usingPad = true; input.press('attack'); ui.updateMenu(m, input); assert.equal(n, 2);
  ui.modal = menu([{ label: 'x', pick: () => k++ }]); input.usingPad = false; input.press('accept'); ui.gesture(false); assert.equal(k, 0, 'ordinary rows still wait for the frame'); ui.updateMenu(ui.modal, input); assert.equal(k, 1); ui.modal = null; ui.gesture(true);
});
test('file rows: a key never opens what an earlier, unfinished press was on', () => {
  const { input, ui, down, up, menu } = setup(); let n = 0; const m = ui.modal = menu([{ label: 'Load', real: true, pick: () => n++ }]);
  down(1, 50, 15); up(1, 50, 15); ui.updateMenu(m, input); input.press('down'); ui.gesture(false); assert.equal(n, 0);
});
test('file rows: the mouse takes over from a gamepad', () => {
  const { input, ui, press, menu } = setup(); let n = 0; const m = ui.modal = menu([{ label: 'Load', real: true, pick: () => n++ }]); input.usingPad = true;
  press(50, 15); ui.updateMenu(m, input); assert.equal(n, 0, 'waits for the click'); ui.gesture(true); assert.equal(n, 1);
});
test('file rows: a second chooser does not lose the file picked in the first', async () => {
  const made = []; globalThis.document = { createElement: () => { const q = { files: [], click() {}, remove() {} }; made.push(q); return q; }, body: { append() {} } };
  const { pickText } = await import('../game/src/files.js'), got = [], read = (t) => got.push(t); pickText(10, read); pickText(10, read);
  made[0].files = [{ size: 2, text: async () => 'ok' }]; made[0].onchange(); made[1].files = [{ size: 11, text: async () => 'big' }]; made[1].onchange(); await new Promise((r) => setTimeout(r, 5)); assert.deepEqual(got.sort(), [null, 'ok'].sort()); delete globalThis.document;
});
test('mouse menus: the wheel scrolls a long list to its end and back', () => {
  const { input, ui, wheel, menu } = setup(), m = menu(Array.from({ length: 9 }, (_, i) => ({ label: `row ${i}` }))); input.usingTouch = false; m.draw();
  const turn = (...a) => { wheel(...a); ui.updateMenu(m, input); m.draw(); }, h = ui.rowH();
  turn(h * 2); assert.equal(m.scroll, 2); assert.ok(m.sel >= 2, 'the chosen row stays in view'); turn(h * 50); assert.equal(m.scroll, 4); input.clear(); turn(-h * 50); assert.equal(m.scroll, 0);
  input.clear(); turn(1, { deltaMode: 1 }); assert.equal(m.scroll, 1, 'Firefox counts lines'); input.clear(); turn(h * 3, { ctrlKey: true }); assert.equal(m.scroll, 1, 'Ctrl and the wheel zoom the page');
});
