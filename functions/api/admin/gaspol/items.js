import { requireAdmin, logAdmin } from '../../../_admin.js';
import { json } from '../../../_utils.js';
import { ensureGaspolTables, KINDS, fileUrl } from '../../../_gaspol.js';

const SOUND_IDS = ['ex5', 'kapcai_racing', 'y15', 'rs150', 'rxz', 'thumper', 'twin', 'vtwin', 'inline4'];

// Shop items for /gaspol: bikes, riders and trackside banners.
//   GET                                  -> all items with their files
//   POST   { kind, name, blurb, price, spec, file_id }
//   PATCH  { id, name?, blurb?, price?, spec?, active?, file_id? }  or  { order: [id...] }
//   DELETE ?id=                          -> removes the item and its file

const num = (v, a, b, d) => { const n = Number(v); return isFinite(n) ? Math.min(b, Math.max(a, n)) : d; };

// Only known keys with sane ranges reach the game.
const STYLES = ['auto', 'kapcai', 'sport', 'naked', 'cruiser', 'dirt'];
function cleanSpec(kind, s) {
  s = s && typeof s === 'object' ? s : {};
  if (kind === 'bike') {
    const gears = parseInt(s.gears, 10) === 5 ? 5 : 4;
    const out = {
      power: num(s.power, 1.6, 3.2, 2.3),
      topSpeed: num(s.topSpeed, 90, 220, 135),       // km/h
      redline: Math.round(num(s.redline, 6000, 14000, 9500)),
      gears: gears,
      shiftTime: num(s.shiftTime, 0.12, 0.4, 0.22),
      length: num(s.length, 1.6, 2.4, 1.92),
      rotationY: num(s.rotationY, -180, 180, 0),
      color: /^#[0-9a-f]{6}$/i.test(s.color || '') ? s.color : '#c8102e',
      // engine sound preset (gaspol/js/sounds.js); left out = the game guesses from the name
      sound: SOUND_IDS.indexOf(s.sound) >= 0 ? s.sound : undefined,
      // where the rider sits: seat moved forward/back and up/down (cm), and how they ride
      seatX: Math.round(num(s.seatX, -40, 40, 0)),
      seatY: Math.round(num(s.seatY, -40, 40, 0)),
      style: STYLES.indexOf(s.style) >= 0 ? s.style : 'auto'
    };
    return out;
  }
  if (kind === 'rider') return { height: num(s.height, 1.5, 1.95, 1.72) };
  return {};
}

function slugFor(kind, name, id) {
  const base = String(name || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 24) || kind;
  return 'u' + id + '-' + base;
}

export async function onRequestGet({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureGaspolTables(env);
    const { results } = await env.DB.prepare(
      `SELECT i.*, f.name AS file_name, f.mime, f.size, f.ready
         FROM gaspol_items i LEFT JOIN gaspol_files f ON f.id = i.file_id
        ORDER BY i.kind, i.sort_order, i.id`
    ).all();
    const items = (results || []).map(function (r) {
      try { r.spec = JSON.parse(r.spec || '{}'); } catch (e) { r.spec = {}; }
      r.url = r.file_id ? fileUrl(r.file_id) : null;
      return r;
    });
    const p = await env.DB.prepare('SELECT COUNT(*) AS n, COALESCE(SUM(races), 0) AS races FROM gaspol_players').first();
    return json({ ok: true, items: items, players: p ? p.n : 0, races: p ? p.races : 0 });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureGaspolTables(env);
    const b = await request.json();
    const kind = String(b.kind || '');
    if (!KINDS[kind]) return json({ ok: false, error: 'Kind must be bike, rider or banner' }, 400);
    const name = String(b.name || '').trim().slice(0, 40);
    if (!name) return json({ ok: false, error: 'Name required' }, 400);
    const fileId = parseInt(b.file_id, 10);
    const f = fileId ? await env.DB.prepare('SELECT mime, ready FROM gaspol_files WHERE id = ?').bind(fileId).first() : null;
    if (!f || !f.ready) return json({ ok: false, error: 'Upload the file first' }, 400);
    const wantGlb = kind !== 'banner';
    if (wantGlb !== (f.mime === 'model/gltf-binary')) return json({ ok: false, error: wantGlb ? 'Bikes and riders need a .glb file' : 'Banners need an image' }, 400);

    const last = await env.DB.prepare('SELECT COALESCE(MAX(sort_order), 0) AS m FROM gaspol_items WHERE kind = ?').bind(kind).first();
    const res = await env.DB.prepare(
      'INSERT INTO gaspol_items (kind, slug, name, blurb, price, spec, file_id, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(kind, 'tmp-' + Date.now() + Math.random(), name, String(b.blurb || '').slice(0, 160) || null,
      kind === 'banner' ? 0 : Math.round(num(b.price, 0, 1000000, 0)), JSON.stringify(cleanSpec(kind, b.spec)), fileId, (last ? last.m : 0) + 1).run();
    const id = res.meta.last_row_id;
    await env.DB.prepare('UPDATE gaspol_items SET slug = ? WHERE id = ?').bind(slugFor(kind, name, id), id).run();
    await logAdmin(env, guard.session.userId, 'gaspol.item.create', 'gaspol_item', id, kind + ': ' + name, request);
    return json({ ok: true, id: id });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureGaspolTables(env);
    const b = await request.json();
    if (Array.isArray(b.order)) {
      const ids = b.order.map(function (x) { return parseInt(x, 10); }).filter(Boolean);
      await env.DB.batch(ids.map(function (id, i) { return env.DB.prepare('UPDATE gaspol_items SET sort_order = ? WHERE id = ?').bind(i + 1, id); }));
      return json({ ok: true });
    }
    const id = parseInt(b.id, 10);
    const row = id ? await env.DB.prepare('SELECT kind, file_id FROM gaspol_items WHERE id = ?').bind(id).first() : null;
    if (!row) return json({ ok: false, error: 'Item not found' }, 404);
    const sets = [], vals = [];
    if (b.name !== undefined) { const n = String(b.name || '').trim().slice(0, 40); if (!n) return json({ ok: false, error: 'Name required' }, 400); sets.push('name = ?'); vals.push(n); }
    if (b.blurb !== undefined) { sets.push('blurb = ?'); vals.push(String(b.blurb || '').slice(0, 160) || null); }
    if (b.price !== undefined && row.kind !== 'banner') { sets.push('price = ?'); vals.push(Math.round(num(b.price, 0, 1000000, 0))); }
    if (b.spec !== undefined) { sets.push('spec = ?'); vals.push(JSON.stringify(cleanSpec(row.kind, b.spec))); }
    if (b.active !== undefined) { sets.push('active = ?'); vals.push(b.active ? 1 : 0); }
    let oldFile = null;
    if (b.file_id !== undefined) {
      const fid = parseInt(b.file_id, 10);
      const f = fid ? await env.DB.prepare('SELECT mime, ready FROM gaspol_files WHERE id = ?').bind(fid).first() : null;
      if (!f || !f.ready) return json({ ok: false, error: 'Upload the file first' }, 400);
      if ((row.kind !== 'banner') !== (f.mime === 'model/gltf-binary')) return json({ ok: false, error: 'Wrong file type for this item' }, 400);
      sets.push('file_id = ?'); vals.push(fid);
      if (row.file_id && row.file_id !== fid) oldFile = row.file_id;
    }
    if (!sets.length) return json({ ok: false, error: 'Nothing to update' }, 400);
    sets.push("updated_at = datetime('now')");
    vals.push(id);
    await env.DB.prepare('UPDATE gaspol_items SET ' + sets.join(', ') + ' WHERE id = ?').bind(...vals).run();
    if (oldFile) await dropFile(env, oldFile);
    await logAdmin(env, guard.session.userId, 'gaspol.item.update', 'gaspol_item', id, null, request);
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

async function dropFile(env, fid) {
  await env.DB.batch([
    env.DB.prepare('DELETE FROM gaspol_chunks WHERE file_id = ?').bind(fid),
    env.DB.prepare('DELETE FROM gaspol_files WHERE id = ?').bind(fid)
  ]);
}

export async function onRequestDelete({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureGaspolTables(env);
    const id = parseInt(new URL(request.url).searchParams.get('id'), 10);
    const row = id ? await env.DB.prepare('SELECT file_id, name FROM gaspol_items WHERE id = ?').bind(id).first() : null;
    if (!row) return json({ ok: false, error: 'Item not found' }, 404);
    await env.DB.prepare('DELETE FROM gaspol_items WHERE id = ?').bind(id).run();
    if (row.file_id) await dropFile(env, row.file_id);
    await logAdmin(env, guard.session.userId, 'gaspol.item.delete', 'gaspol_item', id, row.name, request);
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
