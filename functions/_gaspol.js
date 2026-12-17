// GASPOL drag racing game (/gaspol): players, shop items and uploaded files.
// Files (GLB models, banner images) live in D1 like the login banners, split
// into chunks because one D1 value is capped at 2 MB.
import { hashPassword, json } from './_utils.js';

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
    env.DB.prepare(`CREATE TABLE IF NOT EXISTS gaspol_chunks (
      file_id INTEGER NOT NULL,
      idx INTEGER NOT NULL,
      data BLOB NOT NULL,
      PRIMARY KEY (file_id, idx)
    )`)
  ]);
  ready = true;
}

export function fileUrl(id) { return '/api/gaspol/file/' + id; }

export function newToken() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return 'gp_' + Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('');
}

export async function playerFromRequest(env, request) {
  const token = (request.headers.get('X-Gaspol-Token') || '').trim();
  if (!/^gp_[0-9a-f]{48}$/.test(token)) return null;
  const hash = await hashPassword(token);
  return env.DB.prepare('SELECT * FROM gaspol_players WHERE token_hash = ?').bind(hash).first();
}

export function owned(p) {
  try { const a = JSON.parse(p.owned || '[]'); return Array.isArray(a) ? a : []; } catch (e) { return []; }
}

export async function publicPlayer(env, p) {
  const { results } = await env.DB.prepare('SELECT bike, et, trap FROM gaspol_records WHERE player_id = ?').bind(p.id).all();
  const best = {};
  for (const r of results || []) best[r.bike] = { et: r.et, trap: r.trap };
  return {
    name: p.name, coins: p.coins, xp: p.xp, wins: p.wins, races: p.races,
    owned: Array.from(new Set(STARTER.concat(owned(p)))), best: best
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

const BLOCK = ['BABI', 'PUKI', 'PANTAT', 'SIAL', 'BODOH', 'KONEK', 'LANCAU', 'FUCK', 'SHIT', 'BITCH', 'ADMIN', 'HAIRIHOSTING'];
export function nameAllowed(n) {
  const flat = n.replace(/[^A-Z]/g, '');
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
