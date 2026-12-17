// Drag physics. No Three.js here: the same file runs in the browser, in Pages
// Functions and in the live-race Worker, so a race can be replayed exactly.
// Everything random comes from the racer's own seeded generator.

// mulberry32: small, fast, identical in every JS engine
export function rng(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const newSeed = () => (Math.random() * 4294967296) >>> 0;

export function torque(n) {
  const x = Math.max(0, n);
  const rise = Math.sin(Math.min(x / 0.78, 1) * Math.PI / 2);
  return 0.5 + 0.5 * rise - (x > 0.8 ? (x - 0.8) * 1.1 : 0);
}

export function createRacer(spec, perf = 1, seed = newSeed()) {
  return {
    spec, perf, seed, rand: rng(seed), x: 0, v: 0, a: 0, rpm: spec.engine.idle, gear: 0,
    state: 'staged', throttle: 0, shiftT: 0, nitro: 1, nitroT: 0,
    spinT: 0, bogT: 0, boostT: 0, clutchN: 0, clutchT: 0, limT: 0,
    launchClock: null, finishClock: null, trapV: 0, topV: 0, jump: false, events: []
  };
}

export const gearTop = (r, g = r.gear) => r.spec.topSpeed * r.spec.gears[g];
export const lastGear = r => r.gear >= r.spec.gears.length - 1;

export function launch(r, clock) {
  if (r.state !== 'staged') return;
  const n = r.rpm / r.spec.engine.redline;
  r.state = 'racing';
  r.launchClock = clock;
  r.clutchN = Math.min(n, 1);
  r.clutchT = 0.55;
  if (!r.throttle || n < 0.3) { r.bogT = 0.8; r.events.push('bog'); }
  else if (n > (r.spec.spinN ?? 0.85)) { r.spinT = 0.9; r.events.push('spin'); }
  else if (n >= 0.55) r.events.push('launch');
  else { r.bogT = 0.35; r.events.push('soft'); }
}

export function shift(r) {
  if (r.state !== 'racing' || r.shiftT > 0 || lastGear(r)) return;
  const n = r.rpm / r.spec.engine.redline;
  let q = 'early';
  if (r.limT >= 0.18) q = 'late';
  else if (n >= 0.88) q = 'perfect';
  else if (n >= 0.75) q = 'good';
  r.shiftT = r.spec.shiftTime * (q === 'perfect' ? 0.6 : 1);
  if (q === 'perfect') r.boostT = 0.6;
  r.gear++;
  r.limT = 0;
  r.events.push(q);
}

export function useNitro(r) {
  if (r.state === 'racing' && r.nitro > 0 && r.nitroT <= 0) {
    r.nitro--;
    r.nitroT = 2.6;
    r.events.push('nitro');
  }
}

export function step(r, dt) {
  const s = r.spec, e = s.engine;
  if (r.state === 'staged') {
    const tgt = r.throttle ? e.limiter : e.idle;
    r.rpm += (tgt - r.rpm) * Math.min(1, dt * (r.throttle ? 2.2 : 3));
    if (r.rpm > e.limiter - 60) r.rpm = e.limiter - 350;
    return;
  }
  const wheelN = r.v / gearTop(r);
  if (r.clutchT > 0) r.clutchT -= dt;
  const slip = r.clutchT > 0 ? r.clutchT / 0.55 : 0;
  const n = Math.max(wheelN, r.clutchN * slip);
  const lim = e.limiter / e.redline;
  let a = 0;
  if (r.state === 'racing') {
    if (r.shiftT > 0) r.shiftT -= dt;
    else if (r.throttle) {
      if (wheelN >= lim) r.limT += dt;
      else a = e.power * torque(n) / s.gears[r.gear];
    }
    if (r.spinT > 0) { r.spinT -= dt; a *= s.spinMul ?? 0.45; }
    if (r.bogT > 0) { r.bogT -= dt; a *= 0.5; }
    if (r.boostT > 0) { r.boostT -= dt; a *= 1.12; }
    if (r.nitroT > 0) { r.nitroT -= dt; a = a * 1.5 + 1.2; }
    a = Math.min(a, 9) * r.perf;
    a -= s.drag * r.v * r.v + (r.v > 0.1 ? s.roll ?? 0.12 : 0);
  } else {
    a = -(5 + s.drag * r.v * r.v);
  }
  r.v = Math.max(0, r.v + a * dt);
  r.a = a;
  r.x += r.v * dt;
  r.topV = Math.max(r.topV, r.v);
  let target = Math.max(e.idle, n * e.redline);
  if (r.state === 'racing' && r.throttle && r.shiftT <= 0 && wheelN >= lim - 0.02) target -= r.rand() * 400;
  r.rpm += (target - r.rpm) * Math.min(1, dt * 18);
}
