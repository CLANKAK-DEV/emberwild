import { Touch } from './touch.js';
// Keyboard, mouse, gamepad and touch merged into named actions. Movement uses physical key positions (event.code), so the
// same keys work as WASD on QWERTY and ZQSD on AZERTY without any setting.
const KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'attack', KeyJ: 'attack', ShiftLeft: 'roll', ShiftRight: 'roll', KeyK: 'roll', KeyE: 'interact', Enter: 'accept', NumpadEnter: 'accept',
  KeyR: 'potion', KeyF: 'bolt', Tab: 'map', Escape: 'pause', KeyP: 'pause', Backspace: 'back',
};
const PAD = { 0: 'attack', 1: 'roll', 2: 'bolt', 3: 'interact', 4: 'potion', 5: 'roll', 8: 'map', 9: 'pause', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const SLIP = 10; // CSS pixels a finger may slide and still count as a tap
const BUFFER = 0.16; // seconds a press stays valid, so inputs during animations are not lost

export class Input {
  constructor(target) {
    this.held = new Map(); this.queue = new Map(); this.mouse = { x: 0, y: 0, moved: false, clicked: false, down: false };
    this.stick = { x: 0, y: 0 }; this.padHeld = new Set(); this.onFirst = null; this.usingPad = false;
    // On a phone the touch layout shows from the start; elsewhere it appears with the first touch.
    this.usingTouch = matchMedia('(pointer: coarse)').matches; this.touch = new Touch((a) => this.press(a)); this.k = 1; this.finger = null; this.scroll = 0; this.spots = new Map(); // spots: where every finger on the glass is
    addEventListener('keydown', (e) => {
      const a = KEYS[e.code] || (e.key.toLowerCase() === 'm' ? 'map' : null);
      if (!a || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); this.first(); this.usingPad = this.usingTouch = false;
      if (!e.repeat) { this.held.set(e.code, a); this.press(a); } else if (['up', 'down', 'left', 'right'].includes(a)) this.queue.set('nav:' + a, 0.05);
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => { this.held.clear(); this.mouse.down = false; this.finger = null; this.spots.clear(); this.touch.show(null); });
    target.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse') return this.fingerMove(e); this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.moved = true; });
    target.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse') return this.fingerDown(e);
      this.first(); this.usingPad = this.usingTouch = false; this.mouse.x = e.clientX; this.mouse.y = e.clientY;
      if (e.button === 0) { this.mouse.down = this.mouse.clicked = true; this.queue.set('click', BUFFER); this.held.set('mouse', 'attack'); this.press('attack'); }
      if (e.button === 2) this.press('roll');
    });
    addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') return this.fingerUp(e, true); this.mouse.down = false; this.held.delete('mouse'); });
    addEventListener('pointercancel', (e) => this.fingerUp(e, false));
    addEventListener('touchend', () => this.first()); // phones allow sound only once a finger lifts
    target.addEventListener('contextmenu', (e) => e.preventDefault());
    target.addEventListener('wheel', (e) => { if (!e.ctrlKey) this.scroll += e.deltaY * (e.deltaMode ? 20 : 1); }, { passive: true }); // long lists; Ctrl and the wheel zoom the page
  }
  /** While playing, fingers go to the stick and buttons. In menus one finger taps on release, or drags to scroll. */
  fingerDown(e) {
    const quiet = !this.usingTouch; // menus grow for fingers, so the touch that causes it must not choose a row that moves
    this.usingTouch = true; this.usingPad = false; this.spots.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.touch.pad) { this.touch.down(e.pointerId, e.clientX / this.k, e.clientY / this.k); return; }
    if (this.finger) return;
    this.finger = { id: e.pointerId, x: e.clientX, y: e.clientY, drag: '', quiet }; this.scroll = 0;
    this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.down = true;
  }
  fingerMove(e) {
    const f = this.finger, s = this.spots.get(e.pointerId); if (s) { s.x = e.clientX; s.y = e.clientY; }
    if (f?.id !== e.pointerId) { if (this.touch.pad) this.touch.move(e.pointerId, e.clientX / this.k, e.clientY / this.k); return; }
    const dx = Math.abs(e.clientX - f.x), dy = Math.abs(e.clientY - f.y);
    // Sideways takes hold of a volume bar; up and down scrolls the list.
    if (!f.drag && Math.hypot(dx, dy) > SLIP) { f.drag = dx > dy ? 'side' : 'list'; if (dx > dy && !f.quiet) { this.grab = { x: f.x, y: f.y }; this.queue.set('grab', BUFFER); } f.y = e.clientY; }
    if (f.drag === 'list') { this.scroll += f.y - e.clientY; f.y = e.clientY; }
    this.mouse.x = e.clientX; this.mouse.y = e.clientY;
  }
  fingerUp(e, tap) {
    this.spots.delete(e.pointerId); this.touch.up(e.pointerId); const f = this.finger; if (f?.id !== e.pointerId) return;
    this.finger = null; this.mouse.down = false;
    if (tap && !f.drag && !f.quiet && !this.touch.pad) this.queue.set('click', BUFFER);
  }
  /** The touch layout for this frame, or null in menus and fades. A thumb that is already down takes the stick at once. */
  show(pad) {
    const fresh = pad && !this.touch.pad; this.touch.show(pad); if (!fresh) return;
    if (this.finger) { this.finger = null; this.mouse.down = false; }
    for (const [id, s] of this.spots) this.touch.adopt(id, s.x / this.k, s.y / this.k);
  }
  first() { if (this.onFirst) { const f = this.onFirst; this.onFirst = null; f(); } }
  press(a) { this.queue.set(a, BUFFER); if (['up', 'down', 'left', 'right'].includes(a)) this.queue.set('nav:' + a, BUFFER); }

  poll(dt) {
    for (const [k, t] of this.queue) if (t - dt <= 0) this.queue.delete(k); else this.queue.set(k, t - dt);
    const pad = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected && p.mapping === 'standard');
    this.stick.x = this.stick.y = 0;
    if (this.touch.pad) { this.stick.x = this.touch.stick.x; this.stick.y = this.touch.stick.y; }
    if (!pad) { this.padHeld.clear(); return; }
    const [x, y] = pad.axes, m = Math.hypot(x, y);
    if (m > 0.25) { this.stick.x = x / Math.max(1, m); this.stick.y = y / Math.max(1, m); this.usingPad = true; this.usingTouch = false; }
    const now = new Set();
    pad.buttons.forEach((b, i) => { if (b.pressed && PAD[i]) now.add(PAD[i]); });
    if (Math.abs(y) > 0.6) now.add(y < 0 ? 'nav:up' : 'nav:down');
    if (Math.abs(x) > 0.6) now.add(x < 0 ? 'nav:left' : 'nav:right');
    for (const a of now) if (!this.padHeld.has(a)) { this.usingPad = true; this.usingTouch = false; this.first(); a.startsWith('nav:') ? this.queue.set(a, BUFFER) : this.press(a); }
    this.padHeld = now;
  }
  /** True once per press; consumes it. */
  take(...actions) { let hit = false; for (const a of actions) if (this.queue.delete(a)) hit = true; return hit; }
  isDown(a) { if (this.padHeld.has(a) || this.touch.isDown(a)) return true; for (const v of this.held.values()) if (v === a) return true; return false; }
  axis() {
    let x = (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0), y = (this.isDown('down') ? 1 : 0) - (this.isDown('up') ? 1 : 0);
    if (!x && !y) return { x: this.stick.x, y: this.stick.y };
    const m = Math.hypot(x, y); return { x: x / m, y: y / m };
  }
  /** The words that fit the controls in use. */
  say(keys, pad, touch) { return this.usingTouch ? touch : this.usingPad ? pad : keys; }
  clear() { this.queue.clear(); this.scroll = 0; }
}
