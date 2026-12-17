// One race, step by step, with no graphics. Shared by the game, the Pages
// Functions (to check a posted race) and the live Worker (to judge 1v1).
//
// A race is fully described by: the bike spec, the racer's seed and its
// "tape", the list of inputs by step number:
//   [k, 'g']  gas pressed     [k, 'r']  gas released
//   [k, 's']  shift           [k, 'n']  nitro
// Step k runs at clock k * DT. Inputs on step k are applied before it runs.
import { BIKES, TRACK_LEN, WHEEL_F, WHEEL_R } from './config.js';
import { createRacer, step, launch, shift, useNitro } from './physics.js';

export const DT = 1 / 120;
export const LIGHT_K = [192, 312, 432];   // 3, 2, 1 at 1.6 s, 2.6 s, 3.6 s
export const GREEN_K = 552;               // GO at 4.6 s
export const MAX_K = GREEN_K + 120 * 60;  // a race never needs more than a minute
export const TAPE_MAX = 1500;

// Is this a tape the server will accept?
export function cleanTape(t) {
  if (!Array.isArray(t) || t.length > TAPE_MAX) return null;
  const out = [];
  let last = 0;
  for (const e of t) {
    if (!Array.isArray(e) || e.length !== 2) return null;
    const k = e[0], c = e[1];
    if (!Number.isInteger(k) || k < 1 || k > MAX_K || k < last || 'grsn'.indexOf(c) < 0 || c.length !== 1) return null;
    out.push([k, c]);
    last = k;
  }
  return out;
}

// Applies one step's inputs to a racer. The game and the replays both use this,
// so they can never drift apart.
export function drive(r, k, gas, acts) {
  if (k === GREEN_K) { r.throttle = gas ? 1 : 0; launch(r, k * DT); }
  r.throttle = gas && r.state !== 'finished' ? 1 : 0;
  for (const c of acts) { if (c === 's') shift(r); else if (c === 'n') useNitro(r); }
}

// Drives one racer from a tape, in step with the sim (used for ghosts and checks).
export function tapeDriver(tape) {
  let i = 0, gas = 0;
  return {
    // call once per step, before step(); returns the actions for this step
    pre(r, k) {
      const acts = [];
      while (i < tape.length && tape[i][0] === k) {
        const c = tape[i++][1];
        if (c === 'g') gas = 1; else if (c === 'r') gas = 0; else acts.push(c);
      }
      drive(r, k, gas, acts);
    }
  };
}

// Records the player's inputs while the game runs.
export function tapeRecorder() {
  const tape = [];
  let gas = 0;
  return {
    tape,
    gas(k, on) { on = on ? 1 : 0; if (on !== gas && tape.length < TAPE_MAX) { tape.push([k, on ? 'g' : 'r']); gas = on; } },
    act(k, c) { if (tape.length < TAPE_MAX) tape.push([k, c]); }
  };
}

// Runs a whole race for one racer. -> { finished, et, trap, top, perfect, finishK }
export function simulate(spec, seed, tape) {
  const r = createRacer(spec, 1, seed);
  const drv = tapeDriver(tape);
  for (let k = 1; k <= MAX_K; k++) {
    drv.pre(r, k);
    step(r, DT);
    if (r.state === 'racing' && r.x >= TRACK_LEN) {
      return {
        finished: true, finishK: k,
        et: Math.round((k - GREEN_K) * DT * 1000) / 1000,
        trap: Math.round(r.v * 3.6 * 10) / 10,
        top: Math.round(r.topV * 3.6 * 10) / 10,
        perfect: r.events.filter((e) => e === 'perfect').length,
        events: r.events
      };
    }
  }
  return { finished: false, finishK: null, et: null, trap: 0, top: Math.round(r.topV * 36) / 10, perfect: r.events.filter((e) => e === 'perfect').length, events: r.events };
}

// A shop bike from Admin, in the same shape as the built-in ones.
// Engine sound for a bike with none set yet, guessed from its name.
const SOUND_GUESS = [
  [/rxz|2t\b|2-?stroke|two.?stroke|2.?lejang|y125|125z|nsr|kr150|tzm|vr150|lc ?2t/i, 'rxz'],
  [/y15|y16|ysuku|lc135|lc ?135|135lc|r15/i, 'y15'],
  [/rs150|rs ?150|raider|rsx|gsx.?150|sonic|satria/i, 'rs150'],
  [/racing|ekzos|exhaust/i, 'kapcai_racing'],
  [/cruiser|harley|chopper|bobber|v.?twin|vulcan|shadow|rebel/i, 'vtwin'],
  [/sport|super|ninja|cbr|r1\b|r6\b|gsx.?r|panigale|police|polis|zx|hayabusa/i, 'inline4'],
  [/street|naked|scrambler|twin|cafe|mt.?0|z\d00|duke/i, 'twin'],
  [/endura|enduro|adventure|supermoto|dirt|trail|motard|crf|klx|dual/i, 'thumper']
];
export function guessSound(name) {
  for (const [re, id] of SOUND_GUESS) if (re.test(name || '')) return id;
  return 'ex5';
}

export function bikeFromItem(i) {
  const s = i.spec || {};
  const gears = s.gears === 5 ? [0.26, 0.43, 0.6, 0.8, 1.0] : [0.3, 0.52, 0.76, 1.0];
  const red = s.redline || 9500;
  const col = parseInt(String(s.color || '#c8102e').slice(1), 16);
  return {
    id: i.slug, name: i.name, blurb: i.blurb || '', price: i.price, custom: true, sound: s.sound || guessSound(i.name),
    style: 'kapcai', color: col, accent: 0xf4f4f4, rim: 0x2a2a2e,
    engine: { idle: 1400, redline: red, limiter: red + 500, power: s.power || 2.3 },
    gears, topSpeed: (s.topSpeed || 135) / 3.6, drag: 0.0012, shiftTime: s.shiftTime || 0.22,
    wheelR: 0.29, wheelbase: 1.24,
    rider: { dx: (Number(s.seatX) || 0) / 100, dy: (Number(s.seatY) || 0) / 100, style: s.style || 'auto' },
    model: { url: i.url, length: s.length || 1.92, rotationY: s.rotationY || 0, wheelFront: WHEEL_F, wheelRear: WHEEL_R, exhaust: ['exhaust', 'ekzos', 'muffler'], withRider: false }
  };
}

export const builtinBike = (id) => BIKES.find((b) => b.id === id) || null;
