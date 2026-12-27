// Engine voice (AudioWorklet). Every firing sends a pressure pulse down the
// exhaust: a short thump, the pipe's resonance and a little hiss. Pulses
// overlap at high rpm, which gives a kapcai its "buzz".
// The preset (js/sounds.js, sent with port.postMessage) sets the engine type:
// two- or four-stroke, how many cylinders and when they fire, the pipe, and
// how rough, raspy or deep it sounds. Off throttle the firings go weak and
// uneven and the pipe pops now and then.

const DEFAULT = {
  stroke: 4, fires: [0], pipe: 175, rise: 0, band: 0, thump: 55, thumpAmt: 0.9, ring: 1, hiss: 0.5,
  decay: 1, drive: 1, bright: 0.9, mech: 0.06, rough: 1, pops: 0.03, whine: 0, level: 1
};

class Engine extends AudioWorkletProcessor {
  static get parameterDescriptors() {
    return [
      { name: 'rpm', defaultValue: 1400, minValue: 300, maxValue: 16000, automationRate: 'k-rate' },
      { name: 'load', defaultValue: 0, minValue: 0, maxValue: 1, automationRate: 'k-rate' },
      { name: 'gain', defaultValue: 0, minValue: 0, maxValue: 2, automationRate: 'k-rate' },
      { name: 'pipe', defaultValue: 190, minValue: 60, maxValue: 600, automationRate: 'k-rate' }
    ];
  }

  constructor() {
    super();
    this.phase = 0;
    this.pulses = [];           // [age(s), amp, pipeHz, decay, kind 0 firing | 1 pop | 2 tick]
    this.tick = 0;              // valve-train tick, once per crank turn
    this.whineP = 0;
    this.lp = 0; this.lp2 = 0; this.hp = 0; this.prev = 0;
    this.seed = 1234567;
    this.rpmS = 1400; this.loadS = 0;
    this.s = DEFAULT; this.redline = 9500; this.levelS = 1;
    this.port.onmessage = (e) => {
      const m = e.data || {};
      if (m.sound) this.s = Object.assign({}, DEFAULT, m.sound);
      if (m.redline) this.redline = m.redline;
    };
  }

  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }

  fire(rpm, load, fireRate) {
    const s = this.s;
    const r01 = Math.min(1, rpm / this.redline);
    // cycle-to-cycle variation: bigger when lean / off throttle, and at idle for lumpy engines
    const wob = (0.18 + (1 - load) * 0.5) * s.rough * (rpm < 2500 ? 1.4 : 1);
    let amp = (0.32 + load * 0.75) * (1 + (this.rnd() - 0.5) * wob);
    // weak / skipped firing off throttle; a two-stroke "four-strokes" (ring-ding) at low rpm
    const skip = s.stroke === 2 ? (load < 0.25 && rpm < 5000 ? 0.35 : 0.04) : (load < 0.15 ? 0.08 : 0);
    if (this.rnd() < skip) amp *= 0.2;
    // on the pipe: a two-stroke wakes up near the top of the rev range
    let pipe = s.pipe + s.rise * rpm / 1000;
    if (s.band > 0) {
      const on = Math.min(1, Math.max(0, (r01 - s.band) / 0.18)) * (0.4 + load * 0.6);
      amp *= 1 + on * 0.55;
      pipe *= 1 + on * 0.35;
    }
    // each pulse must die before the next one lands, or many cylinders turn to mush
    // but always long enough to ring through most of one pipe cycle, or a deep pipe goes silent
    const decay = Math.max(Math.min((0.0042 + 0.0035 * (1 - r01)) * s.decay, 0.55 / fireRate), 0.9 / pipe);
    // the low "chug" too: if it outlasts the gap to the next firing the chugs merge into a
    // steady push the filters remove, and the engine goes quiet at high rpm
    const thumpTau = Math.min(decay * 2.4, 0.45 / fireRate);
    this.pulses.push([0, amp, pipe * (0.96 + this.rnd() * 0.08), decay, 0, thumpTau]);
    // overrun: a pop now and then (racing pipes and two-strokes crackle a lot)
    if (load < 0.08 && rpm > 3500 && this.rnd() < s.pops) {
      const pd = 0.008 + this.rnd() * 0.008;
      this.pulses.push([0, 1.2 + this.rnd() * 0.8, pipe * (0.45 + this.rnd() * 0.2), pd, 1, pd * 2.4]);
    }
    if (this.pulses.length > 18) this.pulses.shift();
  }

  process(_in, outputs, p) {
    const out = outputs[0][0];
    if (!out) return true;
    const sr = sampleRate, dt = 1 / sr;
    const rpmT = p.rpm[0], loadT = p.load[0], gain = p.gain[0];
    const s = this.s, fires = s.fires;
    const TAU = Math.PI * 2;

    for (let i = 0; i < out.length; i++) {
      // smooth the controls per sample so changes never click
      this.rpmS += (rpmT - this.rpmS) * 0.0025;
      this.loadS += (loadT - this.loadS) * 0.003;
      this.levelS += (s.level - this.levelS) * 0.0005;
      const rpm = this.rpmS, load = this.loadS;
      const cycleHz = rpm / (s.stroke === 2 ? 60 : 120);
      const fireRate = cycleHz * fires.length;

      // fire each cylinder as the cycle passes its point
      const p0 = this.phase, p1 = p0 + cycleHz * dt;
      for (let f = 0; f < fires.length; f++) {
        const at = fires[f];
        if ((p0 < at && at <= p1) || (p1 >= 1 && at <= p1 - 1)) this.fire(rpm, load, fireRate);
      }
      this.phase = p1 >= 1 ? p1 - 1 : p1;

      // mechanical tick once per crank turn
      this.tick += (rpm / 60) * dt;
      let mech = 0;
      if (this.tick >= 1) { this.tick -= 1; if (s.mech > 0) this.pulses.push([0, s.mech, 2600, 0.0009, 2]); }

      let v = 0;
      for (let k = this.pulses.length - 1; k >= 0; k--) {
        const q = this.pulses[k];
        const t = q[0];
        const env = Math.exp(-t / q[3]);
        if (env < 0.002) { this.pulses.splice(k, 1); continue; }
        if (q[4] === 2) mech += q[1] * env * (this.rnd() * 2 - 1);
        else {
          const thump = Math.sin(TAU * s.thump * t) * Math.exp(-t / q[5]) * s.thumpAmt;
          const ring = Math.sin(TAU * q[2] * t) + 0.45 * Math.sin(TAU * q[2] * 2.17 * t + 1.3) + 0.2 * Math.sin(TAU * q[2] * 3.9 * t);
          const hiss = (this.rnd() * 2 - 1) * Math.exp(-t / 0.0016) * (q[4] === 1 ? 2.2 : s.hiss);
          v += q[1] * (thump + ring * env * s.ring + hiss);
        }
        q[0] = t + dt;
      }
      v += mech;

      // gear / cam whine that climbs with rpm
      if (s.whine > 0) {
        this.whineP += (rpm / 60) * 7.3 * dt;
        if (this.whineP > 1) this.whineP -= 1;
        v += Math.sin(TAU * this.whineP) * s.whine * Math.min(1, rpm / 9000) * (0.3 + load * 0.7);
      }

      // exhaust + intake character: soft clip harder under load, then tone shaping
      const drive = (1.2 + load * 2.2) * s.drive;
      v = Math.tanh(v * drive) / Math.tanh(drive);
      const cut = Math.min(0.95, (0.12 + load * 0.22 + Math.min(1, rpm / 12000) * 0.25) * s.bright);   // brighter when revving under load
      this.lp += (v - this.lp) * cut;
      this.lp2 += (this.lp - this.lp2) * Math.min(0.98, cut * 1.4);
      // remove DC / rumble below ~30 Hz
      this.hp = 0.996 * (this.hp + this.lp2 - this.prev);
      this.prev = this.lp2;
      out[i] = this.hp * gain * this.levelS;
    }
    for (let ch = 1; ch < outputs[0].length; ch++) outputs[0][ch].set(out);
    return true;
  }
}

registerProcessor('gaspol-engine', Engine);
