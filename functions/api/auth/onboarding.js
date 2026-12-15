import { getCookie, verifySession, json } from '../../_utils.js';
import { getImpersonation } from '../../_impersonate.js';

// First-login guide (dashboard/tour.js).
// GET  -> { show }  true for a new account that has not finished or skipped the tour
// POST { status: 'done' | 'skipped' } -> remembers it so the tour does not open again
const NEW_ACCOUNT_DAYS = 30; // older accounts can still open it from Help > Take the Tour

async function ensureTable(env) {
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS user_onboarding (user_id INTEGER PRIMARY KEY, status TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime(\'now\')))'
  ).run();
}

export async function onRequestGet({ request, env }) {
  const token = getCookie(request, 'hh_session');
  const session = await verifySession(env, token);
  if (!session) return json({ ok: false, error: 'Unauthorized' }, 401);
  try {
    // an admin using "Login as user" should not get the user's first-login guide
    if (await getImpersonation(env, token)) return json({ ok: true, show: false });
    await ensureTable(env);
    const row = await env.DB.prepare('SELECT status FROM user_onboarding WHERE user_id = ?').bind(session.userId).first();
    if (row) return json({ ok: true, show: false, status: row.status });
    const user = await env.DB.prepare(
      'SELECT created_at >= datetime(\'now\', ?) AS is_new FROM users WHERE id = ?'
    ).bind('-' + NEW_ACCOUNT_DAYS + ' days', session.userId).first();
    return json({ ok: true, show: !!(user && user.is_new) });
  } catch (err) {
    return json({ ok: true, show: false });
  }
}

export async function onRequestPost({ request, env }) {
  const token = getCookie(request, 'hh_session');
  const session = await verifySession(env, token);
  if (!session) return json({ ok: false, error: 'Unauthorized' }, 401);
  let body;
  try { body = await request.json(); } catch (e) { body = {}; }
  const status = body && body.status === 'skipped' ? 'skipped' : 'done';
  try {
    if (await getImpersonation(env, token)) return json({ ok: true, saved: false });
    await ensureTable(env);
    await env.DB.prepare(
      'INSERT INTO user_onboarding (user_id, status, updated_at) VALUES (?, ?, datetime(\'now\')) ' +
      'ON CONFLICT(user_id) DO UPDATE SET status = excluded.status, updated_at = excluded.updated_at'
    ).bind(session.userId, status).run();
    return json({ ok: true, saved: true });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
