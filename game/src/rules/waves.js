// The Tide Queen's waves: a line of water that crosses her court, with one gap. Pure numbers, measured from the middle of the court.
/** Seconds of warning, speeds in px/s, half the gap and half the crest in px, where a wave starts (share of the ring), and how far the gap may lie from the hero. */
export const WAVE = { warn: 0.8, slow: 95, fast: 130, half: 24, thick: 8, from: 0.97, near: 30, far: 62 };

/** A wave that travels in direction a. Its gap is never where the hero stands, but always close enough to reach on foot. pick is 0..1. */
export function makeWave(a, x, y, rim, pick) {
  const v = y * Math.cos(a) - x * Math.sin(a), off = WAVE.near + ((pick * 2) % 1) * (WAVE.far - WAVE.near), side = v < 0 ? -1 : 1;
  return { a, gap: v + (pick >= 0.5 && Math.abs(v) + off <= 60 ? side : -side) * off, at: -rim * WAVE.from, wait: WAVE.warn, speed: WAVE.slow };
}
/** Is a body at (x, y) on the crest? */
export function waveHits(w, x, y) {
  return Math.abs(x * Math.cos(w.a) + y * Math.sin(w.a) - w.at) < WAVE.thick && Math.abs(y * Math.cos(w.a) - x * Math.sin(w.a) - w.gap) > WAVE.half - 5;
}
