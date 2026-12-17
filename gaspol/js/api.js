// Talks to the HairiHosting backend (/api/gaspol/*). With no backend (local
// testing on a plain static server) the same calls run against localStorage,
// so the game always works; only the online version keeps coins safe.
import { BIKES, RIDERS, PRICES, START_COINS } from './config.js';
import { bikeFromItem } from './sim.js';

const TOKEN_KEY = 'gaspol-token';
const LOCAL_KEY = 'gaspol-local';
const STARTER = ['bike:kapcai110', 'rider:kampung', 'rider:bandar', 'rider:drag'];

let online = false;
let token = localStorage.getItem(TOKEN_KEY) || '';

async function call(path, opts = {}) {
  return callAt('/api/gaspol/' + path, opts);
}
async function callAt(url, opts = {}) {
  const init = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
  if (token) init.headers['X-Gaspol-Token'] = token;
  if (opts.body) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
  const r = await fetch(url, init);
  const type = r.headers.get('Content-Type') || '';
  if (!type.includes('json')) throw Object.assign(new Error('offline'), { offline: true });
  const d = await r.json();
  if (!d.ok) throw Object.assign(new Error(d.error || 'Request failed'), { code: d.code, status: r.status });
  return d;
}

// ---------- local fallback ----------
const local = {
  read() {
    try { return JSON.parse(localStorage.getItem(LOCAL_KEY)) || null; } catch { return null; }
  },
  write(p) { localStorage.setItem(LOCAL_KEY, JSON.stringify(p)); return p; },
  player() {
    const p = this.read();
    if (!p) return null;
    p.owned = Array.from(new Set(STARTER.concat(p.owned || [])));
    return p;
  }
};

function priceOf(key, catalog) {
  const [kind, slug] = key.split(':');
  if (PRICES[kind] && slug in PRICES[kind]) return PRICES[kind][slug];
  const it = catalog.find((i) => i.kind === kind && i.slug === slug);
  return it ? it.price : null;
}

export const api = {
  get online() { return online; },
  get token() { return token; },

  // -> { player | null, catalog: [] }
  async boot() {
    try {
      const cat = await call('catalog');
      online = true;
      let player = null;
      if (token) {
        try { player = (await call('me')).player; }
        catch (e) { if (e.code === 'NO_PLAYER') { token = ''; localStorage.removeItem(TOKEN_KEY); } else throw e; }
      }
      return { player, catalog: cat.items || [] };
    } catch (e) {
      online = false;
      return { player: local.player(), catalog: [] };
    }
  },

  async setName(name) {
    if (online) {
      const d = await call('me', { method: 'POST', body: { name } });
      if (d.token) { token = d.token; localStorage.setItem(TOKEN_KEY, token); }
      return d.player;
    }
    const p = local.player() || { coins: START_COINS, xp: 0, wins: 0, races: 0, owned: [], best: {} };
    p.name = name;
    return local.write(p);
  },

  async buy(key, catalog) {
    if (online) return (await call('buy', { method: 'POST', body: { item: key } })).player;
    const p = local.player();
    const price = priceOf(key, catalog);
    if (price === null) throw new Error('That item is not in the shop.');
    if (p.owned.includes(key)) return p;
    if (p.coins < price) throw Object.assign(new Error('Not enough coins.'), { code: 'COINS' });
    p.coins -= price; p.owned.push(key);
    return local.write(p);
  },

  // r: { bike, rider, seed, tape, mode, ghost, win, et, trap, finished, perfect } -> { player, reward, rival }
  async race(r) {
    if (online) {
      try { return await call('race', { method: 'POST', body: r }); }
      catch (e) { if (e.code === 'TOO_FAST') return { player: null, reward: null }; throw e; }
    }
    const p = local.player();
    const valid = r.finished && r.et > 0;
    let record = false;
    if (valid && (!p.best[r.bike] || r.et < p.best[r.bike].et)) { p.best[r.bike] = { et: r.et, trap: r.trap }; record = true; }
    const win = valid && r.win;
    const coins = (valid ? 40 : 5) + (win ? 100 : 0) + r.perfect * 10 + (record ? 50 : 0);
    const xp = (valid ? 60 : 10) + (win ? 120 : 0) + r.perfect * 15 + (record ? 50 : 0);
    p.coins += coins; p.xp += xp; p.races++; if (win) p.wins++;
    return { player: local.write(p), reward: { coins, xp, record } };
  },

  async ghost(id) { return (await call('ghost?id=' + encodeURIComponent(id))).ghost; },
  async ghostNear(bike, et) {
    if (!online) return null;
    try { return (await call('ghost?bike=' + encodeURIComponent(bike) + '&near=' + (et || 0))).ghost; } catch { return null; }
  },
  async me() { const d = await call('me'); return d.player; },
  // live 1v1 (Worker): 'match' | 'room' | 'cancel'
  async live(op, body) { return callAt('/api/gaspol/live/' + op, { method: 'POST', body: body || {} }); },

  async leaderboard(bike) {
    if (!online) return null;
    try { return (await call('leaderboard?bike=' + encodeURIComponent(bike))).rows; } catch { return null; }
  }
};

// Shop items from Admin turned into the same shape as the built-in config.
export function catalogBikes(catalog) {
  return catalog.filter((i) => i.kind === 'bike').map(bikeFromItem);
}
export function catalogRiders(catalog) {
  return catalog.filter((i) => i.kind === 'rider').map((i) => ({ id: i.slug, name: i.name, blurb: i.blurb || '', url: i.url, height: (i.spec || {}).height || 1.72, price: i.price, custom: true }));
}
export function catalogBanners(catalog) {
  return catalog.filter((i) => i.kind === 'banner').map((i) => i.url);
}
export { BIKES, RIDERS };
