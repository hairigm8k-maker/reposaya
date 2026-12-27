// ============================================================
//  GASPOL settings
//  Bikes, riders, locations, banners and music.
//  Model files are optimised by `node tools/optimize.mjs` (see models/README.md).
// ============================================================

export const WHEEL_F = ['wheel_front', 'front_wheel', 'roda_depan', 'wheelf', 'frontwheel'];
export const WHEEL_R = ['wheel_rear', 'rear_wheel', 'roda_belakang', 'wheelr', 'rearwheel', 'backwheel', 'back_wheel'];

export const BIKES = [
  {
    id: 'kapcai110',
    name: 'EX5 110',
    style: 'kapcai',
    blurb: 'Smooth 110cc four-stroke. Easy to ride and forgiving on the shifts.',
    color: 0xc8102e,
    accent: 0xf4f4f4,
    rim: 0x2a2a2e,
    engine: { idle: 1400, redline: 9500, limiter: 10000, power: 2.3 },
    sound: 'ex5',
    gears: [0.30, 0.52, 0.76, 1.0],   // speed ratio per gear (1.0 = top gear)
    topSpeed: 38,          // m/s (about 137 km/h)
    drag: 0.0012,
    shiftTime: 0.22,       // seconds per gear change
    wheelR: 0.29,
    wheelbase: 1.24,
    model: {
      url: 'models/Honda_EX5.glb',
      length: 1.92,        // bike length in metres; the model is scaled to this
      rotationY: 0,
      wheelFront: WHEEL_F, wheelRear: WHEEL_R,
      exhaust: ['exhaust', 'ekzos', 'muffler'],
      withRider: false
    },
    // where the rider sits (metres, from the rear tyre contact, +x forward, z = half width)
    rider: { grip: [0.9, 1.03, 0.32] }
  },
  {
    id: 'kapcaiMP',
    name: 'Kapcai Classic',
    style: 'kapcai',
    blurb: 'Light 100cc classic. Hard launch, lower top speed.',
    color: 0xd0142c,
    accent: 0xf4f0e6,
    rim: 0xc8c8c8,
    engine: { idle: 1350, redline: 9200, limiter: 9700, power: 2.25 },
    sound: 'kapcai_racing',
    gears: [0.28, 0.50, 0.74, 1.0],
    topSpeed: 36.5,        // about 131 km/h
    drag: 0.00125,
    shiftTime: 0.24,
    wheelR: 0.29,
    wheelbase: 1.22,
    model: {
      url: 'models/kapcai.glb',
      length: 1.86,
      rotationY: 0,
      wheelFront: WHEEL_F, wheelRear: WHEEL_R,
      exhaust: ['exhaust', 'ekzos', 'muffler'],
      withRider: false
    },
    rider: { grip: [0.79, 0.95, 0.32] }
  }
];

// Rigged rider models (humanoid skeleton, T-pose)
export const RIDERS = [
  { id: 'kampung', name: 'Kampung Boy', blurb: 'Batik shirt, slippers, zero fear.', url: 'models/Kampung_Rider.glb' },
  { id: 'bandar', name: 'City Kid', blurb: 'Hoodie, bomber, full-face lid.', url: 'models/budak_bandar.glb' },
  { id: 'drag', name: 'Drag Racer', blurb: 'One-piece leathers, built for 402 m.', url: 'models/Rider_MY.glb' }
];

// AI rival: reaction time (s), shift point (share of redline), performance
export const DIFFS = [
  { name: 'Easy',   react: [0.30, 0.55], shift: [0.70, 0.90], launch: [0.45, 0.80], perf: 0.94, nitro: [0.55, 0.9] },
  { name: 'Normal', react: [0.20, 0.36], shift: [0.80, 0.96], launch: [0.52, 0.82], perf: 1.0,  nitro: [0.4, 0.8] },
  { name: 'Hard',   react: [0.13, 0.24], shift: [0.88, 0.99], launch: [0.57, 0.80], perf: 1.03, nitro: [0.3, 0.7] }
];

// Shop prices in coins (the server keeps its own copy in functions/_gaspol.js)
export const PRICES = {
  bike: { kapcai110: 0, kapcaiMP: 1500 },
  rider: { kampung: 0, bandar: 0, drag: 0 }
};
export const START_COINS = 500;

export const TRACK_LEN = 402; // metres (quarter mile)

export const MUSIC = { lobby: 'models/audio/lobby.mp3', race: 'models/audio/race.mp3' };

// ============================================================
//  LOCATIONS
//  Images live in assets/lokasi/<id>/
//   langit.jpg   = far backdrop. `horizon` = horizon line from the top of the image (0..1)
//   belakang.png = middle layer (plain white/black background is removed automatically)
// ============================================================
const img = (id, horizon) => ({ langit: `assets/lokasi/${id}/langit.jpg`, belakang: `assets/lokasi/${id}/belakang.png`, horizon });

export const LOCATIONS = [
  {
    id: 'litar', name: 'Drag Strip', time: 'Dusk',
    img: img('litar', 0.705),
    mid: { z: -24, h: 13 },
    light: {
      sky: [0x203a6e, 0xb07a8a, 0xffa463], glow: 1,
      sun: [0xffd3a1, 2.4], hemi: [0xc4d4ff, 0x5a4636, 0.55],
      fog: [0xd9926e, 60, 430], exposure: 1.0, wet: false
    },
    ground: 'rumput-kering', wall: 0xbdb8ae, lamps: false
  },
  {
    id: 'bandar', name: 'City', time: 'Night',
    img: img('bandar', 0.72),
    mid: { z: -22, h: 12.5 },
    light: {
      sky: [0x040a22, 0x0a1640, 0x1c2a60], glow: 0,
      sun: [0xffc48e, 1.35], hemi: [0x5b6db4, 0x1a1418, 0.5],
      fog: [0x0a1020, 50, 430], exposure: 1.2, wet: true
    },
    ground: 'turapan', wall: 0x8d8f94, lamps: true
  },
  {
    id: 'kampung', name: 'Village', time: 'Afternoon',
    img: img('kampung', 0.735),
    mid: { z: -24, h: 14 },
    light: {
      sky: [0x3d7fd6, 0x8fc0ee, 0xe2ecf4], glow: 0.5,
      sun: [0xfff1d8, 2.7], hemi: [0xcfe2ff, 0x4f5f2c, 0.65],
      fog: [0xc9d9e6, 60, 430], exposure: 1.0, wet: false
    },
    ground: 'rumput', wall: 0x9a7a55, lamps: false
  }
];

// Trackside banners: assets/banner/banner-01.jpg … banner-12.jpg (or .png)
export const BANNERS = { folder: 'assets/banner/', max: 12 };
