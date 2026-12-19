// GASPOL drag racing game (/gaspol): players, shop items and uploaded files.
// Files (GLB models, banner images) live in D1 like the login banners, split
// into chunks because one D1 value is capped at 2 MB.
import { hashPassword, json } from './_utils.js';
import { simulate, cleanTape, bikeFromItem, builtinBike } from '../gaspol/js/sim.js';
import { applySetup, cleanSetup, isStock } from '../gaspol/js/tune.js';
import { BIKES } from '../gaspol/js/config.js';
import { KINGS, kingSetup, kingBikeId, kingTape, careerOf } from '../gaspol/js/career.js';

export const CHUNK_BYTES = 1536 * 1024;
export const FILE_MAX_BYTES = 24 * 1024 * 1024;
export const START_COINS = 500;

// Built-in content shipped as static files under /gaspol/. Prices are kept here
// so the server, not the browser, decides what a purchase costs.
export const BUILTIN = {
  bike: { kapcai110: 0, kapcaiMP: 1500 },
  rider: { kampung: 0, bandar: 0, drag: 0 }
};
export const STARTER = ['bike:kapcai110', 'rider:kampung', 'rider:bandar', 'rider:drag'];

export const KINDS = { bike: 1, rider: 1, banner: 1 };
export const FILE_TYPES = {
  'model/gltf-binary': 'glb',
  'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp'
};

let ready = false;
export async function ensureGaspolTables(env) {
  if (ready) return;
  await env.DB.batch([
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gaspol_players (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT UNIQUE NOT NULL,
      user_id INTEGER,
      name TEXT UNIQUE NOT NULL COLLATE NOCASE,
      coins INTEGER NOT NULL DEFAULT ${START_COINS},
      xp INTEGER NOT NULL DEFAULT 0,
      wins INTEGER NOT NULL DEFAULT 0,
      races INTEGER NOT NULL DEFAULT 0,
      owned TEXT NOT NULL DEFAULT '[]',
      last_race_at INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gaspol_records (
      player_id INTEGER NOT NULL,
      bike TEXT NOT NULL,
      et REAL NOT NULL,
      trap REAL NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (player_id, bike)
    )`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gaspol_items (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      kind TEXT NOT NULL,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      blurb TEXT,
      price INTEGER NOT NULL DEFAULT 0,
      spec TEXT NOT NULL DEFAULT '{}',
      file_id INTEGER,
      active INTEGER NOT NULL DEFAULT 1,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gaspol_files (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT,
      mime TEXT NOT NULL,
      size INTEGER NOT NULL,
      chunks INTEGER NOT NULL,
      ready INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gaspol_ghosts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      player_id INTEGER NOT NULL,
      bike TEXT NOT NULL,
      rider TEXT NOT NULL DEFAULT 'drag',
      seed INTEGER NOT NULL,
      tape TEXT NOT NULL,
      et REAL NOT NULL,
      trap REAL NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE (player_id, bike)
    )`),
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gaspol_chunks (
      file_id INTEGER NOT NULL,
      idx INTEGER NOT NULL,
      data BLOB NOT NULL,
      PRIMARY KEY (file_id, idx)
    )`),
    // upgrades bought and tuning chosen, per rider per bike (see gaspol/js/tune.js)
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gaspol_setups (
      player_id INTEGER NOT NULL,
      bike TEXT NOT NULL,
      parts TEXT NOT NULL DEFAULT '{}',
      tune TEXT NOT NULL DEFAULT '{}',
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (player_id, bike)
    )`),
    // networks blocked from making new riders (ban evasion), keyed by a hash of the IP
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gaspol_ip_bans (
      ip_hash TEXT PRIMARY KEY,
      until INTEGER NOT NULL,
      reason TEXT,
      player_id INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`)
  ]);
  // columns added after launch; ADD COLUMN fails once they exist
  for (const sql of [
    'ALTER TABLE gaspol_players ADD COLUMN banned_until INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE gaspol_players ADD COLUMN ban_reason TEXT',
    'ALTER TABLE gaspol_players ADD COLUMN last_ip TEXT',
    // invites: the rider's own code, who invited them, races done toward the reward, 1 once paid
    'ALTER TABLE gaspol_players ADD COLUMN ref_code TEXT',
    'ALTER TABLE gaspol_players ADD COLUMN referred_by INTEGER',
    'ALTER TABLE gaspol_players ADD COLUMN ref_races INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE gaspol_players ADD COLUMN ref_paid INTEGER NOT NULL DEFAULT 0',
    'CREATE UNIQUE INDEX IF NOT EXISTS gaspol_players_ref_code ON gaspol_players (ref_code)',
    'CREATE INDEX IF NOT EXISTS gaspol_players_referred_by ON gaspol_players (referred_by)',
    // the setup a ghost was raced with, so it replays the same
    'ALTER TABLE gaspol_ghosts ADD COLUMN setup TEXT',
    // the AI crew chief's daily message count
    'ALTER TABLE gaspol_players ADD COLUMN chat_day TEXT',
    'ALTER TABLE gaspol_players ADD COLUMN chat_n INTEGER NOT NULL DEFAULT 0',
    // Street Kings: kings beaten, rep (wins since the last one), the current
    // series score, and the seed + bike of the king race handed out (one race each)
    'ALTER TABLE gaspol_players ADD COLUMN career_king INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE gaspol_players ADD COLUMN career_rep INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE gaspol_players ADD COLUMN career_w INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE gaspol_players ADD COLUMN career_l INTEGER NOT NULL DEFAULT 0',
    'ALTER TABLE gaspol_players ADD COLUMN career_seed INTEGER',
    'ALTER TABLE gaspol_players ADD COLUMN career_bike TEXT'
  ]) { try { await env.DB.prepare(sql).run(); } catch (e) { /* already there */ } }
  ready = true;
}

// ---------- bans ----------
// banned_until is a time in ms; PERMA (year 3000) means for good.
export const PERMA = 32503680000000;
export function banOf(p) {
  const u = Number((p && p.banned_until) || 0);
  if (u <= Date.now()) return null;
  return { until: u >= PERMA ? 0 : u, reason: (p.ban_reason || '').slice(0, 120) };
}
export function bannedResponse(ban) {
  const when = ban.until ? 'until ' + new Date(ban.until).toISOString().slice(0, 16).replace('T', ' ') + ' UTC' : 'for good';
  return json({ ok: false, code: 'BANNED', ban: ban, error: 'This rider is banned ' + when + (ban.reason ? ': ' + ban.reason : '.') }, 403);
}
export async function ipHash(request) {
  const ip = request.headers.get('CF-Connecting-IP') || '';
  return ip ? (await hashPassword('gaspol-ip:' + ip)).slice(0, 32) : '';
}
export async function ipBan(env, hash) {
  if (!hash) return null;
  const r = await env.DB.prepare('SELECT until, reason FROM gaspol_ip_bans WHERE ip_hash = ? AND until > ?').bind(hash, Date.now()).first();
  return r ? { until: r.until >= PERMA ? 0 : r.until, reason: r.reason || '' } : null;
}

export function fileUrl(id) { return '/api/gaspol/file/' + id; }

export function newToken() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return 'gp_' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

// The rider's token comes in a header; a cookie keeps a copy so a rider is not
// lost when a phone or an in-app browser wipes its storage.
const TOKEN_RE = /^gp_[0-9a-f]{48}$/;
export const TOKEN_COOKIE = 'gp_tok';
function cookieToken(request) {
  const m = /(?:^|;\s*)gp_tok=([^;]+)/.exec(request.headers.get('Cookie') || '');
  return m && TOKEN_RE.test(m[1]) ? m[1] : '';
}
export const tokenCookie = (token) =>
  TOKEN_COOKIE + '=' + token + '; Path=/api/gaspol; Max-Age=34560000; HttpOnly; Secure; SameSite=Lax';

async function playerByToken(env, token) {
  if (!TOKEN_RE.test(token)) return null;
  return env.DB.prepare('SELECT * FROM gaspol_players WHERE token_hash = ?').bind(await hashPassword(token)).first();
}
// -> the player (with ._token, the token that matched) or null
export async function playerFromRequest(env, request) {
  const head = (request.headers.get('X-Gaspol-Token') || '').trim();
  let p = await playerByToken(env, head);
  if (p) { p._token = head; return p; }
  const c = cookieToken(request);
  if (c && c !== head) { p = await playerByToken(env, c); if (p) { p._token = c; return p; } }
  return null;
}

export function owned(p) {
  try { const a = JSON.parse(p.owned || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}

// ---------- invites ----------
// A rider shares /gaspol/?ref=CODE. A new rider who signs up with it and then
// finishes REF_RACES valid races earns the inviter REF_REWARD coins, once.
// Sign-ups from the inviter's own network do not count (no farming with alts).
export const REF_REWARD = 1300;
export const REF_RACES = 3;
const REF_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const cleanRef = (c) => { const v = String(c || '').trim().toUpperCase(); return /^[A-Z0-9]{6}$/.test(v) ? v : ''; };

async function refCode(env, p) {
  if (p.ref_code) return p.ref_code;
  for (let i = 0; i < 5; i++) {
    const b = new Uint8Array(6);
    crypto.getRandomValues(b);
    const code = Array.from(b, (x) => REF_CHARS[x % REF_CHARS.length]).join('');
    try {
      await env.DB.prepare('UPDATE gaspol_players SET ref_code = ? WHERE id = ? AND ref_code IS NULL').bind(code, p.id).run();
      const row = await env.DB.prepare('SELECT ref_code FROM gaspol_players WHERE id = ?').bind(p.id).first();
      if (row && row.ref_code) { p.ref_code = row.ref_code; return row.ref_code; }
    } catch (e) { /* code taken, try another */ }
  }
  return null;
}

// The inviter for a code used at sign-up, or null when it must not count.
export async function inviterFor(env, code, ipHash) {
  code = cleanRef(code);
  if (!code) return null;
  const r = await env.DB.prepare('SELECT id, name, last_ip, banned_until FROM gaspol_players WHERE ref_code = ?').bind(code).first();
  if (!r || Number(r.banned_until || 0) > Date.now()) return null;
  if (ipHash && r.last_ip && r.last_ip === ipHash) return null;
  return r;
}

// After a valid race by an invited rider: count it, and pay the inviter once.
async function refProgress(env, p) {
  if (!p.referred_by || p.ref_paid) return;
  await env.DB.prepare('UPDATE gaspol_players SET ref_races = ref_races + 1 WHERE id = ?').bind(p.id).run();
  if (Number(p.ref_races || 0) + 1 < REF_RACES) return;
  // the WHERE makes the payment happen once even if two races finish together
  const done = await env.DB.prepare('UPDATE gaspol_players SET ref_paid = 1 WHERE id = ? AND ref_paid = 0').bind(p.id).run();
  if (!done.meta || done.meta.changes !== 1) return;
  await env.DB.prepare("UPDATE gaspol_players SET coins = coins + ?, updated_at = datetime('now') WHERE id = ? AND banned_until <= ?")
    .bind(REF_REWARD, p.referred_by, Date.now()).run();
}

async function refStats(env, p) {
  const code = await refCode(env, p);
  const r = await env.DB.prepare(
    'SELECT COUNT(*) AS invited, COALESCE(SUM(CASE WHEN ref_paid = 1 THEN 1 ELSE 0 END), 0) AS paid FROM gaspol_players WHERE referred_by = ?'
  ).bind(p.id).first();
  const invited = Number((r && r.invited) || 0), paid = Number((r && r.paid) || 0);
  return { code: code, invited: invited, paid: paid, waiting: invited - paid, earned: paid * REF_REWARD, reward: REF_REWARD, races: REF_RACES };
}

// ---------- upgrades + tuning ----------
const parseJson = (t) => { try { return JSON.parse(t || '{}'); } catch (e) { return {}; } };
const rowSetup = (r) => cleanSetup(r ? { parts: parseJson(r.parts), tune: parseJson(r.tune) } : null);
export async function setupOf(env, playerId, bike) {
  const r = await env.DB.prepare('SELECT parts, tune FROM gaspol_setups WHERE player_id = ? AND bike = ?').bind(playerId, bike).first();
  return rowSetup(r);
}
async function allSetups(env, playerId) {
  const { results } = await env.DB.prepare('SELECT bike, parts, tune FROM gaspol_setups WHERE player_id = ?').bind(playerId).all();
  const out = {};
  for (const r of results || []) { const s = rowSetup(r); if (!isStock(s)) out[r.bike] = s; }
  return out;
}

export async function publicPlayer(env, p) {
  const { results } = await env.DB.prepare(
    'SELECT r.bike, r.et, r.trap, g.id AS ghost FROM gaspol_records r LEFT JOIN gaspol_ghosts g ON g.player_id = r.player_id AND g.bike = r.bike WHERE r.player_id = ?'
  ).bind(p.id).all();
  const best = {};
  for (const r of results || []) best[r.bike] = { et: r.et, trap: r.trap, ghost: r.ghost || null };
  return {
    ban: banOf(p),
    name: p.name, coins: p.coins, xp: p.xp, wins: p.wins, races: p.races,
    owned: Array.from(new Set(STARTER.concat(owned(p)))), best: best,
    setups: await allSetups(env, p.id),
    ref: await refStats(env, p),
    career: { king: Number(p.career_king || 0), rep: Number(p.career_rep || 0), w: Number(p.career_w || 0), l: Number(p.career_l || 0) }
  };
}

export function needPlayer() {
  return json({ ok: false, code: 'NO_PLAYER', error: 'Start the game and enter a rider name first.' }, 401);
}

// 2-14 letters, numbers, _ . -  (stored upper case, unique)
export function cleanName(raw) {
  const v = String(raw || '').trim().replace(/\s+/g, '_').toUpperCase();
  return /^[A-Z0-9_.-]{2,14}$/.test(v) ? v : null;
}

const BLOCK = ['BABI', 'PUKI', 'PANTAT', 'SIAL', 'BODOH', 'KONEK', 'LANCAU', 'FUCK', 'SHIT', 'BITCH', 'ADMIN', 'HAIRIHOSTING',
  'KONTOL', 'PUKIMAK', 'PKIMAK', 'KIMAK', 'BUTO', 'BUTOH', 'PELACUR', 'SUNDAL', 'JALANG', 'LAHANAT', 'KEPARAT', 'BANGSAT', 'MEMEK', 'NGENTOT',
  'CIBAI', 'CHIBAI', 'NIGGA', 'NIGGER', 'PUSSY', 'CUNT', 'ASSHOLE', 'PORN', 'SEX', 'HITLER', 'MODERATOR'];
export function nameAllowed(n) {
  // 0 -> O, 1 -> I, 3 -> E, 4 -> A, 5 -> S, 7 -> T so K0NT0L is caught too
  const flat = n.replace(/[013457]/g, (d) => ({ 0: 'O', 1: 'I', 3: 'E', 4: 'A', 5: 'S', 7: 'T' })[d]).replace(/[^A-Z]/g, '');
  return !BLOCK.some((w) => flat.indexOf(w) >= 0);
}

// Price of a shop item "kind:slug", or null when it does not exist.
export async function priceOf(env, key) {
  const m = /^(bike|rider):([a-zA-Z0-9_-]{1,40})$/.exec(key || '');
  if (!m) return null;
  const builtin = BUILTIN[m[1]];
  if (Object.prototype.hasOwnProperty.call(builtin, m[2])) return builtin[m[2]];
  const row = await env.DB.prepare('SELECT price FROM gaspol_items WHERE kind = ? AND slug = ? AND active = 1').bind(m[1], m[2]).first();
  return row ? Number(row.price) || 0 : null;
}

// ---------- races ----------
// Bike spec for the sim: built-in, or a shop bike from Admin, with the rider's setup.
export async function bikeSpec(env, bike, setup) {
  const b = await stockSpec(env, bike);
  return b && applySetup(b, setup);
}
async function stockSpec(env, bike) {
  const b = builtinBike(bike);
  if (b) return b;
  const row = await env.DB.prepare("SELECT slug, name, price, spec FROM gaspol_items WHERE kind = 'bike' AND slug = ?").bind(bike).first();
  if (!row) return null;
  let spec = {};
  try { spec = JSON.parse(row.spec || '{}'); } catch (e) { spec = {}; }
  return bikeFromItem({ slug: row.slug, name: row.name, price: row.price, spec: spec });
}

export function ownsBike(p, bike) {
  const key = 'bike:' + bike;
  return owned(p).indexOf(key) >= 0 || STARTER.indexOf(key) >= 0;
}

export const cleanRider = (r) => (/^[a-zA-Z0-9_-]{1,40}$/.test(String(r || '')) ? String(r) : 'drag');

// Replays a posted race. -> sim result, or null when the tape is not valid
export function replay(spec, seed, tape) {
  const t = cleanTape(tape);
  const sd = Number(seed);
  if (!t || !Number.isInteger(sd) || sd < 0 || sd > 4294967295) return null;
  return Object.assign(simulate(spec, sd, t), { tape: t, seed: sd });
}

// Pays out one race and keeps the record and ghost. sim: from replay() or null.
export async function settleRace(env, p, o) {
  const sim = o.sim;
  const valid = !!(sim && sim.finished && sim.et >= 8 && sim.et <= 90);
  const win = valid && !!o.win;
  const perfect = sim ? Math.min(6, sim.perfect) : 0;
  let record = false;
  if (valid) {
    const prev = await env.DB.prepare('SELECT et FROM gaspol_records WHERE player_id = ? AND bike = ?').bind(p.id, o.bike).first();
    if (!prev || sim.et < prev.et) {
      record = true;
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO gaspol_records (player_id, bike, et, trap, created_at) VALUES (?, ?, ?, ?, datetime('now')) " +
          'ON CONFLICT(player_id, bike) DO UPDATE SET et = excluded.et, trap = excluded.trap, created_at = excluded.created_at'
        ).bind(p.id, o.bike, sim.et, sim.trap),
        env.DB.prepare(
          "INSERT INTO gaspol_ghosts (player_id, bike, rider, seed, tape, et, trap, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, datetime('now')) " +
          'ON CONFLICT(player_id, bike) DO UPDATE SET rider = excluded.rider, seed = excluded.seed, tape = excluded.tape, et = excluded.et, trap = excluded.trap, created_at = excluded.created_at'
        ).bind(p.id, o.bike, cleanRider(o.rider), sim.seed, JSON.stringify(sim.tape), sim.et, sim.trap),
        env.DB.prepare('UPDATE gaspol_ghosts SET setup = ? WHERE player_id = ? AND bike = ?')
          .bind(o.setup && !isStock(o.setup) ? JSON.stringify(cleanSetup(o.setup)) : null, p.id, o.bike)
      ]);
    }
  }
  const live = o.mode === 'live';
  const coins = (valid ? 40 : 5) + (win ? (live ? 150 : 100) : 0) + perfect * 10 + (record ? 50 : 0);
  const xp = (valid ? 60 : 10) + (win ? (live ? 160 : 120) : 0) + perfect * 15 + (record ? 50 : 0);
  // a normal win builds rep for the next king; king races themselves do not
  const rep = win && o.mode !== 'boss' ? 1 : 0;
  await env.DB.prepare(
    "UPDATE gaspol_players SET coins = coins + ?, xp = xp + ?, wins = wins + ?, races = races + 1, career_rep = career_rep + ?, last_race_at = ?, updated_at = datetime('now') WHERE id = ?"
  ).bind(coins, xp, win ? 1 : 0, rep, Date.now(), p.id).run();
  if (valid) await refProgress(env, p);
  const np = await env.DB.prepare('SELECT * FROM gaspol_players WHERE id = ?').bind(p.id).first();
  return { reward: { coins: coins, xp: xp, record: record, win: win, et: valid ? sim.et : null }, player: await publicPlayer(env, np) };
}

export async function ghostById(env, id) {
  return env.DB.prepare(
    'SELECT g.id, g.bike, g.rider, g.seed, g.tape, g.et, g.trap, g.setup, p.name FROM gaspol_ghosts g JOIN gaspol_players p ON p.id = g.player_id WHERE g.id = ? AND p.banned_until <= ?'
  ).bind(id, Date.now()).first();
}

export function publicGhost(g) {
  let tape = [];
  try { tape = JSON.parse(g.tape); } catch (e) { tape = []; }
  return { id: g.id, name: g.name, bike: g.bike, rider: g.rider, seed: g.seed, tape: tape, et: g.et, trap: g.trap, setup: ghostSetup(g) };
}

// the setup a ghost was raced with (stock for ghosts from before tuning)
export const ghostSetup = (g) => cleanSetup(g && g.setup ? parseJson(g.setup) : null);

// ---------- Street Kings (career ladder, see gaspol/js/career.js) ----------
// Every stock bike the garage shows: built-in plus Admin bikes with a ready model
// (the same rows /api/gaspol/catalog sends), so kings ride bikes from the shop.
async function bikePool(env) {
  const { results } = await env.DB.prepare(
    `SELECT i.slug, i.name, i.price, i.spec FROM gaspol_items i JOIN gaspol_files f ON f.id = i.file_id AND f.ready = 1
      WHERE i.active = 1 AND i.kind = 'bike' ORDER BY i.sort_order, i.id`
  ).all();
  const shop = (results || []).map(function (r) {
    let spec = {};
    try { spec = JSON.parse(r.spec || '{}'); } catch (e) { spec = {}; }
    return bikeFromItem({ slug: r.slug, name: r.name, price: r.price, spec: spec });
  });
  return BIKES.concat(shop);
}

// POST career start: hands out the seed and bike for one race against the next king.
// -> { king, seed, bike, setup } or { error }
export async function startKing(env, p) {
  const c = careerOf({ king: p.career_king, rep: p.career_rep });
  if (c.done) return { error: 'You already beat every king.' };
  if (!c.ready) return { error: `Win ${c.need - c.rep} more races first.` };
  const bike = kingBikeId(await bikePool(env), c.king);
  if (!bike) return { error: 'No bikes in the shop.' };
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  const seed = b[0];
  await env.DB.prepare('UPDATE gaspol_players SET career_seed = ?, career_bike = ? WHERE id = ?').bind(seed, bike, p.id).run();
  return { king: c.king, seed: seed, bike: bike, setup: kingSetup(c.king) };
}

// The king's run for the race handed out by startKing. Used once: the seed is
// cleared here, so a race cannot be posted twice. -> { sim, king } or null
export async function kingRun(env, p) {
  const seed = p.career_seed;
  if (seed === null || seed === undefined || !p.career_bike) return null;
  const done = await env.DB.prepare('UPDATE gaspol_players SET career_seed = NULL WHERE id = ? AND career_seed = ?').bind(p.id, seed).run();
  if (!done.meta || done.meta.changes !== 1) return null;
  const i = Number(p.career_king || 0);
  const K = KINGS[i];
  if (!K) return null;
  const spec = await bikeSpec(env, p.career_bike, kingSetup(i));
  if (!spec) return null;
  return { king: i, sim: simulate(spec, Number(seed), kingTape(spec, K, Number(seed))) };
}

// Scores one king race. First to K.bo wins takes the series; losing as many
// resets it. Beating a king pays coins and XP, and their bike when the rider
// does not have it yet. -> { king, w, l, need, beat, lost, coins, xp, bike }
export async function settleKing(env, p, king, win) {
  const K = KINGS[king];
  if (!K || Number(p.career_king || 0) !== king) return null;
  const w = Number(p.career_w || 0) + (win ? 1 : 0);
  const l = Number(p.career_l || 0) + (win ? 0 : 1);
  const out = { king: king, w: w, l: l, need: K.bo, beat: false, lost: false, coins: 0, xp: 0, bike: null };
  if (w >= K.bo) {
    const own = owned(p);
    const bike = p.career_bike;
    if (bike && !ownsBike(p, bike)) { own.push('bike:' + bike); out.bike = bike; }
    out.beat = true; out.coins = K.coins; out.xp = K.xp;
    // the WHERE pays each king once even if two posts race each other
    await env.DB.prepare(
      "UPDATE gaspol_players SET career_king = career_king + 1, career_rep = 0, career_w = 0, career_l = 0, coins = coins + ?, xp = xp + ?, owned = ?, updated_at = datetime('now') WHERE id = ? AND career_king = ?"
    ).bind(K.coins, K.xp, JSON.stringify(own), p.id, king).run();
  } else if (l >= K.bo) {
    out.lost = true;
    await env.DB.prepare('UPDATE gaspol_players SET career_w = 0, career_l = 0 WHERE id = ?').bind(p.id).run();
  } else {
    await env.DB.prepare('UPDATE gaspol_players SET career_w = ?, career_l = ? WHERE id = ?').bind(w, l, p.id).run();
  }
  return out;
}
