// Keyboard, mouse and gamepad merged into named actions. Movement uses physical key positions (event.code), so the
// same keys work as WASD on QWERTY and ZQSD on AZERTY without any setting.
const KEYS = {
  KeyW: 'up', ArrowUp: 'up', KeyS: 'down', ArrowDown: 'down', KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'attack', KeyJ: 'attack', ShiftLeft: 'roll', ShiftRight: 'roll', KeyK: 'roll', KeyE: 'interact', Enter: 'accept', NumpadEnter: 'accept',
  KeyR: 'potion', KeyF: 'bolt', Tab: 'map', Escape: 'pause', KeyP: 'pause', Backspace: 'back',
};
const PAD = { 0: 'attack', 1: 'roll', 2: 'bolt', 3: 'interact', 4: 'potion', 5: 'roll', 8: 'map', 9: 'pause', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
const BUFFER = 0.16; // seconds a press stays valid, so inputs during animations are not lost

export class Input {
  constructor(target) {
    this.held = new Map(); this.queue = new Map(); this.mouse = { x: 0, y: 0, moved: false, clicked: false, down: false };
    this.stick = { x: 0, y: 0 }; this.padHeld = new Set(); this.onFirst = null; this.usingPad = false;
    addEventListener('keydown', (e) => {
      const a = KEYS[e.code] || (e.key.toLowerCase() === 'm' ? 'map' : null);
      if (!a || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault(); this.first(); this.usingPad = false;
      if (!e.repeat) { this.held.set(e.code, a); this.press(a); } else if (['up', 'down', 'left', 'right'].includes(a)) this.queue.set('nav:' + a, 0.05);
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    addEventListener('blur', () => { this.held.clear(); this.mouse.down = false; });
    target.addEventListener('pointermove', (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.moved = true; });
    target.addEventListener('pointerdown', (e) => {
      this.first(); this.mouse.x = e.clientX; this.mouse.y = e.clientY;
      if (e.button === 0) { this.mouse.down = this.mouse.clicked = true; this.queue.set('click', BUFFER); this.held.set('mouse', 'attack'); this.press('attack'); }
      if (e.button === 2) this.press('roll');
    });
    addEventListener('pointerup', () => { this.mouse.down = false; this.held.delete('mouse'); });
    target.addEventListener('contextmenu', (e) => e.preventDefault());
  }
  first() { if (this.onFirst) { const f = this.onFirst; this.onFirst = null; f(); } }
  press(a) { this.queue.set(a, BUFFER); if (['up', 'down', 'left', 'right'].includes(a)) this.queue.set('nav:' + a, BUFFER); }

  poll(dt) {
    for (const [k, t] of this.queue) if (t - dt <= 0) this.queue.delete(k); else this.queue.set(k, t - dt);
    const pad = [...(navigator.getGamepads?.() || [])].find((p) => p && p.connected && p.mapping === 'standard');
    this.stick.x = this.stick.y = 0;
    if (!pad) { this.padHeld.clear(); return; }
    const [x, y] = pad.axes, m = Math.hypot(x, y);
    if (m > 0.25) { this.stick.x = x / Math.max(1, m); this.stick.y = y / Math.max(1, m); this.usingPad = true; }
    const now = new Set();
    pad.buttons.forEach((b, i) => { if (b.pressed && PAD[i]) now.add(PAD[i]); });
    if (Math.abs(y) > 0.6) now.add(y < 0 ? 'nav:up' : 'nav:down');
    if (Math.abs(x) > 0.6) now.add(x < 0 ? 'nav:left' : 'nav:right');
    for (const a of now) if (!this.padHeld.has(a)) { this.usingPad = true; this.first(); a.startsWith('nav:') ? this.queue.set(a, BUFFER) : this.press(a); }
    this.padHeld = now;
  }
  /** True once per press; consumes it. */
  take(...actions) { let hit = false; for (const a of actions) if (this.queue.delete(a)) hit = true; return hit; }
  isDown(a) { if (this.padHeld.has(a)) return true; for (const v of this.held.values()) if (v === a) return true; return false; }
  axis() {
    let x = (this.isDown('right') ? 1 : 0) - (this.isDown('left') ? 1 : 0), y = (this.isDown('down') ? 1 : 0) - (this.isDown('up') ? 1 : 0);
    if (!x && !y) return { x: this.stick.x, y: this.stick.y };
    const m = Math.hypot(x, y); return { x: x / m, y: y / m };
  }
  clear() { this.queue.clear(); }
}
