import { json } from '../../_utils.js';
import { ensureGaspolTables, ghostById, publicGhost, playerFromRequest } from '../../_gaspol.js';

// GET /api/gaspol/ghost?id=12              -> one ghost (challenge links)
// GET /api/gaspol/ghost?bike=kapcai110&near=15.2
//   -> a random ghost of another player close to that time (quick match fallback)
export async function onRequestGet({ request, env }) {
  try {
    await ensureGaspolTables(env);
    const q = new URL(request.url).searchParams;
    const id = parseInt(q.get('id') || '', 10);
    if (id > 0) {
      const g = await ghostById(env, id);
      if (!g) return json({ ok: false, error: 'That ghost is gone.' }, 404);
      return json({ ok: true, ghost: publicGhost(g) }, 200, { 'Cache-Control': 'public, max-age=60' });
    }
    const bike = String(q.get('bike') || '');
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(bike)) return json({ ok: false, error: 'bike required' }, 400);
    const near = Number(q.get('near')) || 0;
    const me = await playerFromRequest(env, request);
    const self = me ? me.id : 0;
    const pick = async (lo, hi) => env.DB.prepare(
      'SELECT g.id, g.bike, g.rider, g.seed, g.tape, g.et, g.trap, g.setup, p.name FROM gaspol_ghosts g JOIN gaspol_players p ON p.id = g.player_id ' +
      'WHERE g.bike = ? AND g.player_id != ? AND p.banned_until <= ? AND g.et BETWEEN ? AND ? ORDER BY RANDOM() LIMIT 1'
    ).bind(bike, self, Date.now(), lo, hi).first();
    let g = near > 0 ? await pick(near - 1.5, near + 1.5) : null;
    if (!g) g = await pick(0, 999);
    return json({ ok: true, ghost: g ? publicGhost(g) : null });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
