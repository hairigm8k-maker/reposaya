import { sessionKey } from './_utils.js';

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
