import { requireAdmin, logAdmin } from '../../_admin.js';
import { json } from '../../_utils.js';
import { clearMaintenanceCache, MAX_MESSAGE_CHARS } from '../../_maintenance.js';
import { clearGraceCache, DEFAULT_GRACE_DAYS } from '../../_plan.js';

const DEFAULTS = {
  maintenance_mode: 'off',   // main website (homepage, dashboard, user APIs); admins bypass
  maintenance_sites: 'off',  // published sites on subdomains + custom domains (sitehost-router worker)
  maintenance_message: '',   // optional note on the maintenance pages
  signup_enabled: 'off', // hidden /h/h/register page is off until an admin turns it on
  announcement: '',
  max_sites_per_user: '20',
  expiry_grace_days: String(DEFAULT_GRACE_DAYS) // days an expired plan keeps working before it locks
};

export async function onRequestGet({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    const { results } = await env.DB.prepare('SELECT key, value FROM global_settings').all();
    const s = Object.assign({}, DEFAULTS);
    (results || []).forEach(function(r){ s[r.key] = r.value; });
    return json({ ok: true, settings: s });
  } catch (err) { return json({ ok: false, error: err.message }, 500); }
}

export async function onRequestPatch({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    const body = await request.json();
    const keys = Object.keys(body);
    for (var i = 0; i < keys.length; i++) {
      const k = keys[i];
      let v = String(body[k]);
      if (k === 'maintenance_mode' || k === 'maintenance_sites') v = v === 'on' ? 'on' : 'off';
      if (k === 'maintenance_message') v = v.trim().slice(0, MAX_MESSAGE_CHARS);
      if (k === 'expiry_grace_days') { const n = parseInt(v, 10); v = String(isNaN(n) ? DEFAULT_GRACE_DAYS : Math.max(0, Math.min(365, n))); }
      await env.DB.prepare(
        'INSERT INTO global_settings (key, value, updated_at) VALUES (?, ?, datetime(\'now\')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime(\'now\')'
      ).bind(k, v).run();
    }
    clearMaintenanceCache();
    clearGraceCache();
    const maint = ['maintenance_mode', 'maintenance_sites'].filter(function (k) { return k in body; })
      .map(function (k) { return k + '=' + (body[k] === 'on' ? 'on' : 'off'); });
    await logAdmin(env, guard.session.userId, 'settings.update', 'global', null, keys.join(', ') + (maint.length ? ' (' + maint.join(', ') + ')' : ''), request);
    return json({ ok: true });
  } catch (err) { return json({ ok: false, error: err.message }, 500); }
}
