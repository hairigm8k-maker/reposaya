// Login-page banner carousel. Images live in D1 as BLOBs (no R2 bound here),
// so each one is capped well under D1's 2 MB value limit.

export const BANNER_MAX_BYTES = 1.5 * 1024 * 1024;
export const BANNER_TYPES = { 'image/jpeg': 1, 'image/png': 1, 'image/webp': 1, 'image/gif': 1 };

export async function ensureBannerTable(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS banners (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT,
      link_url TEXT,
      mime TEXT NOT NULL,
      size INTEGER NOT NULL DEFAULT 0,
      data BLOB NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      active INTEGER NOT NULL DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
}

// Only http(s) links or site-relative paths; anything else is dropped.
export function cleanLink(raw) {
  const v = String(raw || '').trim().slice(0, 500);
  if (!v) return null;
  if (/^\/(?!\/)/.test(v)) return v;
  try {
    const u = new URL(v);
    return (u.protocol === 'https:' || u.protocol === 'http:') ? u.toString() : null;
  } catch (e) {
    return null;
  }
}

// A version string that changes when the row changes, for cache-busting image URLs.
export function bannerVersion(row) {
  return String(row.updated_at || row.created_at || '').replace(/\D/g, '') || '1';
}
