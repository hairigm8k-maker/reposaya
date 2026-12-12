import { authenticate, json } from '../_utils.js';
import { ensureContentTables } from '../_content.js';

// GET /api/prompts -> visible prompts for the dashboard Prompt Gallery.
export async function onRequestGet({ request, env }) {
  const session = await authenticate(request, env);
  if (!session) return json({ ok: false, error: 'Unauthorized' }, 401);
  try {
    await ensureContentTables(env);
    const { results } = await env.DB.prepare(
      'SELECT id, title, tag, description, categories, body FROM ai_prompts WHERE active = 1 ORDER BY sort_order ASC, id ASC'
    ).all();
    const prompts = (results || []).map(function (p) {
      return {
        id: String(p.id),
        title: p.title,
        tag: p.tag || '',
        desc: p.description || '',
        category: p.categories ? p.categories.split(',') : [],
        body: p.body
      };
    });
    return json({ ok: true, prompts: prompts });
  } catch (err) { return json({ ok: false, error: err.message }, 500); }
}
