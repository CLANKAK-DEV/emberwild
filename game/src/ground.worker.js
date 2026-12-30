// Paints ground chunks off the main thread, so walking into new land never drops a frame.
import { generate } from './rules/worldgen.js';
import { TerrainPainter } from './terrain.js';

let painter = null;
const waiting = [];
const paint = ({ cx, cy }) => {
  try { const buf = painter.paint(cx, cy); postMessage({ cx, cy, buf }, [buf]); } catch (e) { postMessage({ cx, cy, error: String(e) }); }
};

onmessage = async ({ data }) => {
  if (data.seed === undefined) return painter ? paint(data) : waiting.push(data);
  try {
    const [img, atlas] = await Promise.all([
      fetch('../assets/atlas.png').then((r) => r.blob()).then((b) => createImageBitmap(b)),
      fetch('../assets/atlas.json').then((r) => r.json()),
    ]);
    painter = new TerrainPainter(generate(data.seed), img, atlas.frames);
    waiting.splice(0).forEach(paint);
  } catch (e) { postMessage({ error: String(e) }); }
};
