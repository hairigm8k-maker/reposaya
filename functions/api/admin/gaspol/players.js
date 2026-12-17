import { requireAdmin, logAdmin } from '../../../_admin.js';
import { json } from '../../../_utils.js';
import { ensureGaspolTables } from '../../../_gaspol.js';

// GET   ?q=         -> latest players (name search)
// PATCH { id, coins_delta }  -> give or take coins
export async function onRequestGet({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureGaspolTables(env);
    const q = String(new URL(request.url).searchParams.get('q') || '').trim().toUpperCase().slice(0, 14);
    const sql = 'SELECT id, name, coins, xp, wins, races, owned, created_at, updated_at FROM gaspol_players' +
      (q ? ' WHERE name LIKE ?' : '') + ' ORDER BY updated_at DESC LIMIT 100';
    const st = q ? env.DB.prepare(sql).bind('%' + q + '%') : env.DB.prepare(sql);
    const { results } = await st.all();
    return json({ ok: true, players: results || [] });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureGaspolTables(env);
    const b = await request.json();
    const id = parseInt(b.id, 10), d = parseInt(b.coins_delta, 10);
    if (!id || !d || Math.abs(d) > 1000000) return json({ ok: false, error: 'Player and amount required' }, 400);
    await env.DB.prepare("UPDATE gaspol_players SET coins = MAX(0, coins + ?), updated_at = datetime('now') WHERE id = ?").bind(d, id).run();
    await logAdmin(env, guard.session.userId, 'gaspol.coins', 'gaspol_player', id, String(d), request);
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
