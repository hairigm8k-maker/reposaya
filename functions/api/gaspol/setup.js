import { json } from '../../_utils.js';
import {
  ensureGaspolTables, playerFromRequest, needPlayer, ownsBike, publicPlayer, setupOf, banOf, bannedResponse
} from '../../_gaspol.js';
import { PARTS, partPrice, cleanTune } from '../../../gaspol/js/tune.js';

// POST /api/gaspol/setup
//   { bike, op: 'buy', part }   buys the next stage of a part with coins
//   { bike, op: 'tune', tune }  saves the free tuning (sprocket, gearing, limiter, tyre)
// The setup is kept here so the server replays every race with it.
export async function onRequestPost({ request, env }) {
  try {
    await ensureGaspolTables(env);
    const p = await playerFromRequest(env, request);
    if (!p) return needPlayer();
    if (banOf(p)) return bannedResponse(banOf(p));
    const b = await request.json().catch(function () { return {}; });

    const bike = String(b.bike || '');
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(bike) || !ownsBike(p, bike)) return json({ ok: false, error: 'You do not own that bike.' }, 400);
    const cur = await setupOf(env, p.id, bike);
    await env.DB.prepare("INSERT OR IGNORE INTO gaspol_setups (player_id, bike, parts, tune) VALUES (?, ?, '{}', '{}')").bind(p.id, bike).run();
    const row = await env.DB.prepare('SELECT parts FROM gaspol_setups WHERE player_id = ? AND bike = ?').bind(p.id, bike).first();

    if (b.op === 'buy') {
      const part = String(b.part || '');
      if (!Object.prototype.hasOwnProperty.call(PARTS, part)) return json({ ok: false, error: 'Unknown part.' }, 400);
      const lvl = cur.parts[part];
      const price = partPrice(part, lvl);
      if (price === null) return json({ ok: false, code: 'MAXED', error: 'That part is fully upgraded.' }, 400);
      // coins first, only if there are enough; then the part, only if nobody changed it meanwhile
      const paid = await env.DB.prepare("UPDATE gaspol_players SET coins = coins - ?, updated_at = datetime('now') WHERE id = ? AND coins >= ?")
        .bind(price, p.id, price).run();
      if (!paid.meta || paid.meta.changes !== 1) return json({ ok: false, code: 'COINS', error: 'Not enough coins.' }, 400);
      const parts = Object.assign({}, cur.parts, { [part]: lvl + 1 });
      const set = await env.DB.prepare("UPDATE gaspol_setups SET parts = ?, updated_at = datetime('now') WHERE player_id = ? AND bike = ? AND parts = ?")
        .bind(JSON.stringify(parts), p.id, bike, row.parts).run();
      if (!set.meta || set.meta.changes !== 1) {
        await env.DB.prepare('UPDATE gaspol_players SET coins = coins + ? WHERE id = ?').bind(price, p.id).run();
        return json({ ok: false, error: 'Try that again.' }, 409);
      }
    } else if (b.op === 'tune') {
      await env.DB.prepare("UPDATE gaspol_setups SET tune = ?, updated_at = datetime('now') WHERE player_id = ? AND bike = ?")
        .bind(JSON.stringify(cleanTune(b.tune)), p.id, bike).run();
    } else {
      return json({ ok: false, error: 'Unknown action.' }, 400);
    }

    const np = await env.DB.prepare('SELECT * FROM gaspol_players WHERE id = ?').bind(p.id).first();
    return json({ ok: true, player: await publicPlayer(env, np) });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
