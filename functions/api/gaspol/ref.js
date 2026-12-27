import { json } from '../../_utils.js';
import { ensureGaspolTables, cleanRef, REF_REWARD, REF_RACES } from '../../_gaspol.js';

// GET /api/gaspol/ref?code=ABC123 -> { name } of the rider who shared that invite link
export async function onRequestGet({ request, env }) {
  try {
    await ensureGaspolTables(env);
    const code = cleanRef(new URL(request.url).searchParams.get('code'));
    if (!code) return json({ ok: false, error: 'Bad invite code' }, 400);
    const r = await env.DB.prepare('SELECT name FROM gaspol_players WHERE ref_code = ? AND banned_until <= ?').bind(code, Date.now()).first();
    if (!r) return json({ ok: false, error: 'That invite link is not valid.' }, 404);
    return json({ ok: true, name: r.name, reward: REF_REWARD, races: REF_RACES }, 200, { 'Cache-Control': 'public, max-age=300' });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
