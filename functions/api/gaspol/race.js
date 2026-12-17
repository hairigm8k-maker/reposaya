import { json } from '../../_utils.js';
import { ensureGaspolTables, playerFromRequest, publicPlayer, needPlayer, owned, STARTER } from '../../_gaspol.js';

// POST /api/gaspol/race { bike, et, trap, win, finished, perfect }
// The race runs in the browser, so the server only sanity-checks the numbers,
// spaces races out and decides the reward.
const MIN_GAP_MS = 9000;

export async function onRequestPost({ request, env }) {
  try {
    await ensureGaspolTables(env);
    const p = await playerFromRequest(env, request);
    if (!p) return needPlayer();
    const b = await request.json().catch(function () { return {}; });

    const bike = String(b.bike || '');
    const key = 'bike:' + bike;
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(bike) || (owned(p).indexOf(key) < 0 && STARTER.indexOf(key) < 0)) {
      return json({ ok: false, error: 'Unknown bike.' }, 400);
    }
    const now = Date.now();
    if (now - Number(p.last_race_at || 0) < MIN_GAP_MS) return json({ ok: false, code: 'TOO_FAST', error: 'Slow down.' }, 429);

    const finished = !!b.finished;
    const et = Number(b.et), trap = Number(b.trap);
    const valid = finished && isFinite(et) && et >= 8 && et <= 90 && isFinite(trap) && trap > 0 && trap < 260;
    const win = valid && !!b.win;
    const perfect = Math.max(0, Math.min(6, parseInt(b.perfect, 10) || 0));

    let record = false;
    if (valid) {
      const prev = await env.DB.prepare('SELECT et FROM gaspol_records WHERE player_id = ? AND bike = ?').bind(p.id, bike).first();
      if (!prev || et < prev.et) {
        record = true;
        await env.DB.prepare(
          "INSERT INTO gaspol_records (player_id, bike, et, trap, created_at) VALUES (?, ?, ?, ?, datetime('now')) " +
          "ON CONFLICT(player_id, bike) DO UPDATE SET et = excluded.et, trap = excluded.trap, created_at = excluded.created_at"
        ).bind(p.id, bike, Math.round(et * 1000) / 1000, Math.round(trap * 10) / 10).run();
      }
    }
    const coins = (valid ? 40 : 5) + (win ? 100 : 0) + perfect * 10 + (record ? 50 : 0);
    const xp = (valid ? 60 : 10) + (win ? 120 : 0) + perfect * 15 + (record ? 50 : 0);

    await env.DB.prepare(
      "UPDATE gaspol_players SET coins = coins + ?, xp = xp + ?, wins = wins + ?, races = races + 1, last_race_at = ?, updated_at = datetime('now') WHERE id = ?"
    ).bind(coins, xp, win ? 1 : 0, now, p.id).run();
    const np = await env.DB.prepare('SELECT * FROM gaspol_players WHERE id = ?').bind(p.id).first();
    return json({ ok: true, reward: { coins: coins, xp: xp, record: record }, player: await publicPlayer(env, np) });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
