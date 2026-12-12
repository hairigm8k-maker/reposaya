import { requireAdmin, logAdmin } from '../../_admin.js';
import { json } from '../../_utils.js';
import { ensureContentTables, str, cleanCategories, patchRow, PROMPT_MAX_CHARS } from '../../_content.js';

function checkBody(v) {
  var b = String(v == null ? '' : v);
  if (!b.trim()) return { error: 'Prompt text required' };
  if (b.length > PROMPT_MAX_CHARS) return { error: 'Prompt too long (max 50,000 characters)' };
  return b;
}
function checkTitle(v) {
  var t = str(v, 120);
  return t ? t : { error: 'Title required' };
}

export async function onRequestGet({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureContentTables(env);
    const { results } = await env.DB.prepare(
      'SELECT id, title, tag, description, categories, body, sort_order, active, updated_at FROM ai_prompts ORDER BY sort_order ASC, id ASC'
    ).all();
    return json({ ok: true, prompts: results || [] });
  } catch (err) { return json({ ok: false, error: err.message }, 500); }
}

export async function onRequestPost({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureContentTables(env);
    const b = await request.json();
    const title = checkTitle(b.title); if (title.error) return json({ ok: false, error: title.error }, 400);
    const body = checkBody(b.body); if (body.error) return json({ ok: false, error: body.error }, 400);
    const last = await env.DB.prepare('SELECT COALESCE(MAX(sort_order),0) AS m FROM ai_prompts').first();
    const res = await env.DB.prepare(
      'INSERT INTO ai_prompts (title, tag, description, categories, body, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(title, str(b.tag, 30) || null, str(b.description, 300) || null, cleanCategories(b.categories) || null, body, Number(last.m || 0) + 1).run();
    const id = res.meta ? res.meta.last_row_id : null;
    await logAdmin(env, guard.session.userId, 'prompt.create', 'prompt', id, title, request);
    return json({ ok: true, id: id });
  } catch (err) { return json({ ok: false, error: err.message }, 500); }
}

export async function onRequestPatch({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureContentTables(env);
    const r = await patchRow(env, 'ai_prompts', await request.json(), {
      title: ['title', checkTitle],
      tag: ['tag', function (v) { return str(v, 30) || null; }],
      description: ['description', function (v) { return str(v, 300) || null; }],
      categories: ['categories', function (v) { return cleanCategories(v) || null; }],
      body: ['body', checkBody]
    });
    if (r.error) return json({ ok: false, error: r.error }, 400);
    await logAdmin(env, guard.session.userId, 'prompt.' + r.action, 'prompt', r.id || null, r.detail || null, request);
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
    await env.DB.prepare('DELETE FROM ai_prompts WHERE id = ?').bind(id).run();
    await logAdmin(env, guard.session.userId, 'prompt.delete', 'prompt', id, null, request);
    return json({ ok: true });
  } catch (err) { return json({ ok: false, error: err.message }, 500); }
}
