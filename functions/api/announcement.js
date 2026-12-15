import { json } from '../_utils.js';

// GET /api/announcement -> the admin's dashboard banner (Admin > Settings > Announcement Banner).
// id changes whenever the text changes, so a dismissed banner comes back when it is edited.
export async function onRequestGet({ env }) {
  try {
    const row = await env.DB.prepare("SELECT value, updated_at FROM global_settings WHERE key = 'announcement'").first();
    const text = row && row.value ? String(row.value).trim().slice(0, 2000) : '';
    if (!text) return json({ ok: true, announcement: null }, 200, { 'Cache-Control': 'no-store' });
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    const id = Array.from(new Uint8Array(digest)).slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
    return json({ ok: true, announcement: { id: id, html: text, updated_at: row.updated_at || null } }, 200, { 'Cache-Control': 'no-store' });
  } catch (e) {
    return json({ ok: true, announcement: null });
  }
}
