// Street Kings: the career ladder. Ten rivals, #10 up to #1.
// No Three.js here: the game, the Pages Functions and the live Worker all use
// this file, so a king's run is the same on the phone and on the server.
//
// How it works
//  - Win normal races (AI, ghost or live) to build rep. Enough rep and the next
//    king takes your call-out.
//  - A king's bike comes from the same bike list as the shop (built-in plus the
//    bikes added in Admin), cheapest for #10, most expensive for #1, with parts.
//  - The server hands out the seed for each king race and replays both runs, so
//    it decides who won.
//  - Beat a king (first to `bo` wins) for coins, XP and their bike if you do not
//    have it yet.
import { TRACK_LEN } from './config.js';
import { createRacer, step, rng, lastGear } from './physics.js';
import { DT, LIGHT_K, GREEN_K, MAX_K, TAPE_MAX, drive, simulate } from './sim.js';

// loc: 0 Drag Strip, 1 City, 2 Village (index into LOCATIONS)
// skill 0..1: launch, shift and nitro timing. rep: wins needed to call them out.
// bo: wins needed to take the series (losing as many resets it).
export const KINGS = [
  { rank: 10, name: 'Mat Selipar', loc: 2, rider: 'kampung', skill: 0.12, rep: 1, bo: 1, coins: 300, xp: 300,
    tag: 'Races in flip-flops. Still faster than his cousins.',
    taunt: 'Kau ni siapa? Balik la, mak kau panggil.', lose: 'Selipar aku tercabut tadi. Tu je.' },
  { rank: 9, name: 'Siti Pecut', loc: 2, rider: 'bandar', skill: 0.22, rep: 2, bo: 1, coins: 450, xp: 400,
    tag: 'Delivers nasi lemak at dawn. Never late, never slow.',
    taunt: 'Nasi lemak aku sampai dulu dari kau.', lose: 'Okay, okay. Kau laju. Kali ni je.' },
  { rank: 8, name: 'Joe Ekzos', loc: 2, rider: 'kampung', skill: 0.32, rep: 2, bo: 1, coins: 600, xp: 500,
    tag: 'Builds his own pipes behind the warung. You hear him before you see him.',
    taunt: 'Dengar bunyi ekzos aku? Tu bunyi kau kalah.', lose: 'Ekzos aku sumbat. Nanti aku datang balik.' },
  { rank: 7, name: 'Ijam Wheelie', loc: 1, rider: 'bandar', skill: 0.42, rep: 3, bo: 2, coins: 750, xp: 600,
    tag: 'Front wheel up from the lights to the toll plaza.',
    taunt: 'Roda depan aku pun laju dari kau.', lose: 'Tayar belakang aku licin. Serius.' },
  { rank: 6, name: 'Botak Nitro', loc: 1, rider: 'drag', skill: 0.5, rep: 3, bo: 2, coins: 900, xp: 700,
    tag: 'Shaved head, one button, no brakes.',
    taunt: 'Kau tekan gas, aku tekan butang. Habis cerita.', lose: 'Tabung aku kosong. Lain kali aku isi penuh.' },
  { rank: 5, name: 'Lan Rekod', loc: 1, rider: 'bandar', skill: 0.58, rep: 3, bo: 2, coins: 1050, xp: 800,
    tag: 'Keeps a notebook of every time he ever ran. All of them his.',
    taunt: 'Nama kau takkan masuk buku aku.', lose: 'Aku tulis nama kau. Muka surat belakang.' },
  { rank: 4, name: 'Bayang', loc: 1, rider: 'drag', skill: 0.67, rep: 4, bo: 2, coins: 1200, xp: 900,
    tag: 'Only races after midnight. Nobody knows his real name.',
    taunt: 'Kau nampak aku? Tak. Sebab aku dah depan.', lose: 'Malam ni kau punya. Esok belum tentu.' },
  { rank: 3, name: 'Kapten Zul', loc: 0, rider: 'drag', skill: 0.76, rep: 4, bo: 2, coins: 1350, xp: 1000,
    tag: 'Ran the strip for ten years. Reads your launch like a book.',
    taunt: 'Aku dah tengok kau launch. Lembik.', lose: 'Bagus. Kau dah ready untuk atas.' },
  { rank: 2, name: 'Nadia Litar', loc: 0, rider: 'drag', skill: 0.85, rep: 5, bo: 2, coins: 1500, xp: 1200,
    tag: 'Queen of the strip. Perfect shifts, every gear, every time.',
    taunt: 'Shift kau lambat 0.1. Aku kira.', lose: 'Hm. Tak sangka. Pergi la jumpa Bos.' },
  { rank: 1, name: 'Bos Besar', loc: 0, rider: 'drag', skill: 0.94, rep: 6, bo: 2, coins: 2500, xp: 2000,
    tag: 'Number one. Owns the strip, the crowd and the best bike in the shop.',
    taunt: 'Ramai dah datang. Semua balik jalan kaki.', lose: 'Mulai malam ni, kau Raja Gaspol.' }
];

// parts stage on every part, #10 (index 0) to #1 (index 9)
const PARTS_AT = [0, 0, 1, 1, 1, 2, 2, 2, 3, 3];
export function kingSetup(i) {
  const n = PARTS_AT[Math.max(0, Math.min(PARTS_AT.length - 1, i))];
  return { parts: { exhaust: n, ecu: n, tyres: n, clutch: n }, tune: {} };
}

// How fast a stock bike really is: its 402 m time with a clean, fixed run.
// Price says nothing about speed (a classic can cost more and run slower).
const paceCache = new Map();
export function bikePace(spec) {
  const key = spec.id + ':' + spec.engine.power + ':' + spec.topSpeed + ':' + spec.gears.join(',') + ':' + spec.shiftTime;
  if (!paceCache.has(key)) {
    const r = simulate(spec, 1, kingTape(spec, { skill: 1 }, 1));
    paceCache.set(key, r.finished ? r.et : 99);
  }
  return paceCache.get(key);
}

// The king's bike from the shop list. pool: stock bike specs (built-in and
// Admin bikes, the same list the garage shows). Slowest for #10, fastest for #1.
export function kingBikeId(pool, i) {
  const list = pool.map((b, j) => ({ id: b.id, et: bikePace(b), j }))
    .sort((a, b) => b.et - a.et || a.j - b.j);
  if (!list.length) return null;
  const at = Math.min(list.length - 1, Math.floor((i * list.length) / KINGS.length));
  return list[at].id;
}

// Can the rider call out the next king? career: { king, rep, w, l }
export function careerOf(c) {
  const king = Math.max(0, Math.min(KINGS.length, (c && c.king) | 0));
  const rep = Math.max(0, (c && c.rep) | 0);
  const K = KINGS[king] || null;
  return { king, rep, w: (c && c.w) | 0, l: (c && c.l) | 0, done: !K, next: K, need: K ? K.rep : 0, ready: !!K && rep >= K.rep };
}

// The king's whole run as a tape, from their skill and the race seed. The
// server replays it with simulate(spec, seed, tape), the game with tapeDriver.
export function kingTape(spec, king, seed) {
  const R = rng((seed ^ 0x5bd1e995) >>> 0);
  const s = Math.max(0, Math.min(1, king.skill));
  const mix = (a, b) => a + (b - a) * s;
  const pick = (lo, hi) => lo + R() * (hi - lo);
  // weak kings miss the launch zone and shift early; strong ones are near perfect
  const launchN = pick(mix(0.42, 0.64), mix(0.92, 0.8));
  const shiftAt = spec.gears.map(() => pick(mix(0.7, 0.88), mix(0.96, 0.985)));
  const nitroX = pick(mix(0.15, 0.38), mix(0.85, 0.6)) * TRACK_LEN;
  const red = spec.engine.redline;

  const r = createRacer(spec, 1, seed);
  const tape = [];
  let gas = 0;
  for (let k = 1; k <= MAX_K && tape.length < TAPE_MAX - 4; k++) {
    let want = gas;
    const acts = [];
    if (r.state === 'staged') {
      if (k >= GREEN_K) want = 1;
      else if (k >= LIGHT_K[0]) {
        const n = r.rpm / red;
        if (n < launchN - 0.03) want = 1; else if (n > launchN + 0.03) want = 0;
      } else want = 0;
    } else {
      want = 1;
      if (r.shiftT <= 0 && !lastGear(r) && r.rpm / red >= shiftAt[r.gear]) acts.push('s');
      if (r.x >= nitroX && r.nitro > 0 && r.nitroT <= 0) acts.push('n');
    }
    if (want !== gas) { tape.push([k, want ? 'g' : 'r']); gas = want; }
    for (const c of acts) tape.push([k, c]);
    drive(r, k, gas, acts);
    step(r, DT);
    if (r.state === 'racing' && r.x >= TRACK_LEN) break;
  }
  return tape;
}
