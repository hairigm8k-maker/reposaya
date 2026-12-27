import { ensureGaspolTables } from '../../../_gaspol.js';

// GET /api/gaspol/file/:id -> the uploaded file, joined from its D1 chunks.
// A file never changes after upload (a new upload gets a new id), so it is
// cached hard at the edge and in the browser.
export async function onRequestGet({ request, env, params, waitUntil }) {
  const id = parseInt(params.id, 10);
  if (!id) return new Response('Not found', { status: 404 });
  const cache = caches.default;
  const hit = await cache.match(request);
  if (hit) return hit;
  try {
    await ensureGaspolTables(env);
    const f = await env.DB.prepare('SELECT mime, size, chunks FROM gaspol_files WHERE id = ? AND ready = 1').bind(id).first();
    if (!f) return new Response('Not found', { status: 404 });
    const out = new Uint8Array(f.size);
    let at = 0;
    for (let i = 0; i < f.chunks; i++) {
      const row = await env.DB.prepare('SELECT data FROM gaspol_chunks WHERE file_id = ? AND idx = ?').bind(id, i).first();
      if (!row) return new Response('File incomplete', { status: 500 });
      const part = row.data instanceof ArrayBuffer ? new Uint8Array(row.data) : Uint8Array.from(row.data);
      out.set(part.subarray(0, Math.min(part.length, f.size - at)), at);
      at += part.length;
    }
    const res = new Response(out, {
      headers: {
        'Content-Type': f.mime,
        'Content-Length': String(f.size),
        'Cache-Control': 'public, max-age=31536000, immutable',
        'X-Content-Type-Options': 'nosniff'
      }
    });
    waitUntil(cache.put(request, res.clone()));
    return res;
  } catch (err) {
    return new Response('Error', { status: 500 });
  }
}
