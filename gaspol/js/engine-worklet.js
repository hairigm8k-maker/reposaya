// Single-cylinder four-stroke engine voice (AudioWorklet).
// One combustion every two crank turns (rpm / 120 Hz). Each firing sends a
// pressure pulse down the exhaust: a short thump, the pipe's resonance and a
// little hiss. Pulses overlap at high rpm, which gives the kapcai "buzz".
// Off throttle the pulses go weak and uneven and the pipe pops now and then.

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
    this.pulses = [];           // [age(s), amp, pipeHz, decay]
    this.tick = 0;              // valve-train tick, once per crank turn
    this.lp = 0; this.lp2 = 0; this.hp = 0; this.prev = 0;
    this.seed = 1234567;
    this.rpmS = 1400; this.loadS = 0;
  }

  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }

  process(_in, outputs, p) {
    const out = outputs[0][0];
    if (!out) return true;
    const sr = sampleRate, dt = 1 / sr;
    const rpmT = p.rpm[0], loadT = p.load[0], gain = p.gain[0], pipe = p.pipe[0];
    const TAU = Math.PI * 2;

    for (let i = 0; i < out.length; i++) {
      // smooth the controls per sample so changes never click
      this.rpmS += (rpmT - this.rpmS) * 0.0025;
      this.loadS += (loadT - this.loadS) * 0.003;
      const rpm = this.rpmS, load = this.loadS;
      const fire = rpm / 120;

      this.phase += fire * dt;
      if (this.phase >= 1) {
        this.phase -= 1;
        // cycle-to-cycle variation: bigger when lean / off throttle
        const jitter = 1 + (this.rnd() - 0.5) * (0.18 + (1 - load) * 0.5);
        let amp = (0.32 + load * 0.75) * jitter;
        if (load < 0.15 && this.rnd() < 0.08) amp *= 0.25;                      // weak / skipped firing
        const decay = 0.0042 + 0.0035 * (1 - Math.min(1, rpm / 11000));         // shorter at high rpm
        this.pulses.push([0, amp, pipe * (0.96 + this.rnd() * 0.08), decay, 0]);
        if (load < 0.08 && rpm > 4200 && this.rnd() < 0.05) this.pulses.push([0, 1.6, pipe * 0.55, 0.012, 1]); // overrun pop
        if (this.pulses.length > 10) this.pulses.shift();
      }
      // mechanical tick once per crank turn
      this.tick += (rpm / 60) * dt;
      let mech = 0;
      if (this.tick >= 1) { this.tick -= 1; this.pulses.push([0, 0.06, 2600, 0.0009, 2]); }

      let s = 0;
      for (let k = this.pulses.length - 1; k >= 0; k--) {
        const q = this.pulses[k];
        const t = q[0];
        const env = Math.exp(-t / q[3]);
        if (env < 0.002) { this.pulses.splice(k, 1); continue; }
        if (q[4] === 2) mech += q[1] * env * (this.rnd() * 2 - 1);
        else {
          const thump = Math.sin(TAU * 55 * t) * Math.exp(-t / (q[3] * 2.4)) * 0.9;
          const ring = Math.sin(TAU * q[2] * t) + 0.45 * Math.sin(TAU * q[2] * 2.17 * t + 1.3) + 0.2 * Math.sin(TAU * q[2] * 3.9 * t);
          const hiss = (this.rnd() * 2 - 1) * Math.exp(-t / 0.0016) * (q[4] === 1 ? 2.2 : 0.5);
          s += q[1] * (thump + ring * env + hiss);
        }
        q[0] = t + dt;
      }
      s += mech;

      // exhaust + intake character: soft clip harder under load, then tone shaping
      const drive = 1.2 + load * 2.2;
      s = Math.tanh(s * drive) / Math.tanh(drive);
      const cut = 0.12 + load * 0.22 + Math.min(1, rpm / 12000) * 0.25;   // brighter when revving under load
      this.lp += (s - this.lp) * cut;
      this.lp2 += (this.lp - this.lp2) * (cut * 1.4);
      // remove DC / rumble below ~30 Hz
      this.hp = 0.996 * (this.hp + this.lp2 - this.prev);
      this.prev = this.lp2;
      out[i] = this.hp * gain;
    }
    for (let ch = 1; ch < outputs[0].length; ch++) outputs[0][ch].set(out);
    return true;
  }
}

registerProcessor('gaspol-engine', Engine);
