// Talks to the HairiHosting backend (/api/gaspol/*). With no backend (local
// testing on a plain static server) the same calls run against localStorage,
// so the game always works; only the online version keeps coins safe.
import { BIKES, RIDERS, PRICES, START_COINS } from './config.js';
import { bikeFromItem } from './sim.js';
import { cleanSetup, cleanTune, partPrice, isStock, PARTS } from './tune.js';
import { KINGS, careerOf, kingSetup, kingBikeId } from './career.js';

const TOKEN_KEY = 'gaspol-token';
const LOCAL_KEY = 'gaspol-local';
const REF_KEY = 'gaspol-ref';       // invite code from a friend's link, sent once at sign-up
const STARTER = ['bike:kapcai110', 'rider:kampung', 'rider:bandar', 'rider:drag'];

// Some in-app browsers block localStorage (it throws or is null): keep going in memory.
const mem = {};
const ls = {
  get(k) { try { return localStorage.getItem(k); } catch { return k in mem ? mem[k] : null; } },
  set(k, v) { mem[k] = v; try { localStorage.setItem(k, v); } catch { /* memory only */ } },
  del(k) { delete mem[k]; try { localStorage.removeItem(k); } catch { /* memory only */ } }
};
const KEY_RE = /^gp_[0-9a-f]{48}$/;

let online = false;
let token = ls.get(TOKEN_KEY) || '';

async function call(path, opts = {}) {
  return callAt('/api/gaspol/' + path, opts);
}
async function callAt(url, opts = {}) {
  const init = { method: opts.method || 'GET', headers: {}, credentials: 'same-origin' };
  // a slow phone network must not hang the game forever
  const ctl = typeof AbortController === 'function' ? new AbortController() : null;
  if (ctl) { init.signal = ctl.signal; setTimeout(() => ctl.abort(), opts.timeout || 12000); }
  if (token) init.headers['X-Gaspol-Token'] = token;
  if (opts.body) { init.headers['Content-Type'] = 'application/json'; init.body = JSON.stringify(opts.body); }
  const r = await fetch(url, init);
  const type = r.headers.get('Content-Type') || '';
  if (!type.includes('json')) throw Object.assign(new Error('offline'), { offline: true });
  const d = await r.json();
  if (!d.ok) throw Object.assign(new Error(d.error || 'Request failed'), { code: d.code, status: r.status, ban: d.ban });
  return d;
}

// ---------- local fallback ----------
const local = {
  read() {
    try { return JSON.parse(ls.get(LOCAL_KEY)) || null; } catch { return null; }
  },
  write(p) { ls.set(LOCAL_KEY, JSON.stringify(p)); return p; },
  player() {
    const p = this.read();
    if (!p) return null;
    p.owned = Array.from(new Set(STARTER.concat(p.owned || [])));
    p.career = Object.assign({ king: 0, rep: 0, w: 0, l: 0 }, p.career);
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
    // two tries: a phone waking up its radio often loses the first request
    for (let i = 0; i < 2; i++) {
      try {
        const cat = await call('catalog', { timeout: i ? 15000 : 9000 });
        online = true;
        return { player: await this.signIn(), catalog: cat.items || [] };
      } catch (e) {
        if (e.offline) break;   // got a page, not JSON: a plain static server, no backend
      }
    }
    online = false;
    return { player: local.player(), catalog: [] };
  },

  // -> the server player for the saved token, or null. Throws on network errors.
  // With no token saved (storage wiped) the server may still know this phone by
  // its cookie: then it sends the token back and we keep it again.
  async signIn() {
    try {
      const d = await call('me');
      if (d.token && KEY_RE.test(d.token)) { token = d.token; ls.set(TOKEN_KEY, token); }
      return d.player;
    }
    catch (e) { if (e.code === 'NO_PLAYER') { if (token) { token = ''; ls.del(TOKEN_KEY); } return null; } throw e; }
  },

  // Try the backend again after a failed start. -> player or null; sets online.
  async reconnect() {
    try { await call('catalog', { timeout: 9000 }); online = true; return await this.signIn(); }
    catch { return null; }
  },

  // Rider key: the token, so the same rider can be used on another phone,
  // browser or home-screen app. -> player
  get key() { return token; },
  async useKey(key) {
    key = String(key || '').trim().toLowerCase();
    if (!KEY_RE.test(key)) throw new Error('A rider key starts with gp_ and has 51 characters.');
    const old = token;
    token = key;
    try {
      const p = (await call('me')).player;
      ls.set(TOKEN_KEY, token);
      return p;
    } catch (e) {
      token = old;
      throw new Error(e.code === 'NO_PLAYER' ? 'That rider key does not match any rider.' : e.message);
    }
  },
  localName() { const p = local.player(); return p && p.name ? p.name : ''; },

  // invites: a code from ?ref= waits here until this phone makes its rider
  keepRef(code) { code = String(code || '').trim().toUpperCase(); if (/^[A-Z0-9]{6}$/.test(code) && !token) ls.set(REF_KEY, code); },
  get pendingRef() { return token ? '' : (ls.get(REF_KEY) || ''); },
  async refName(code) { try { return (await call('ref?code=' + encodeURIComponent(code), { timeout: 8000 })).name; } catch { return ''; } },

  async setName(name) {
    if (online) {
      const ref = token ? '' : (ls.get(REF_KEY) || '');
      const d = await call('me', { method: 'POST', body: ref ? { name, ref } : { name } });
      if (d.token) { token = d.token; ls.set(TOKEN_KEY, token); ls.del(REF_KEY); }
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

  // r: { bike, rider, seed, tape, mode, ghost, win, et, trap, finished, perfect } -> { player, reward, rival, career }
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
    let career = null;
    if (r.mode === 'boss') career = localKing(p, win);
    else if (win) p.career.rep++;
    return { player: local.write(p), reward: { coins, xp, record, win }, career };
  },

  // Street Kings: call out the next king. pool: the garage's bikes.
  // -> { king, seed, bike, setup }
  async careerStart(pool) {
    if (online) return (await call('career', { method: 'POST', body: { op: 'start' } })).race;
    const p = local.player();
    const c = careerOf(p.career);
    if (c.done) throw new Error('You already beat every king.');
    if (!c.ready) throw new Error(`Win ${c.need - c.rep} more races first.`);
    const bike = kingBikeId(pool, c.king);
    p.career.bike = bike;
    local.write(p);
    return { king: c.king, seed: (Math.random() * 4294967296) >>> 0, bike, setup: kingSetup(c.king) };
  },

  // upgrades and tuning: op 'buy' { part } or 'tune' { tune } -> player
  async setup(bike, op, data = {}) {
    if (online) return (await call('setup', { method: 'POST', body: Object.assign({ bike, op }, data) })).player;
    const p = local.player();
    if (!p.owned.includes('bike:' + bike)) throw new Error('You do not own that bike.');
    p.setups = p.setups || {};
    const cur = cleanSetup(p.setups[bike]);
    if (op === 'buy') {
      if (!PARTS[data.part]) throw new Error('Unknown part.');
      const price = partPrice(data.part, cur.parts[data.part]);
      if (price === null) throw new Error('That part is fully upgraded.');
      if (p.coins < price) throw Object.assign(new Error('Not enough coins.'), { code: 'COINS' });
      p.coins -= price; cur.parts[data.part]++;
    } else if (op === 'tune') cur.tune = cleanTune(data.tune);
    if (isStock(cur)) delete p.setups[bike]; else p.setups[bike] = cur;
    return local.write(p);
  },

  // the crew chief (Workers AI). messages: [{ role, content }] -> { reply, left }
  async chat(bike, messages) {
    if (!online) throw new Error('Bang Jai only works in the online game.');
    return call('chat', { method: 'POST', body: { bike, messages }, timeout: 30000 });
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

// Offline copy of the server's settleKing (functions/_gaspol.js).
function localKing(p, win) {
  const i = p.career.king, K = KINGS[i];
  if (!K) return null;
  const w = p.career.w + (win ? 1 : 0), l = p.career.l + (win ? 0 : 1);
  const out = { king: i, w, l, need: K.bo, beat: false, lost: false, coins: 0, xp: 0, bike: null };
  if (w >= K.bo) {
    const bike = p.career.bike;
    if (bike && !p.owned.includes('bike:' + bike)) { p.owned.push('bike:' + bike); out.bike = bike; }
    Object.assign(out, { beat: true, coins: K.coins, xp: K.xp });
    p.coins += K.coins; p.xp += K.xp;
    p.career = { king: i + 1, rep: 0, w: 0, l: 0 };
  } else if (l >= K.bo) { out.lost = true; p.career.w = 0; p.career.l = 0; }
  else { p.career.w = w; p.career.l = l; }
  return out;
}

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
