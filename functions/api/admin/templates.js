import { requireAdmin, logAdmin } from '../../_admin.js';
import { json } from '../../_utils.js';
import { ensureContentTables, str, patchRow, TEMPLATE_MAX_CHARS } from '../../_content.js';

function checkHtml(v) {
  var h = String(v == null ? '' : v);
  if (!h.trim()) return { error: 'HTML required' };
  if (h.length > TEMPLATE_MAX_CHARS) return { error: 'HTML too large (max 500 KB)' };
  return h;
}
function checkName(v) {
  var n = str(v, 100);
  return n ? n : { error: 'Name required' };
}

export async function onRequestGet({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureContentTables(env);
    const id = parseInt(new URL(request.url).searchParams.get('id'), 10);
    if (id) {
      const t = await env.DB.prepare('SELECT * FROM site_templates WHERE id = ?').bind(id).first();
      return t ? json({ ok: true, template: t }) : json({ ok: false, error: 'Not found' }, 404);
    }
    const { results } = await env.DB.prepare(
      'SELECT id, name, category, description, LENGTH(html) AS size, sort_order, active, updated_at FROM site_templates ORDER BY sort_order ASC, id ASC'
    ).all();
    return json({ ok: true, templates: results || [] });
  } catch (err) { return json({ ok: false, error: err.message }, 500); }
}

export async function onRequestPost({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureContentTables(env);
    const b = await request.json();
    const name = checkName(b.name); if (name.error) return json({ ok: false, error: name.error }, 400);
    const html = checkHtml(b.html); if (html.error) return json({ ok: false, error: html.error }, 400);
    const last = await env.DB.prepare('SELECT COALESCE(MAX(sort_order),0) AS m FROM site_templates').first();
    const res = await env.DB.prepare(
      'INSERT INTO site_templates (name, category, description, html, sort_order) VALUES (?, ?, ?, ?, ?)'
    ).bind(name, str(b.category, 40).toLowerCase() || null, str(b.description, 300) || null, html, Number(last.m || 0) + 1).run();
    const id = res.meta ? res.meta.last_row_id : null;
    await logAdmin(env, guard.session.userId, 'template.create', 'template', id, name, request);
    return json({ ok: true, id: id });
  } catch (err) { return json({ ok: false, error: err.message }, 500); }
}

export async function onRequestPatch({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureContentTables(env);
    const r = await patchRow(env, 'site_templates', await request.json(), {
      name: ['name', checkName],
      category: ['category', function (v) { return str(v, 40).toLowerCase() || null; }],
      description: ['description', function (v) { return str(v, 300) || null; }],
      html: ['html', checkHtml]
    });
    if (r.error) return json({ ok: false, error: r.error }, 400);
    await logAdmin(env, guard.session.userId, 'template.' + r.action, 'template', r.id || null, r.detail || null, request);
    return json({ ok: true });
  } catch (err) { return json({ ok: false, error: err.message }, 500); }
}

export async function onRequestDelete({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  const id = parseInt(new URL(request.url).searchParams.get('id'), 10);
  if (!id) return json({ ok: false, error: 'ID required' }, 400);
  try {
    await ensureContentTables(env);
    await env.DB.prepare('DELETE FROM site_templates WHERE id = ?').bind(id).run();
    await logAdmin(env, guard.session.userId, 'template.delete', 'template', id, null, request);
    return json({ ok: true });
  } catch (err) { return json({ ok: false, error: err.message }, 500); }
}
