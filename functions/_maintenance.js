// ============================================
// GLOBAL MAINTENANCE (main website)
// ============================================
// Settings in global_settings (toggled from Admin Panel > Settings):
//   maintenance_mode    'on' | 'off'  main website: homepage, dashboard, user APIs
//   maintenance_sites   'on' | 'off'  published sites: read by workers/sitehost-router
//   maintenance_message free text     optional note shown on both maintenance pages
//
// Admins and superadmins bypass maintenance on the main website, so the
// panel stays usable. Staff sign in through /?staff=1 while it is on.

const CACHE_MS = 10000; // per-isolate cache: a toggle reaches every visitor within ~10s
let cache = { value: null, expires: 0 };

export const MAX_MESSAGE_CHARS = 300;

export async function getMaintenanceState(env) {
  const now = Date.now();
  if (cache.value && cache.expires > now) return cache.value;
  let state = { main: false, sites: false, message: '' };
  try {
    const { results } = await env.DB.prepare(
      "SELECT key, value FROM global_settings WHERE key IN ('maintenance_mode','maintenance_sites','maintenance_message')"
    ).all();
    (results || []).forEach(function (r) {
      if (r.key === 'maintenance_mode') state.main = r.value === 'on';
      else if (r.key === 'maintenance_sites') state.sites = r.value === 'on';
      else if (r.key === 'maintenance_message') state.message = String(r.value || '').slice(0, MAX_MESSAGE_CHARS);
    });
  } catch (e) {
    // fail open: a DB error must not take the whole site down
  }
  cache = { value: state, expires: now + CACHE_MS };
  return state;
}

export async function isMaintenanceMode(env) {
  return (await getMaintenanceState(env)).main;
}

// Called after an admin saves settings so this isolate sees the change at once.
export function clearMaintenanceCache() {
  cache = { value: null, expires: 0 };
}

// Paths that keep working for everyone during maintenance.
const OPEN_PREFIXES = [
  '/assets/', '/admin-hh', '/api/admin/', '/cdn-cgi/',
  '/maintenance', '/privacy', '/terma', '/404'
];
const OPEN_EXACT = [
  '/api/auth/session', '/api/auth/login', '/api/auth/login-token', '/api/auth/logout',
  '/api/banners', '/favicon.ico', '/favicon.png', '/favicon.svg', '/apple-touch-icon.png', '/robots.txt', '/ads.txt', '/sitemap.xml'
];

export function isOpenPath(url) {
  const p = url.pathname;
  if (OPEN_EXACT.indexOf(p) >= 0) return true;
  for (let i = 0; i < OPEN_PREFIXES.length; i++) {
    if (p.indexOf(OPEN_PREFIXES[i]) === 0) return true;
  }
  // staff sign-in: the homepage login form, only when asked for
  if ((p === '/' || p === '/index.html') && url.searchParams.has('staff')) return true;
  return false;
}

const DEFAULT_NOTE = 'HairiHosting is currently undergoing scheduled maintenance. We apologize for any inconvenience. Please check back in a few minutes.';

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, function (c) {
    return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
  });
}

const HEADERS_503 = {
  'Cache-Control': 'no-store',
  'Retry-After': '300',
  'X-Robots-Tag': 'noindex'
};

export function maintenanceJson(message) {
  return new Response(JSON.stringify({
    ok: false,
    code: 'MAINTENANCE',
    error: message || 'HairiHosting is under maintenance. Please try again shortly.'
  }), { status: 503, headers: Object.assign({ 'Content-Type': 'application/json' }, HEADERS_503) });
}

// Serves /maintenance.html with status 503, putting the admin's message in #mNote.
export async function maintenanceResponse(env, request, message) {
  let html = null;
  try {
    let res = await env.ASSETS.fetch(new Request(new URL('/maintenance', request.url)));
    if (res.status >= 300 && res.status < 400 && res.headers.get('Location')) {
      res = await env.ASSETS.fetch(new Request(new URL(res.headers.get('Location'), request.url)));
    }
    if (res.ok) html = await res.text();
  } catch (e) {}
  const note = escapeHtml(message || DEFAULT_NOTE);
  if (html) {
    html = html.replace(/(<p class="note" id="mNote">)[\s\S]*?(<\/p>)/, '$1' + note + '$2');
  } else {
    html = '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1.0"><meta name="robots" content="noindex"><title>Under Maintenance · HairiHosting</title></head>' +
      '<body style="margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#fbf9f6;color:#16213f;font-family:system-ui,sans-serif;text-align:center;padding:24px">' +
      '<div style="max-width:520px"><h1 style="font-weight:600">We\'ll be back soon</h1><p style="color:#5b5b5b;line-height:1.6">' + note + '</p></div></body></html>';
  }
  return new Response(html, {
    status: 503,
    headers: Object.assign({ 'Content-Type': 'text/html;charset=UTF-8' }, HEADERS_503)
  });
}
