import { requireAdmin, logAdmin } from '../../_admin.js';
import { json, getCookie, generateToken } from '../../_utils.js';
import { ensureImpersonationTable, IMPERSONATION_TTL_S, sessionCookie } from '../../_impersonate.js';

// POST /api/admin/impersonate { user_id }
// Signs the admin in as a normal user for up to 2 hours.
export async function onRequestPost({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;

  const adminToken = getCookie(request, 'hh_session');
  if (guard.session.isApiKey || !adminToken || guard.session.token !== adminToken) {
    return json({ ok: false, error: 'Sign in to the admin panel in a browser to use this.' }, 403);
  }

  let body;
  try { body = await request.json(); } catch (e) { body = {}; }
  const userId = parseInt(body && body.user_id, 10);
  if (!userId) return json({ ok: false, error: 'user_id is required' }, 400);
  if (userId === guard.session.userId) return json({ ok: false, error: 'That is your own account.' }, 400);

  try {
    const user = await env.DB.prepare('SELECT id, email, name, role, status FROM users WHERE id = ?').bind(userId).first();
    if (!user) return json({ ok: false, error: 'User not found' }, 404);
    if (user.role !== 'user') return json({ ok: false, error: 'You can only log in as a normal user, not another admin.' }, 403);
    if (user.status !== 'active') return json({ ok: false, error: 'This account is ' + user.status + '. Activate it first.' }, 409);

    await ensureImpersonationTable(env);
    // tidy up rows whose sessions are long gone
    await env.DB.prepare('DELETE FROM impersonations WHERE created_at < datetime(\'now\', \'-1 day\')').run();

    const token = generateToken(32);
    const expiresAt = new Date(Date.now() + IMPERSONATION_TTL_S * 1000).toISOString();
    const ip = request.headers.get('CF-Connecting-IP') || null;
    await env.DB.prepare(
      'INSERT INTO sessions (token, user_id, expires_at, user_agent, ip, last_active) VALUES (?, ?, ?, ?, ?, datetime(\'now\'))'
    ).bind(token, user.id, expiresAt, 'Admin impersonation', ip).run();
    await env.DB.prepare(
      'INSERT INTO impersonations (token, admin_id, admin_token, user_id) VALUES (?, ?, ?, ?)'
    ).bind(token, guard.session.userId, adminToken, user.id).run();

    await logAdmin(env, guard.session.userId, 'user.impersonate', 'user', user.id, user.email, request);
    return json({ ok: true, redirect: '/dashboard/' }, 200, { 'Set-Cookie': sessionCookie(token, IMPERSONATION_TTL_S) });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
