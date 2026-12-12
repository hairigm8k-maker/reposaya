import { authenticate, json } from '../../_utils.js';
import { ensureContentTables } from '../../_content.js';

// GET /api/templates -> visible templates (without their HTML) for the dashboard.
export async function onRequestGet({ request, env }) {
  const session = await authenticate(request, env);
  if (!session) return json({ ok: false, error: 'Unauthorized' }, 401);
  try {
    await ensureContentTables(env);
    const { results } = await env.DB.prepare(
      'SELECT id, name, category, description FROM site_templates WHERE active = 1 ORDER BY sort_order ASC, id ASC'
    ).all();
    return json({ ok: true, templates: results || [] });
  } catch (err) { return json({ ok: false, error: err.message }, 500); }
}
