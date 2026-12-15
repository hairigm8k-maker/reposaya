import { sessionKey, verifySession, verifySessionKey, createSession, deleteSession, clearCookie, buildCookie, json } from './_utils.js';
import { logAdmin } from './_admin.js';

// ============================================
// "LOGIN AS USER" (admin impersonation)
// ============================================
// An admin gets a short-lived session for a normal user. The admin's own
// session is remembered here by its key (a hash, never the raw token), so
// "Return to admin" can check it is still valid and sign the admin back in.

export const IMPERSONATION_TTL_S = 2 * 60 * 60; // 2 hours

// Account-level actions an admin must not take while acting as a user.
export const BLOCKED_WHILE_IMPERSONATING = [
  '/api/auth/change-password',
  '/api/auth/delete-account',
  '/api/auth/deactivate',
  '/api/auth/api-keys',
  '/api/auth/sessions'
];

export async function ensureImpersonationTable(env) {
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS impersonations (' +
    'token TEXT PRIMARY KEY, admin_id INTEGER NOT NULL, admin_token TEXT NOT NULL, ' +
    'user_id INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime(\'now\')))'
  ).run();
}

// Returns { token, admin_id, admin_token, user_id, admin_name } when this raw
// cookie token is an impersonation. token / admin_token hold session keys
// (rows from before hashed sessions may still hold raw tokens).
export async function getImpersonation(env, token) {
  if (!token) return null;
  try {
    const key = await sessionKey(token);
    return await env.DB.prepare(
      'SELECT i.token, i.admin_id, i.admin_token, i.user_id, u.name AS admin_name, u.email AS admin_email ' +
      'FROM impersonations i LEFT JOIN users u ON u.id = i.admin_id WHERE i.token IN (?, ?)'
    ).bind(key, token).first();
  } catch (e) {
    return null; // table not created yet
  }
}

export function sessionCookie(token, maxAge) {
  return 'hh_session=' + token + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=' + maxAge;
}

// Ends a "login as user" session and signs the admin back in.
// Used by "Return to admin" and by a normal Log out while impersonating.
export async function endImpersonation(env, request, token, imp) {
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
