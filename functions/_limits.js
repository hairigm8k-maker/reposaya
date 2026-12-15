import { json } from './_utils.js';

// Admin > Settings > "Max Sites per User" (global_settings.max_sites_per_user).
// 0 = no limit. Admins are never limited.
export const DEFAULT_MAX_SITES = 20;

export async function getMaxSites(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM global_settings WHERE key = 'max_sites_per_user'").first();
    const n = row ? parseInt(row.value, 10) : NaN;
    return isNaN(n) || n < 0 ? DEFAULT_MAX_SITES : n;
  } catch (e) {
    return DEFAULT_MAX_SITES;
  }
}

// Returns a 403 Response when this user may not create another site, else null.
export async function siteLimitResponse(env, session) {
  if (!session || session.role === 'admin' || session.role === 'superadmin') return null;
  const max = await getMaxSites(env);
  if (!max) return null;
  const row = await env.DB.prepare('SELECT COUNT(*) AS n FROM sites WHERE user_id = ?').bind(session.userId).first();
  const n = row ? row.n : 0;
  if (n < max) return null;
  return json({
    ok: false, code: 'SITE_LIMIT', limit: max, count: n,
    error: 'You have reached the limit of ' + max + ' sites. Delete a site you no longer need, or contact support for more.'
  }, 403);
}
