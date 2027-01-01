// Sound effects through Web Audio, music through two crossfading media elements. Nothing plays before the first input.
const SFX = ['slash1', 'slash2', 'slash3', 'roll', 'hit1', 'hit2', 'hurt', 'kill', 'boom', 'slam', 'fire', 'ignite', 'cut', 'splash', 'coin', 'pickup', 'power', 'heal', 'shoot', 'magic', 'move', 'accept', 'cancel', 'voice', 'alert', 'hop', 'stone', 'level', 'secret', 'success', 'over'];

export class Sound {
  constructor(settings) { this.set = settings; this.ctx = null; this.buf = {}; this.last = {}; this.track = null; this.want = null; this.fades = []; }

  async start() {
    if (this.ctx) return;
    this.ctx = new AudioContext();
    this.master = this.ctx.createDynamicsCompressor(); // keeps many hits at once from clipping
    this.master.connect(this.ctx.destination);
    if (this.want) this.music(this.want);
    await Promise.all(SFX.map(async (n) => {
      try { const r = await fetch(`assets/sfx/${n}.wav`); this.buf[n] = await this.ctx.decodeAudioData(await r.arrayBuffer()); } catch (e) { console.warn('Sound unavailable:', n, e); }
    }));
  }

  play(name, { vol = 1, rate = 1, vary = 0.06, gap = 0.045 } = {}) {
    const b = this.buf[name];
    if (!b || !this.set.sfx || vol <= 0.02) return;
    const now = this.ctx.currentTime;
    if (now - (this.last[name] ?? -1) < gap) return; // the same sound never stacks on itself
    this.last[name] = now;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = b; s.playbackRate.value = rate * (1 + (Math.random() * 2 - 1) * vary);
    g.gain.value = Math.min(1, vol) * this.set.sfx * 0.6;
    s.connect(g).connect(this.master); s.start();
  }

  music(name) {
    this.want = name;
    if (!this.ctx || this.track?.name === name) return;
    if (this.track) this.fades.push(this.track);
    if (!name) { this.track = null; return; } // silence
    const el = new Audio(`assets/music/${name}.ogg`);
    el.loop = true; el.volume = 0;
    this.track = { name, el, v: 0 };
    el.volume = 0.5; // iPhones ignore this, so there the music goes through the sound mixer instead
    if (el.volume !== 0.5) { const g = this.ctx.createGain(); g.gain.value = 0; this.ctx.createMediaElementSource(el).connect(g).connect(this.ctx.destination); this.track.gain = g.gain; this.track.out = g; }
    el.volume = 0; el.play().catch(() => {}); // a phone may refuse outside a touch; wake() tries again
  }

  /** Phones stop sound after a call or in the background, and start new music only during a touch. */
  wake() { if (!this.ctx) return; if (this.ctx.state !== 'running') this.ctx.resume().catch(() => {}); if (this.track?.el.paused && !document.hidden) this.track.el.play().catch(() => {}); }
  update(dt) {
    const loud = (f, v) => { if (f.gain) f.gain.value = v; else f.el.volume = v; };
    const max = this.set.music ** 1.5 * 0.7; // curved, so every step of the setting can be heard
    if (this.track) { this.track.v = Math.min(1, this.track.v + dt / 1.6); loud(this.track, this.track.v * max); }
    this.fades = this.fades.filter((f) => {
      f.v -= dt / 1.2;
      if (f.v > 0) { loud(f, f.v * max); return true; }
      f.el.pause(); f.out?.disconnect(); f.el.removeAttribute('src'); return false;
    });
  }
  pause(on) { for (const f of this.fades) if (on) f.el.pause(); else f.el.play().catch(() => {}); if (!this.track) return; if (on) this.track.el.pause(); else this.track.el.play().catch(() => {}); }
}
