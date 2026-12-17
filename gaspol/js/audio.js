// Game sound with Web Audio, no sound files:
//  - engine-worklet.js synthesises each bike's single-cylinder engine
//  - tyre screech and wind come from filtered noise
// Older browsers without AudioWorklet get a simple oscillator engine.

const WORKLET = new URL('./engine-worklet.js', import.meta.url).href;

export class EngineAudio {
  constructor() { this.ctx = null; this.muted = false; this.ready = false; }

  start() {
    if (this.ctx) { this.ctx.resume?.(); return; }
    try {
      const C = window.AudioContext || window.webkitAudioContext;
      const c = this.ctx = new C({ latencyHint: 'interactive' });
      this.out = c.createGain(); this.out.gain.value = this.muted ? 0 : 0.6;
      // a touch of compression keeps the launch and nitro from clipping
      const comp = c.createDynamicsCompressor();
      comp.threshold.value = -14; comp.ratio.value = 4; comp.attack.value = 0.004; comp.release.value = 0.2;
      this.out.connect(comp); comp.connect(c.destination);

      const n = c.createBuffer(1, c.sampleRate * 2, c.sampleRate), d = n.getChannelData(0);
      let b = 0;
      for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b = 0.97 * b + 0.03 * w; d[i] = w * 0.6 + b * 2; }
      this.noise = n;

      this.wind = this.loop(c, 'lowpass', 500, 0.7);
      this.screech = this.loop(c, 'bandpass', 2300, 6);
      this.screechLfo = c.createOscillator(); this.screechLfo.frequency.value = 7;
      const lg = c.createGain(); lg.gain.value = 260; this.screechLfo.connect(lg); lg.connect(this.screech.f.frequency); this.screechLfo.start();

      if (c.audioWorklet) {
        c.audioWorklet.addModule(WORKLET).then(() => {
          this.me = this.voice(c, 0, 1);
          this.rival = this.voice(c, -0.55, 0.45);
          this.ready = true;
        }).catch(() => this.fallback(c));
      } else this.fallback(c);
    } catch (e) { this.ctx = null; }
  }

  loop(c, type, freq, q) {
    const s = c.createBufferSource(); s.buffer = this.noise; s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = c.createGain(); g.gain.value = 0;
    s.connect(f); f.connect(g); g.connect(this.out); s.start();
    return { f, g };
  }

  voice(c, pan, level) {
    const node = new AudioWorkletNode(c, 'gaspol-engine', { numberOfOutputs: 1, outputChannelCount: [1] });
    const p = c.createStereoPanner ? c.createStereoPanner() : null;
    const g = c.createGain(); g.gain.value = level;
    node.connect(g);
    if (p) { p.pan.value = pan; g.connect(p); p.connect(this.out); } else g.connect(this.out);
    return { node, g, P: node.parameters };
  }

  fallback(c) {
    const g = c.createGain(); g.gain.value = 0;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900;
    const o = c.createOscillator(); o.type = 'sawtooth'; o.connect(g); g.connect(lp); lp.connect(this.out); o.start();
    this.fb = { o, g, lp };
    this.ready = true;
  }

  // player engine. load 0..1 = throttle; on = false fades it out (lobby)
  set(rpm, load, on = true) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    if (this.me) {
      this.me.P.get('rpm').setTargetAtTime(Math.max(300, rpm), t, 0.01);
      this.me.P.get('load').setTargetAtTime(load, t, 0.02);
      this.me.P.get('gain').setTargetAtTime(on ? 0.55 : 0, t, 0.15);
    } else if (this.fb) {
      this.fb.o.frequency.setTargetAtTime(rpm / 60, t, 0.03);
      this.fb.lp.frequency.setTargetAtTime(400 + rpm * 0.1 + load * 900, t, 0.05);
      this.fb.g.gain.setTargetAtTime(on ? 0.08 + load * 0.12 : 0, t, 0.08);
    }
  }

  // rival engine; level falls off with distance between the bikes
  setRival(rpm, load, level) {
    if (!this.rival) return;
    const t = this.ctx.currentTime;
    this.rival.P.get('rpm').setTargetAtTime(Math.max(300, rpm * 1.015), t, 0.01);
    this.rival.P.get('load').setTargetAtTime(load, t, 0.02);
    this.rival.P.get('gain').setTargetAtTime(level * 0.5, t, 0.1);
  }

  // speed01 drives wind, spin01 the tyre screech
  setRoad(speed01, spin01) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    this.wind.g.gain.setTargetAtTime(speed01 * speed01 * 0.22, t, 0.2);
    this.wind.f.frequency.setTargetAtTime(300 + speed01 * 1400, t, 0.2);
    this.screech.g.gain.setTargetAtTime(spin01 * 0.16, t, 0.04);
  }

  // short noise hit: shift clunk, nitro whoosh
  burst(freq = 1200, dur = 0.12, vol = 0.4) {
    if (!this.ctx || this.muted || !this.noise) return;
    const c = this.ctx, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.8;
    g.gain.setValueAtTime(vol, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(); s.stop(c.currentTime + dur);
  }

  // gearbox: a dull metallic clunk
  clunk() {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.08);
    g.gain.setValueAtTime(0.35, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.12);
    this.burst(3200, 0.05, 0.12);
  }

  // match found: a rising rush of air, then a deep hit when VS lands
  whoosh() {
    if (!this.ctx || this.muted || !this.noise) return;
    const c = this.ctx, t = c.currentTime, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = this.noise; s.loop = true; f.type = 'bandpass'; f.Q.value = 1.2;
    f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(4200, t + 0.5);
    g.gain.setValueAtTime(0.001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.42); g.gain.exponentialRampToValueAtTime(0.001, t + 0.56);
    s.connect(f); f.connect(g); g.connect(this.out); s.start(t); s.stop(t + 0.6);
  }
  impact() {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(120, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.45);
    g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6);
    o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.62);
    this.burst(900, 0.25, 0.5);
  }

  beep(freq, dur = 0.15) {
    if (!this.ctx || this.muted) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.frequency.value = freq; o.type = 'square';
    g.gain.setValueAtTime(0.1, c.currentTime); g.gain.exponentialRampToValueAtTime(0.001, c.currentTime + dur);
    o.connect(g); g.connect(this.out); o.start(); o.stop(c.currentTime + dur);
  }

  setMuted(m) {
    this.muted = m;
    if (this.out) this.out.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.05);
  }
}
