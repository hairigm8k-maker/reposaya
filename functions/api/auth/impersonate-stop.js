import { json, getCookie, verifySession, clearCookie } from '../../_utils.js';
import { logAdmin } from '../../_admin.js';
import { getImpersonation, sessionCookie } from '../../_impersonate.js';

// POST /api/auth/impersonate-stop
// Ends a "login as user" session and puts the admin's own session back.
export async function onRequestPost({ request, env }) {
  const token = getCookie(request, 'hh_session');
  const imp = await getImpersonation(env, token);
  if (!imp) return json({ ok: false, error: 'You are not logged in as another user.' }, 400);

  try {
    await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(token).run();
    await env.DB.prepare('DELETE FROM impersonations WHERE token = ?').bind(token).run();
  } catch (e) {}

  const admin = await verifySession(env, imp.admin_token);
  if (!admin || (admin.role !== 'admin' && admin.role !== 'superadmin')) {
    // admin session expired or was revoked meanwhile: just sign out
    return json({ ok: true, redirect: '/' }, 200, { 'Set-Cookie': clearCookie('hh_session') });
  }
  await logAdmin(env, admin.userId, 'user.impersonate_end', 'user', imp.user_id, null, request);
  return json({ ok: true, redirect: '/admin-hh/' }, 200, { 'Set-Cookie': sessionCookie(imp.admin_token, 604800) });
}
