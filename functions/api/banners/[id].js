import { ensureBannerTable } from '../../_banners.js';

// GET /api/banners/:id  -> the image bytes. URLs carry ?v=, so they can be cached for long.
export async function onRequestGet({ env, params }) {
  const id = parseInt(params.id, 10);
  if (!id) return new Response('Not found', { status: 404 });
  try {
    await ensureBannerTable(env);
    const row = await env.DB.prepare('SELECT mime, data FROM banners WHERE id = ?').bind(id).first();
    if (!row || !row.data) return new Response('Not found', { status: 404 });
    const bytes = row.data instanceof ArrayBuffer ? row.data : new Uint8Array(row.data);
    return new Response(bytes, {
      headers: {
        'Content-Type': row.mime || 'image/jpeg',
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff'
      }
    });
  } catch (err) {
    return new Response('Error', { status: 500 });
  }
}
