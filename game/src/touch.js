// Touch controls: where the stick and buttons sit, and what each finger is doing. No drawing and no browser code here,
// so tests can run it. Positions are in interface pixels; k is how many CSS pixels one of those covers.

/** Sizes are chosen in CSS pixels, because fingers do not shrink with the screen. */
export function layout(w, h, k, { talk = false, bolt = false } = {}) {
  const u = (px) => px / k, at = (a, right, bottom, d) => ({ a, x: w - u(right), y: h - u(bottom), r: u(d / 2) }), top = u(20);
  const buttons = [at('attack', 50, 50, 70), at('roll', 128, 42, 54), at('potion', 42, 128, 48)];
  if (bolt) buttons.push(at('bolt', 106, 106, 48));
  if (talk) buttons.push(at('interact', 166, 100, 50));
  // Left of the flames, which start 118 pixels from the right edge.
  buttons.push({ a: 'pause', x: w - 122 - top, y: 3 + top, r: top }, { a: 'map', x: w - 128 - top * 3, y: 3 + top, r: top });
  return { w, h, stick: { x: u(74), y: h - u(70), r: u(50) }, buttons };
}

export class Touch {
  /** press(action) is called once for each button press. */
  constructor(press) { this.press = press; this.pad = null; this.fingers = new Map(); this.stick = { x: 0, y: 0 }; }
  /** Called every frame with the current layout, or null while a menu is open. */
  show(pad) {
    this.pad = pad;
    for (const [id, f] of this.fingers) if (!pad || (f.a && !pad.buttons.some((b) => b.a === f.a) && f.a !== 'map')) this.up(id);
  }
  down(id, x, y) {
    if (!this.pad) return false;
    const { w, buttons } = this.pad; let hit = null, best = 1.35; // a little outside still counts
    for (const b of buttons) { const d = Math.hypot(x - b.x, y - b.y) / b.r; if (d < best) { best = d; hit = b.a; } }
    if (!hit && x > w - 61 && y < 62) hit = 'map'; // the small map itself
    if (hit) { this.fingers.set(id, { a: hit }); this.press(hit); return true; }
    if (x < w * 0.45 && !this.thumb()) { this.fingers.set(id, { x, y, tx: x, ty: y }); return true; }
    return false;
  }
  /** Takes over a thumb that was already down. Only for the stick, so no button is ever pressed by surprise. */
  adopt(id, x, y) { if (this.pad && x < this.pad.w * 0.45 && !this.thumb()) this.fingers.set(id, { x, y, tx: x, ty: y }); }
  move(id, x, y) {
    const f = this.fingers.get(id); if (!f || f.a) return;
    const R = this.pad.stick.r; let dx = x - f.x, dy = y - f.y; const d = Math.hypot(dx, dy);
    if (d > R) { f.x = x - (dx / d) * R; f.y = y - (dy / d) * R; dx = x - f.x; dy = y - f.y; } // the base follows the thumb
    f.tx = x; f.ty = y;
    const m = Math.min(d, R) / R, v = m < 0.18 ? 0 : Math.min(1, m / 0.6) / m / R;
    this.stick.x = dx * v; this.stick.y = dy * v;
  }
  up(id) { const f = this.fingers.get(id); if (!f) return; this.fingers.delete(id); if (!f.a) this.stick.x = this.stick.y = 0; }
  isDown(a) { for (const f of this.fingers.values()) if (f.a === a) return true; return false; }
  /** The finger on the stick, for drawing. */
  thumb() { for (const f of this.fingers.values()) if (!f.a) return f; return null; }
}
