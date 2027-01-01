// Start-up: loads the art, builds the island and hands over to the world scene.
import Phaser from '../vendor/phaser.esm.min.js';
import { generate } from './rules/worldgen.js';
import { Input } from './input.js';
import { Sound } from './audio.js';
import { UI } from './ui.js';
import { LANGS, guessLang, setLang, tr } from './lang.js';
import { World } from './scenes/world.js';

const boot = document.getElementById('boot'), uiCanvas = document.getElementById('ui');
const fail = (e) => { console.error(e); boot.hidden = false; boot.className = 'error'; boot.textContent = tr`Emberwild could not start.\n${e?.message || e}\nReload the page to try again.`; };

function loadSettings() {
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const s = { music: 0.6, sfx: 0.8, shake: !calm, flash: !calm, easy: false, lang: guessLang(navigator.language) };
  try {
    const raw = JSON.parse(localStorage.getItem('emberwild.settings')) || {};
    for (const k of ['music', 'sfx']) if (Number.isFinite(raw[k])) s[k] = Math.min(1, Math.max(0, raw[k]));
    for (const k of ['shake', 'flash', 'easy']) if (typeof raw[k] === 'boolean') s[k] = raw[k];
    if (Object.keys(LANGS).includes(raw.lang)) s.lang = raw.lang;
  } catch { /* keep the defaults */ }
  return s;
}
/** Sets the language of the game and of the page around it. The page keeps its English text, so it can change back. */
function speak(lang) {
  setLang(lang); document.documentElement.lang = lang; const game = document.getElementById('game');
  for (const q of document.querySelectorAll('#boot, #turn p')) { q.dataset.en ??= q.textContent; if (!q.classList.contains('error')) q.textContent = tr(q.dataset.en); }
  game.dataset.en ??= game.getAttribute('aria-label'); game.setAttribute('aria-label', tr(game.dataset.en));
}
const image = (src) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error(tr`Missing file: ${src}`)); i.src = src; });

/** Canvas size in device pixels (even, so the picture never lands on half pixels) and an integer zoom. */
function measure() {
  const dpr = window.devicePixelRatio || 1;
  const w = Math.max(320, Math.floor((innerWidth * dpr) / 2) * 2), h = Math.max(200, Math.floor((innerHeight * dpr) / 2) * 2);
  return { w, h, dpr, zoom: Math.max(1, Math.min(Math.floor(w / 400), Math.floor(h / 225))) };
}

const settings = loadSettings(); speak(settings.lang);
try {
  const [atlas, data, font] = await Promise.all([
    image('assets/atlas.png'), fetch('assets/atlas.json').then((r) => { if (!r.ok) throw new Error(tr`Missing file: ${'atlas.json'}`); return r.json(); }), image('assets/font.png'),
  ]);
  const input = new Input(uiCanvas), sound = new Sound(settings), size = measure();
  const upright = matchMedia('(orientation: portrait) and (pointer: coarse) and (max-width: 600px)'); // style.css asks to turn the phone
  const ui = new UI(uiCanvas, atlas, data.frames, font, input, sound);
  const world = generate();
  input.onFirst = () => sound.start().catch((e) => console.warn('Sound is off:', e));
  const scene = new World({ world, atlas, atlasData: data, input, sound, ui, settings, size, upright, onLang: () => speak(settings.lang), onReady: () => { boot.hidden = true; }, onFail: fail });
  const game = new Phaser.Game({
    type: Phaser.WEBGL, parent: 'game', width: size.w, height: size.h, backgroundColor: '#141b1b', scene,
    antialias: false, antialiasGL: false, pixelArt: false, roundPixels: false, banner: false, audio: { noAudio: true },
    input: { keyboard: false, mouse: false, touch: false, gamepad: false }, scale: { mode: Phaser.Scale.NONE, zoom: 1 / size.dpr },
    render: { powerPreference: 'high-performance' },
  });
  const fit = () => { const s = measure(); game.scale.setZoom(1 / s.dpr); game.scale.resize(s.w, s.h); scene.fit(s); };
  let timer = 0;
  addEventListener('resize', () => { clearTimeout(timer); timer = setTimeout(fit, 60); });
  uiCanvas.addEventListener('click', () => ui.gesture(true)); addEventListener('keydown', () => ui.gesture(false));
  addEventListener('touchend', () => sound.wake());
  document.addEventListener('visibilitychange', () => { sound.pause(document.hidden); if (document.hidden) scene.onHide(); });
  addEventListener('pagehide', () => scene.save());
  // The online build (tools/build.mjs) sets import.meta.release, which removes this line.
  if (!import.meta.release && new URLSearchParams(location.search).has('debug')) window.ember = { game, scene, input, ui };
} catch (e) { fail(e); }
