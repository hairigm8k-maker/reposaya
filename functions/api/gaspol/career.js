import { json } from '../../_utils.js';
import { ensureGaspolTables, playerFromRequest, needPlayer, banOf, bannedResponse, startKing } from '../../_gaspol.js';

// POST /api/gaspol/career { op: 'start' }
// Calls out the next Street King: returns the seed and the king's bike + parts
// for one race. Post that race to /api/gaspol/race with mode 'boss'.
export async function onRequestPost({ request, env }) {
  try {
    await ensureGaspolTables(env);
    const p = await playerFromRequest(env, request);
    if (!p) return needPlayer();
    if (banOf(p)) return bannedResponse(banOf(p));
    const b = await request.json().catch(function () { return {}; });
    if (b.op !== 'start') return json({ ok: false, error: 'Unknown action.' }, 400);
    const r = await startKing(env, p);
    if (r.error) return json({ ok: false, code: 'CAREER', error: r.error }, 400);
    return json({ ok: true, race: r }, 200, { 'Cache-Control': 'no-store' });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
