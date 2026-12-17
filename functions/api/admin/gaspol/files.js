import { requireAdmin, logAdmin } from '../../../_admin.js';
import { json } from '../../../_utils.js';
import { ensureGaspolTables, CHUNK_BYTES, FILE_MAX_BYTES, FILE_TYPES } from '../../../_gaspol.js';

// Chunked upload, so each request stays small:
//   POST   { name, mime, size }            -> { id, chunk_bytes, chunks }
//   PUT    ?id=&idx=   (raw bytes)         -> stores one chunk
//   PATCH  { id }                          -> checks every chunk arrived, marks the file ready
//   DELETE ?id=                            -> removes a file that no item uses

function sniff(b) {
  if (b.length > 12 && b[0] === 0x67 && b[1] === 0x6C && b[2] === 0x54 && b[3] === 0x46) return 'model/gltf-binary'; // "glTF"
  if (b.length > 3 && b[0] === 0xFF && b[1] === 0xD8 && b[2] === 0xFF) return 'image/jpeg';
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4E && b[3] === 0x47) return 'image/png';
  if (b.length > 12 && b[0] === 0x52 && b[1] === 0x49 && b[8] === 0x57 && b[9] === 0x45 && b[10] === 0x42 && b[11] === 0x50) return 'image/webp';
  return null;
}

export async function onRequestPost({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureGaspolTables(env);
    const b = await request.json();
    const mime = String(b.mime || '');
    const size = parseInt(b.size, 10);
    if (!FILE_TYPES[mime]) return json({ ok: false, error: 'Only GLB models or JPG, PNG, WebP images' }, 400);
    if (!size || size < 16) return json({ ok: false, error: 'Empty file' }, 400);
    if (size > FILE_MAX_BYTES) return json({ ok: false, error: 'File too large (max 24 MB). Run it through tools/optimize.mjs first.' }, 400);
    const chunks = Math.ceil(size / CHUNK_BYTES);
    const name = String(b.name || '').slice(0, 120) || null;
    const res = await env.DB.prepare('INSERT INTO gaspol_files (name, mime, size, chunks) VALUES (?, ?, ?, ?)').bind(name, mime, size, chunks).run();
    return json({ ok: true, id: res.meta.last_row_id, chunk_bytes: CHUNK_BYTES, chunks: chunks });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

export async function onRequestPut({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureGaspolTables(env);
    const q = new URL(request.url).searchParams;
    const id = parseInt(q.get('id'), 10), idx = parseInt(q.get('idx'), 10);
    const f = await env.DB.prepare('SELECT mime, size, chunks, ready FROM gaspol_files WHERE id = ?').bind(id).first();
    if (!f || f.ready) return json({ ok: false, error: 'Unknown upload' }, 404);
    if (!(idx >= 0 && idx < f.chunks)) return json({ ok: false, error: 'Bad chunk index' }, 400);
    const bytes = new Uint8Array(await request.arrayBuffer());
    const expect = idx === f.chunks - 1 ? f.size - idx * CHUNK_BYTES : CHUNK_BYTES;
    if (bytes.length !== expect) return json({ ok: false, error: 'Chunk size mismatch' }, 400);
    if (idx === 0 && sniff(bytes) !== f.mime) return json({ ok: false, error: 'The file content does not match its type' }, 400);
    await env.DB.prepare('INSERT OR REPLACE INTO gaspol_chunks (file_id, idx, data) VALUES (?, ?, ?)').bind(id, idx, bytes.buffer).run();
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureGaspolTables(env);
    const id = parseInt((await request.json()).id, 10);
    const f = await env.DB.prepare('SELECT chunks, name FROM gaspol_files WHERE id = ?').bind(id).first();
    if (!f) return json({ ok: false, error: 'Unknown upload' }, 404);
    const c = await env.DB.prepare('SELECT COUNT(*) AS n FROM gaspol_chunks WHERE file_id = ?').bind(id).first();
    if (!c || c.n !== f.chunks) return json({ ok: false, error: 'Upload incomplete (' + (c ? c.n : 0) + ' / ' + f.chunks + ')' }, 400);
    await env.DB.prepare('UPDATE gaspol_files SET ready = 1 WHERE id = ?').bind(id).run();
    await logAdmin(env, guard.session.userId, 'gaspol.file', 'gaspol_file', id, f.name || '', request);
    return json({ ok: true, id: id });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureGaspolTables(env);
    const id = parseInt(new URL(request.url).searchParams.get('id'), 10);
    if (!id) return json({ ok: false, error: 'ID required' }, 400);
    const used = await env.DB.prepare('SELECT id FROM gaspol_items WHERE file_id = ?').bind(id).first();
    if (used) return json({ ok: false, error: 'An item still uses this file' }, 409);
    await env.DB.batch([
      env.DB.prepare('DELETE FROM gaspol_chunks WHERE file_id = ?').bind(id),
      env.DB.prepare('DELETE FROM gaspol_files WHERE id = ?').bind(id)
    ]);
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
