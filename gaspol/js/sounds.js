// Engine sound presets for the synthesised engine (engine-worklet.js).
// A bike picks one with spec.sound (admin: Bikes > Sound).
//
//   stroke   4 = four-stroke (one cycle every 2 crank turns), 2 = two-stroke (every turn)
//   fires    when each cylinder fires, as fractions of one cycle
//            single [0], even twin [0, .5], V-twin 45 deg [0, .4375], inline four [0, .25, .5, .75]
//   pipe     exhaust resonance (Hz): low = deep, high = raspy
//   rise     extra pipe Hz per 1000 rpm (a two-stroke expansion chamber "comes on the pipe")
//   band     0..1 of redline where a two-stroke powerband kicks in (0 = none)
//   thump    low "chug" of each firing (Hz) and thumpAmt its strength
//   ring     strength of the pipe resonance, hiss the breathy noise in each pulse
//   decay    how long each pulse rings (x1 = stock)
//   drive    distortion: stock pipe soft, racing pipe harsh
//   bright   how much top end gets through (x1 = stock)
//   mech     valve train tick (two-strokes have none)
//   rough    firing-to-firing wobble; idle lope
//   pops     chance of a pop or crackle off throttle
//   whine    straight-cut primary / cam chain whine at high rpm
//   level    loudness trim so every preset sits at the same volume
export const SOUNDS = {
  ex5: {
    name: 'Kapcai stock (EX5, Wave, Kriss)',
    stroke: 4, fires: [0], pipe: 175, rise: 0, band: 0, thump: 55, thumpAmt: 0.9, ring: 1, hiss: 0.5,
    decay: 1, drive: 1, bright: 0.9, mech: 0.06, rough: 1, pops: 0.03, whine: 0, level: 1
  },
  kapcai_racing: {
    name: 'Kapcai ekzos racing',
    stroke: 4, fires: [0], pipe: 235, rise: 4, band: 0, thump: 60, thumpAmt: 1.1, ring: 1.25, hiss: 0.9,
    decay: 0.85, drive: 1.9, bright: 1.25, mech: 0.07, rough: 1.3, pops: 0.12, whine: 0, level: 0.82
  },
  y15: {
    name: 'Y15ZR / LC135 (4T 150, rev tinggi)',
    stroke: 4, fires: [0], pipe: 255, rise: 6, band: 0, thump: 62, thumpAmt: 0.85, ring: 1.15, hiss: 0.7,
    decay: 0.8, drive: 1.5, bright: 1.2, mech: 0.09, rough: 0.8, pops: 0.07, whine: 0.08, level: 0.88
  },
  rs150: {
    name: 'RS150 / Raider (DOHC 150)',
    stroke: 4, fires: [0], pipe: 290, rise: 8, band: 0, thump: 65, thumpAmt: 0.75, ring: 1.2, hiss: 0.75,
    decay: 0.72, drive: 1.6, bright: 1.35, mech: 0.11, rough: 0.7, pops: 0.08, whine: 0.12, level: 0.85
  },
  rxz: {
    name: 'RXZ / 2-lejang (Y125Z, NSR, KR)',
    stroke: 2, fires: [0], pipe: 330, rise: 22, band: 0.62, thump: 70, thumpAmt: 0.45, ring: 1.4, hiss: 1.6,
    decay: 0.7, drive: 2.1, bright: 1.45, mech: 0, rough: 1.8, pops: 0.16, whine: 0, level: 0.7
  },
  thumper: {
    name: 'Thumper besar (supermoto, adventure)',
    stroke: 4, fires: [0], pipe: 120, rise: 2, band: 0, thump: 42, thumpAmt: 1.35, ring: 0.8, hiss: 0.45,
    decay: 1.6, drive: 1.4, bright: 0.75, mech: 0.05, rough: 1.5, pops: 0.08, whine: 0, level: 0.85
  },
  twin: {
    name: 'Twin (street, naked, scrambler)',
    stroke: 4, fires: [0, 0.5], pipe: 195, rise: 5, band: 0, thump: 50, thumpAmt: 0.95, ring: 1, hiss: 0.55,
    decay: 1.05, drive: 1.35, bright: 1, mech: 0.06, rough: 0.9, pops: 0.07, whine: 0.04, level: 0.86
  },
  vtwin: {
    name: 'V-twin cruiser (dug-dug)',
    stroke: 4, fires: [0, 0.4375], pipe: 105, rise: 1, band: 0, thump: 38, thumpAmt: 1.45, ring: 0.85, hiss: 0.4,
    decay: 1.7, drive: 1.5, bright: 0.7, mech: 0.04, rough: 1.4, pops: 0.1, whine: 0, level: 0.8
  },
  inline4: {
    name: '4 silinder superbike (wiii)',
    stroke: 4, fires: [0, 0.25, 0.5, 0.75], pipe: 390, rise: 12, band: 0, thump: 70, thumpAmt: 0.35, ring: 1.1, hiss: 0.6,
    decay: 0.65, drive: 1.3, bright: 1.4, mech: 0.03, rough: 0.5, pops: 0.06, whine: 0.18, level: 0.74
  }
};

export const SOUND_DEFAULT = 'ex5';
export const soundOf = (id) => SOUNDS[id] || SOUNDS[SOUND_DEFAULT];
