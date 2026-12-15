import { json, getCookie, verifySession, verifySessionKey, createSession, deleteSession, clearCookie, buildCookie } from '../../_utils.js';
import { logAdmin } from '../../_admin.js';
import { getImpersonation } from '../../_impersonate.js';

// POST /api/auth/impersonate-stop
// Ends a "login as user" session and signs the admin back in.
export async function onRequestPost({ request, env }) {
  const token = getCookie(request, 'hh_session');
  const imp = await getImpersonation(env, token);
  if (!imp) return json({ ok: false, error: 'You are not logged in as another user.' }, 400);

  try {
    await deleteSession(env, token);
    await env.DB.prepare('DELETE FROM impersonations WHERE token = ?').bind(imp.token).run();
  } catch (e) {}

  const legacy = imp.admin_token && imp.admin_token.indexOf('h1_') !== 0;
  const admin = legacy ? await verifySession(env, imp.admin_token) : await verifySessionKey(env, imp.admin_token);
  if (!admin || (admin.role !== 'admin' && admin.role !== 'superadmin')) {
    // admin session expired or was revoked meanwhile: just sign out
    return json({ ok: true, redirect: '/' }, 200, { 'Set-Cookie': clearCookie('hh_session') });
  }

  let cookieToken;
  if (legacy) {
    cookieToken = imp.admin_token; // row from before hashed sessions
  } else {
    // only the key was kept, so swap the old admin session for a fresh one
    const fresh = await createSession(env, admin.userId, {
      userAgent: request.headers.get('User-Agent') || admin.userAgent || '',
      ip: request.headers.get('CF-Connecting-IP') || admin.ip || null
    });
    try { await env.DB.prepare('DELETE FROM sessions WHERE token = ?').bind(imp.admin_token).run(); } catch (e) {}
    cookieToken = fresh.token;
  }
  await logAdmin(env, admin.userId, 'user.impersonate_end', 'user', imp.user_id, null, request);
  return json({ ok: true, redirect: '/admin-hh/' }, 200, { 'Set-Cookie': buildCookie('hh_session', cookieToken) });
}
