// Upgrades (bought with coins) and tuning (free) for each bike a rider owns.
// No imports: the game, the Pages Functions and the live Worker all use this,
// so a tuned race replays exactly the same on the server.
//
// setup = { parts: { exhaust: 0-3, ecu: 0-3, tyres: 0-3, clutch: 0-3 },
//           tune:  { sprocket: -3..3, gearing: -2..2, limiter: 200..900, tyre: 0..3 } }

export const MAX_LVL = 3;

export const PARTS = {
  exhaust: {
    name: 'Racing exhaust', icon: 'i-exhaust',
    blurb: 'Free-flow pipe. More power across the rev range.',
    stages: ['Stock pipe', 'Open can', 'Racing full system', 'Drag pipe'],
    price: [400, 1100, 2600]
  },
  ecu: {
    name: 'Carb & ECU', icon: 'i-chip',
    blurb: 'Bigger carb or a remapped ECU. More power and a higher redline.',
    stages: ['Stock', 'Bigger jets', 'Racing carb', 'Full remap'],
    price: [500, 1300, 3000]
  },
  tyres: {
    name: 'Drag tyres', icon: 'i-tyre',
    blurb: 'Softer rubber. Less wheelspin and a wider launch window.',
    stages: ['Street', 'Sport', 'Semi slick', 'Drag slick'],
    price: [300, 900, 2000]
  },
  clutch: {
    name: 'Clutch & quickshifter', icon: 'i-gearbox',
    blurb: 'Stiffer springs and a quickshifter. Faster gear changes.',
    stages: ['Stock', 'Racing springs', 'Racing clutch', 'Quickshifter'],
    price: [350, 1000, 2400]
  }
};
export const PART_IDS = Object.keys(PARTS);

export const TUNES = {
  sprocket: {
    name: 'Final drive', unit: 'teeth', min: -3, max: 3, step: 1, def: 0,
    lo: 'Top speed', hi: 'Pull',
    blurb: 'A bigger rear sprocket pulls harder but runs out of speed sooner.'
  },
  gearing: {
    name: 'Gear spacing', unit: '', min: -2, max: 2, step: 1, def: 0,
    lo: 'Close', hi: 'Wide',
    blurb: 'Wide: a short first gear for the launch, bigger rev drops. Close: revs stay up, softer launch.'
  },
  limiter: {
    name: 'Rev limiter', unit: 'rpm', min: 200, max: 900, step: 100, def: 500,
    lo: 'Early cut', hi: 'Late cut',
    blurb: 'How far past the redline the engine may rev before it cuts. Power falls off up there.'
  },
  tyre: {
    name: 'Tyre pressure', unit: 'psi', min: 0, max: 3, step: 1, def: 0,
    lo: 'Hard', hi: 'Soft',
    blurb: 'Softer tyres grip at the launch but roll slower down the strip.'
  }
};
export const TUNE_IDS = Object.keys(TUNES);

const int = (v, lo, hi, d) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d;
};

// Any input -> a valid setup (unknown keys dropped, numbers clamped).
export function cleanSetup(raw) {
  const s = raw && typeof raw === 'object' ? raw : {};
  const p = s.parts && typeof s.parts === 'object' ? s.parts : {};
  const t = s.tune && typeof s.tune === 'object' ? s.tune : {};
  const parts = {}, tune = {};
  for (const id of PART_IDS) parts[id] = int(p[id], 0, MAX_LVL, 0);
  for (const id of TUNE_IDS) {
    const d = TUNES[id];
    const v = int(t[id], d.min, d.max, d.def);
    tune[id] = d.min + Math.round((v - d.min) / d.step) * d.step;
  }
  return { parts, tune };
}
export const cleanTune = (raw) => cleanSetup({ tune: raw }).tune;
export const cleanParts = (raw) => cleanSetup({ parts: raw }).parts;
export const stockSetup = () => cleanSetup(null);

export function isStock(setup) {
  const s = cleanSetup(setup);
  return PART_IDS.every((id) => !s.parts[id]) && TUNE_IDS.every((id) => s.tune[id] === TUNES[id].def);
}

const r4 = (x) => Math.round(x * 10000) / 10000;

// The bike as it races with this setup. A stock setup returns the bike itself,
// so old ghosts and records replay exactly as before.
export function applySetup(bike, setup) {
  if (!bike) return bike;
  const s = cleanSetup(setup);
  if (isStock(s)) return bike;
  const P = s.parts, T = s.tune;
  const e = bike.engine;
  const rev = 200 * P.ecu;
  const power = e.power * (1 + 0.035 * P.exhaust) * (1 + 0.02 * P.ecu) * (1 + 0.03 * T.sprocket);
  const n = bike.gears.length;
  const gears = bike.gears.map((g, i) => (i === n - 1 ? g : r4(Math.max(0.16, Math.pow(g, 1 + 0.12 * T.gearing)))));
  return Object.assign({}, bike, {
    engine: Object.assign({}, e, { redline: e.redline + rev, limiter: e.redline + rev + T.limiter, power: r4(power) }),
    gears,
    topSpeed: r4(bike.topSpeed * (1 - 0.035 * T.sprocket)),
    shiftTime: r4(Math.max(0.1, bike.shiftTime * (1 - 0.1 * P.clutch))),
    spinMul: r4(0.45 + 0.1 * P.tyres),
    spinN: r4(0.85 + 0.02 * P.tyres + 0.025 * T.tyre),
    roll: r4(0.12 + 0.04 * T.tyre),
    setup: s
  });
}

// What the next stage of a part costs, or null when it is maxed.
export const partPrice = (id, lvl) => (PARTS[id] && lvl < MAX_LVL ? PARTS[id].price[lvl] : null);
