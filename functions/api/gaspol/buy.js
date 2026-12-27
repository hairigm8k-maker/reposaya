import { json } from '../../_utils.js';
import { ensureGaspolTables, playerFromRequest, publicPlayer, needPlayer, owned, priceOf, STARTER, banOf, bannedResponse } from '../../_gaspol.js';

// POST /api/gaspol/buy { item: "bike:kapcaiMP" }
export async function onRequestPost({ request, env }) {
  try {
    await ensureGaspolTables(env);
    const p = await playerFromRequest(env, request);
    if (!p) return needPlayer();
    if (banOf(p)) return bannedResponse(banOf(p));
    const body = await request.json().catch(function () { return {}; });
    const key = String(body.item || '');
    const price = await priceOf(env, key);
    if (price === null) return json({ ok: false, error: 'That item is not in the shop.' }, 404);

    const have = owned(p);
    if (have.indexOf(key) >= 0 || STARTER.indexOf(key) >= 0) return json({ ok: true, player: await publicPlayer(env, p) });

    have.push(key);
    // the coin check sits in the UPDATE so two taps cannot spend the same coins twice
    const res = await env.DB.prepare(
      "UPDATE gaspol_players SET coins = coins - ?, owned = ?, updated_at = datetime('now') WHERE id = ? AND coins >= ?"
    ).bind(price, JSON.stringify(have), p.id, price).run();
    if (!res.meta || !res.meta.changes) return json({ ok: false, code: 'COINS', error: 'Not enough coins.' }, 402);

    const np = await env.DB.prepare('SELECT * FROM gaspol_players WHERE id = ?').bind(p.id).first();
    return json({ ok: true, player: await publicPlayer(env, np) });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
