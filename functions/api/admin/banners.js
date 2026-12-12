import { requireAdmin, logAdmin } from '../../_admin.js';
import { json } from '../../_utils.js';
import { ensureBannerTable, cleanLink, bannerVersion, BANNER_MAX_BYTES, BANNER_TYPES } from '../../_banners.js';

// Identify the image from its first bytes rather than trusting the upload's type.
function sniffImage(b) {
  if (b.length > 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'image/png';
  if (b.length > 6 && b[0] === 0x47 && b[1] === 0x49 && b[2] === 0x46) return 'image/gif';
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[2] === 0x46 && b[3] === 0x46 &&
      b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

export async function onRequestGet({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureBannerTable(env);
    const { results } = await env.DB.prepare(
      'SELECT id, title, link_url, mime, size, sort_order, active, created_at, updated_at FROM banners ORDER BY sort_order ASC, id ASC'
    ).all();
    const banners = (results || []).map(function (b) {
      b.src = '/api/banners/' + b.id + '?v=' + bannerVersion(b);
      return b;
    });
    return json({ ok: true, banners: banners, max_bytes: BANNER_MAX_BYTES });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

// multipart: file, title, link_url
export async function onRequestPost({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureBannerTable(env);
    const form = await request.formData();
    const file = form.get('file');
    if (!file || typeof file === 'string') return json({ ok: false, error: 'Image required' }, 400);
    if (file.size > BANNER_MAX_BYTES) return json({ ok: false, error: 'Image too large (max 1.5 MB)' }, 400);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const mime = sniffImage(bytes);
    if (!mime || !BANNER_TYPES[mime]) return json({ ok: false, error: 'Only JPG, PNG, WebP or GIF images' }, 400);

    const title = String(form.get('title') || '').trim().slice(0, 120) || null;
    const rawLink = String(form.get('link_url') || '').trim();
    const link = cleanLink(rawLink);
    if (rawLink && !link) return json({ ok: false, error: 'Link must start with https:// or /' }, 400);

    const last = await env.DB.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM banners').first();
    const order = (last && last.m ? Number(last.m) : 0) + 1;

    const res = await env.DB.prepare(
      'INSERT INTO banners (title, link_url, mime, size, data, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(title, link, mime, bytes.length, bytes.buffer, order).run();
    const id = res.meta ? res.meta.last_row_id : null;

    await logAdmin(env, guard.session.userId, 'banner.create', 'banner', id, title || '', request);
    return json({ ok: true, id: id });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

// JSON: { id, title?, link_url?, active? }  or  { order: [id, id, ...] }
export async function onRequestPatch({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureBannerTable(env);
    const body = await request.json();

    if (Array.isArray(body.order)) {
      const ids = body.order.map(function (x) { return parseInt(x, 10); }).filter(Boolean);
      if (!ids.length) return json({ ok: false, error: 'Order required' }, 400);
      const stmts = ids.map(function (id, i) {
        return env.DB.prepare('UPDATE banners SET sort_order = ? WHERE id = ?').bind(i + 1, id);
      });
      await env.DB.batch(stmts);
      await logAdmin(env, guard.session.userId, 'banner.reorder', 'banner', null, ids.join(','), request);
      return json({ ok: true });
    }

    const id = parseInt(body.id, 10);
    if (!id) return json({ ok: false, error: 'ID required' }, 400);
    const sets = [], vals = [];
    if (body.title !== undefined) { sets.push('title = ?'); vals.push(String(body.title || '').trim().slice(0, 120) || null); }
    if (body.link_url !== undefined) {
      const raw = String(body.link_url || '').trim();
      const link = cleanLink(raw);
      if (raw && !link) return json({ ok: false, error: 'Link must start with https:// or /' }, 400);
      sets.push('link_url = ?'); vals.push(link);
    }
    if (body.active !== undefined) { sets.push('active = ?'); vals.push(body.active ? 1 : 0); }
    if (!sets.length) return json({ ok: false, error: 'Nothing to update' }, 400);
    sets.push("updated_at = datetime('now')");
    vals.push(id);
    await env.DB.prepare('UPDATE banners SET ' + sets.join(', ') + ' WHERE id = ?').bind(...vals).run();
    await logAdmin(env, guard.session.userId, 'banner.update', 'banner', id, null, request);
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  const id = parseInt(new URL(request.url).searchParams.get('id'), 10);
  if (!id) return json({ ok: false, error: 'ID required' }, 400);
  try {
    await ensureBannerTable(env);
    await env.DB.prepare('DELETE FROM banners WHERE id = ?').bind(id).run();
    await logAdmin(env, guard.session.userId, 'banner.delete', 'banner', id, null, request);
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
