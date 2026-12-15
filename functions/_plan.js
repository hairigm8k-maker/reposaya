// ============================================
// PLAN EXPIRY
// ============================================
// Paid / student plans carry users.plan_expires_at. After it passes the
// account gets a grace period (Admin > Settings > "Expired plan grace", default
// 7 days) where everything still works and the dashboard shows a warning.
// After the grace period the account is "locked":
//   - POST/PUT/PATCH to site, file, upload, deploy and domain APIs -> 402
//   - published sites show a "paused" page (workers/sitehost-router)
// Nothing is deleted. Extending the plan in the admin panel unlocks at once.
// Free plans, admins and accounts without an expiry date never lock.

export const DEFAULT_GRACE_DAYS = 7;
const DAY_MS = 86400000;

let graceCache = { value: null, expires: 0 };

export async function getGraceDays(env) {
  const now = Date.now();
  if (graceCache.value !== null && graceCache.expires > now) return graceCache.value;
  let days = DEFAULT_GRACE_DAYS;
  try {
    const row = await env.DB.prepare("SELECT value FROM global_settings WHERE key = 'expiry_grace_days'").first();
    const n = row ? parseInt(row.value, 10) : NaN;
    if (!isNaN(n) && n >= 0 && n <= 365) days = n;
  } catch (e) {}
  graceCache = { value: days, expires: now + 60000 };
  return days;
}

export function clearGraceCache() { graceCache = { value: null, expires: 0 }; }

// D1 stores either ISO strings or "YYYY-MM-DD HH:MM:SS" (UTC).
export function parseDbDate(v) {
  if (!v) return NaN;
  let s = String(v).trim();
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}(:\d{2})?$/.test(s)) s = s.replace(' ', 'T') + 'Z';
  return Date.parse(s);
}

export function planState(user, graceDays, now) {
  now = now || Date.now();
  const none = { expired: false, locked: false };
  if (!user || user.role !== 'user' || !user.plan || user.plan === 'free') return none;
  const exp = parseDbDate(user.plan_expires_at);
  if (isNaN(exp) || now <= exp) return none;
  const locksAt = exp + graceDays * DAY_MS;
  return {
    expired: true,
    locked: now >= locksAt,
    plan: user.plan,
    expires_at: new Date(exp).toISOString(),
    locks_at: new Date(locksAt).toISOString()
  };
}

export async function getUserPlanState(env, userId) {
  try {
    const user = await env.DB.prepare('SELECT role, plan, plan_expires_at FROM users WHERE id = ?').bind(userId).first();
    return planState(user, await getGraceDays(env));
  } catch (e) {
    return { expired: false, locked: false };
  }
}

// Write endpoints a locked account cannot use (DELETE stays allowed so people can tidy up).
const LOCKED_PREFIXES = ['/api/site', '/api/upload', '/api/files', '/api/cli/deploy', '/api/custom-domain'];
const LOCKED_METHODS = ['POST', 'PUT', 'PATCH'];

export function isPlanGatedRequest(method, pathname) {
  if (LOCKED_METHODS.indexOf(method) < 0) return false;
  for (let i = 0; i < LOCKED_PREFIXES.length; i++) {
    const p = LOCKED_PREFIXES[i];
    if (pathname === p || pathname.indexOf(p + '/') === 0 || pathname.indexOf(p + '.') === 0 || (p === '/api/site' && pathname.indexOf('/api/sites') === 0)) return true;
  }
  return false;
}
