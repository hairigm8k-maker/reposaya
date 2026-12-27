// GASPOL live 1v1 races: hairiamri.buzz/api/gaspol/live*
//
//   POST /api/gaspol/live/match   quick match: joins the rider waiting, or waits
//   POST /api/gaspol/live/room    private room, returns a code to share
//   POST /api/gaspol/live/cancel  { room } stop waiting in quick match
//   GET  /api/gaspol/live/ws?room=CODE&token=..&bike=..&rider=..   WebSocket
//
// Each phone runs its own race and sends snapshots (for the other screen) and,
// at the end, its inputs. The Room replays both with the same physics as the
// game and the shortest 402 m time wins, so a slow connection never decides it.
import { hashPassword } from '../../functions/_utils.js';
import {
  ensureGaspolTables, ownsBike, bikeSpec, replay, settleRace, cleanRider, banOf, bannedResponse, setupOf
} from '../../functions/_gaspol.js';

const CODE_CHARS = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const QUICK_WAIT_MS = 15000;

function code(n = 5) {
  const b = new Uint8Array(n);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
}

async function playerFromToken(env, token) {
  token = String(token || '').trim();
  if (!/^gp_[0-9a-f]{48}$/.test(token)) return null;
  return env.DB.prepare('SELECT * FROM gaspol_players WHERE token_hash = ?').bind(await hashPassword(token)).first();
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '');
    try {
      await ensureGaspolTables(env);
      if (path === '/api/gaspol/live/ws') {
        if (request.headers.get('Upgrade') !== 'websocket') return json({ ok: false, error: 'WebSocket only' }, 426);
        const room = (url.searchParams.get('room') || '').toUpperCase();
        if (!/^[A-Z0-9]{5}$/.test(room)) return json({ ok: false, error: 'Bad room code' }, 400);
        const p = await playerFromToken(env, url.searchParams.get('token'));
        if (!p) return json({ ok: false, code: 'NO_PLAYER', error: 'Enter a rider name first.' }, 401);
        if (banOf(p)) return bannedResponse(banOf(p));
        const bike = url.searchParams.get('bike') || '';
        if (!/^[a-zA-Z0-9_-]{1,40}$/.test(bike) || !ownsBike(p, bike)) return json({ ok: false, error: 'Unknown bike.' }, 400);
        const h = new Headers(request.headers);
        h.set('X-Gp-Player', JSON.stringify({ id: p.id, name: p.name, bike, rider: cleanRider(url.searchParams.get('rider')) }));
        const stub = env.ROOMS.get(env.ROOMS.idFromName(room));
        return stub.fetch(new Request(request.url, { headers: h }));
      }
      if (request.method !== 'POST') return json({ ok: false, error: 'Not found' }, 404);
      const p = await playerFromToken(env, request.headers.get('X-Gaspol-Token'));
      if (!p) return json({ ok: false, code: 'NO_PLAYER', error: 'Enter a rider name first.' }, 401);
      if (banOf(p) && !path.endsWith('cancel')) return bannedResponse(banOf(p));
      if (path === '/api/gaspol/live/room') return json({ ok: true, room: code() });
      if (path === '/api/gaspol/live/match' || path === '/api/gaspol/live/cancel') {
        const body = path.endsWith('cancel') ? await request.json().catch(() => ({})) : {};
        const stub = env.MATCH.get(env.MATCH.idFromName('quick'));
        return stub.fetch('https://match/', {
          method: 'POST',
          body: JSON.stringify({ op: path.endsWith('cancel') ? 'cancel' : 'join', pid: p.id, room: String(body.room || '') })
        });
      }
      return json({ ok: false, error: 'Not found' }, 404);
    } catch (err) {
      return json({ ok: false, error: err.message }, 500);
    }
  }
};

// One queue for quick match. Holds at most one waiting rider.
export class Match {
  constructor(state, env) { this.state = state; this.env = env; this.waiting = null; }
  async fetch(request) {
    const { op, pid, room } = await request.json();
    const now = Date.now();
    if (op === 'cancel') {
      if (this.waiting && this.waiting.room === room) this.waiting = null;
      return json({ ok: true });
    }
    const w = this.waiting;
    if (w && now - w.at < QUICK_WAIT_MS && w.pid !== pid) {
      this.waiting = null;
      return json({ ok: true, room: w.room, host: false });
    }
    const r = code();
    this.waiting = { room: r, pid, at: now };
    return json({ ok: true, room: r, host: true });
  }
}

// One race room for two riders.
export class Room {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.players = [];   // { ws, info, ready, again, done, sim, left, n, nT }
    this.phase = 'wait'; // wait | prep | race | over
    this.timer = null;
  }

  async fetch(request) {
    const info = JSON.parse(request.headers.get('X-Gp-Player') || 'null');
    if (!info) return new Response('no player', { status: 400 });
    const pair = new WebSocketPair();
    const [client, ws] = Object.values(pair);
    ws.accept();
    const live = this.players.filter((x) => !x.left);
    if (live.length >= 2 || live.some((x) => x.info.id === info.id)) {
      ws.send(JSON.stringify({ t: 'full', error: live.length >= 2 ? 'This room already has two riders.' : 'You are already in this room.' }));
      ws.close(4000, 'full');
      return new Response(null, { status: 101, webSocket: client });
    }
    if (this.phase === 'over' || this.phase === 'race') { this.players = live; this.phase = 'wait'; }
    const me = { ws, info, ready: false, again: false, done: false, sim: null, left: false, n: 0, nT: 0 };
    this.players.push(me);
    ws.addEventListener('message', (e) => this.onMessage(me, e.data));
    ws.addEventListener('close', () => this.onClose(me));
    ws.addEventListener('error', () => this.onClose(me));
    this.send(me, { t: 'hello', you: info.name });
    if (this.players.length === 2) this.prep();
    return new Response(null, { status: 101, webSocket: client });
  }

  other(me) { return this.players.find((x) => x !== me) || null; }
  send(p, m) { try { if (p && !p.left) p.ws.send(JSON.stringify(m)); } catch (e) { /* gone */ } }

  prep() {
    this.phase = 'prep';
    for (const p of this.players) {
      Object.assign(p, { ready: false, again: false, done: false, sim: null });
      const o = this.other(p);
      this.send(p, { t: 'opp', name: o.info.name, bike: o.info.bike, rider: o.info.rider });
    }
  }

  onMessage(me, raw) {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    const o = this.other(me);
    if (m.t === 'ready' && this.phase === 'prep') {
      me.ready = true;
      if (this.players.length === 2 && this.players.every((p) => p.ready)) {
        this.phase = 'race';
        for (const p of this.players) this.send(p, { t: 'go' });
        this.setTimer(80000);
      }
    } else if (m.t === 'st' && this.phase === 'race') {
      // relay, at most ~30 a second
      const now = Date.now();
      if (now - me.nT > 1000) { me.nT = now; me.n = 0; }
      if (++me.n > 30) return;
      m.t = 'ost';
      this.send(o, m);
    } else if (m.t === 'done' && this.phase === 'race' && !me.done) {
      me.done = true;
      this.finish(me, m).catch(() => {});
    } else if (m.t === 'again' && this.phase === 'over') {
      me.again = true;
      this.send(o, { t: 'again' });
      if (this.players.length === 2 && this.players.every((p) => p.again && !p.left)) this.prep();
    } else if (m.t === 'ping') {
      this.send(me, { t: 'pong', c: m.c });
    }
  }

  async finish(me, m) {
    me.setup = await setupOf(this.env, me.info.id, me.info.bike);
    const spec = await bikeSpec(this.env, me.info.bike, me.setup);
    me.sim = spec ? replay(spec, m.seed, m.tape) : null;
    if (this.players.every((p) => p.done || p.left)) await this.judge();
    else this.setTimer(35000);
  }

  setTimer(ms) {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { this.timer = null; if (this.phase === 'race') this.judge().catch(() => {}); }, ms);
  }

  async judge() {
    if (this.phase !== 'race') return;
    this.phase = 'over';
    if (this.timer) { clearTimeout(this.timer); this.timer = null; }
    const [a, b] = this.players;
    const fin = (p) => (p && p.sim && p.sim.finished ? p.sim.finishK : Infinity);
    const fa = fin(a), fb = fin(b);
    const winner = fa === fb ? null : fa < fb ? a : b;
    const view = (p) => ({ name: p.info.name, bike: p.info.bike, finished: !!(p.sim && p.sim.finished), et: p.sim ? p.sim.et : null, trap: p.sim ? p.sim.trap : 0, top: p.sim ? p.sim.top : 0, perfect: p.sim ? p.sim.perfect : 0, left: p.left });
    for (const p of this.players) {
      const o = this.other(p);
      let out = null;
      try {
        const row = await this.env.DB.prepare('SELECT * FROM gaspol_players WHERE id = ?').bind(p.info.id).first();
        if (row) out = await settleRace(this.env, row, { bike: p.info.bike, rider: p.info.rider, sim: p.sim, setup: p.setup, win: winner === p, mode: 'live' });
      } catch (e) { out = null; }
      this.send(p, { t: 'result', win: winner === p, tie: !winner && fa !== Infinity, you: view(p), opp: o ? view(o) : null, reward: out && out.reward, player: out && out.player });
    }
    this.players = this.players.filter((p) => !p.left);
  }

  onClose(me) {
    if (me.left) return;
    me.left = true;
    const o = this.other(me);
    this.send(o, { t: 'left', name: me.info.name });
    if (this.phase === 'race') {
      if (this.players.every((p) => p.done || p.left)) this.judge().catch(() => {});
    } else {
      this.players = this.players.filter((p) => p !== me);
      if (this.phase !== 'over') this.phase = 'wait';
    }
  }
}
