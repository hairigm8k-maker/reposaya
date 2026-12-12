import { json } from '../../_utils.js';
import { ensureBannerTable, bannerVersion } from '../../_banners.js';

// GET /api/banners  -> active banners for the login page, in display order.
export async function onRequestGet({ env }) {
  try {
    await ensureBannerTable(env);
    const { results } = await env.DB.prepare(
      'SELECT id, title, link_url, created_at, updated_at FROM banners WHERE active = 1 ORDER BY sort_order ASC, id ASC'
    ).all();
    const banners = (results || []).map(function (b) {
      return {
        id: b.id,
        title: b.title || '',
        link: b.link_url || '',
        src: '/api/banners/' + b.id + '?v=' + bannerVersion(b)
      };
    });
    return json({ ok: true, banners: banners }, 200, { 'Cache-Control': 'public, max-age=60' });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
