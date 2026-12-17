import { json } from '../../_utils.js';
import { ensureGaspolTables, fileUrl } from '../../_gaspol.js';

// GET /api/gaspol/catalog -> bikes, riders and banners added from Admin
export async function onRequestGet({ env }) {
  try {
    await ensureGaspolTables(env);
    const { results } = await env.DB.prepare(
      `SELECT i.id, i.kind, i.slug, i.name, i.blurb, i.price, i.spec, i.file_id, i.updated_at
         FROM gaspol_items i JOIN gaspol_files f ON f.id = i.file_id AND f.ready = 1
        WHERE i.active = 1 ORDER BY i.kind, i.sort_order, i.id`
    ).all();
    const items = (results || []).map(function (r) {
      let spec = {};
      try { spec = JSON.parse(r.spec || '{}'); } catch (e) {}
      return { kind: r.kind, slug: r.slug, name: r.name, blurb: r.blurb || '', price: r.price, spec: spec, url: fileUrl(r.file_id) };
    });
    return json({ ok: true, items: items }, 200, { 'Cache-Control': 'public, max-age=60' });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
