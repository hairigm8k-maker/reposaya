import { json } from '../../_utils.js';
import { ensureGaspolTables } from '../../_gaspol.js';

// GET /api/gaspol/leaderboard?bike=kapcai110 -> fastest 402 m times on that bike
export async function onRequestGet({ request, env }) {
  try {
    await ensureGaspolTables(env);
    const bike = String(new URL(request.url).searchParams.get('bike') || '');
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(bike)) return json({ ok: false, error: 'bike required' }, 400);
    const { results } = await env.DB.prepare(
      'SELECT p.name, r.et, r.trap, g.id AS ghost FROM gaspol_records r JOIN gaspol_players p ON p.id = r.player_id ' +
      'LEFT JOIN gaspol_ghosts g ON g.player_id = r.player_id AND g.bike = r.bike WHERE r.bike = ? AND p.banned_until <= ? ORDER BY r.et ASC LIMIT 20'
    ).bind(bike, Date.now()).all();
    return json({ ok: true, rows: results || [] }, 200, { 'Cache-Control': 'public, max-age=30' });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
