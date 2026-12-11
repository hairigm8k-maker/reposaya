import { authenticate, isStudentUser, studentBlocked, json } from '../../_utils.js';

export async function onRequestGet({ request, env }) {
  const session = await authenticate(request, env);
  if (!session) return json({ ok: false, error: 'Unauthorized. Provide API key via Authorization: Bearer hh_live_xxx' }, 401);
  if (await isStudentUser(env, session.userId)) return studentBlocked('CLI access');

  try {
    const { results } = await env.DB.prepare(
      'SELECT id, name, subdomain, status, created_at, updated_at FROM sites WHERE user_id = ? ORDER BY created_at DESC'
    ).bind(session.userId).all();
    return json({ ok: true, sites: results || [] });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
