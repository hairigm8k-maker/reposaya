import { authenticate, json } from '../../_utils.js';
import { ensureContentTables } from '../../_content.js';

// GET /api/templates/:id -> one visible template including its HTML.
export async function onRequestGet({ request, env, params }) {
  const session = await authenticate(request, env);
  if (!session) return json({ ok: false, error: 'Unauthorized' }, 401);
  const id = parseInt(params.id, 10);
  if (!id) return json({ ok: false, error: 'Not found' }, 404);
  try {
    await ensureContentTables(env);
    const t = await env.DB.prepare(
      'SELECT id, name, category, description, html FROM site_templates WHERE id = ? AND active = 1'
    ).bind(id).first();
    return t ? json({ ok: true, template: t }) : json({ ok: false, error: 'Not found' }, 404);
  } catch (err) { return json({ ok: false, error: err.message }, 500); }
}
