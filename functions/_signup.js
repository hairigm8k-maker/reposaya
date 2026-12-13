// Hidden self-registration (/h/h/register). Only exists while admin Settings > "Signups Enabled" is on.

export const CODE_TTL_MIN = 10;          // code lifetime
export const MAX_ATTEMPTS = 5;           // wrong codes before a new one is needed
export const RESEND_COOLDOWN_S = 60;     // between two codes to the same email
export const MAX_SENDS_PER_DAY = 5;      // codes per email per day
export const MAX_EMAILS_PER_IP_HOUR = 5; // different emails one IP can start per hour

export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export async function isSignupEnabled(env) {
  try {
    const row = await env.DB.prepare("SELECT value FROM global_settings WHERE key = 'signup_enabled'").first();
    return !!row && row.value === 'on';
  } catch (e) {
    return false; // fail closed: no table / DB error = page hidden
  }
}

export async function ensureSignupTables(env) {
  await env.DB.prepare(
    'CREATE TABLE IF NOT EXISTS signup_codes (' +
    'email TEXT PRIMARY KEY, code_hash TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, ' +
    'expires_at INTEGER NOT NULL, last_sent_at INTEGER NOT NULL, send_day TEXT NOT NULL, ' +
    'sends_today INTEGER NOT NULL DEFAULT 0, ip TEXT, created_at INTEGER NOT NULL)'
  ).run();
}

export function normEmail(v) {
  return String(v || '').trim().toLowerCase().slice(0, 254);
}

export function cleanName(v) {
  return String(v || '').replace(/[\u0000-\u001f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 60);
}

export function sixDigitCode() {
  const b = new Uint32Array(1);
  crypto.getRandomValues(b);
  return String(b[0] % 1000000).padStart(6, '0');
}

export async function codeHash(email, code) {
  const data = new TextEncoder().encode('hh-signup:' + email + ':' + code);
  const buf = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(buf)).map(function (x) { return x.toString(16).padStart(2, '0'); }).join('');
}

export function today() {
  return new Date().toISOString().slice(0, 10);
}

export function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '';
}

// Same body and status as any unknown URL, so the page looks like it does not exist.
export async function notFound(request, env) {
  const headers = { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex, nofollow' };
  try {
    if (env.ASSETS) {
      // Pages may answer /404.html with a redirect to the pretty URL /404: follow it once.
      let res = await env.ASSETS.fetch(new Request(new URL('/404.html', request.url)));
      if (res.status >= 300 && res.status < 400 && res.headers.get('Location')) {
        res = await env.ASSETS.fetch(new Request(new URL(res.headers.get('Location'), request.url)));
      }
      if (res.ok) {
        const h = new Headers(res.headers);
        Object.keys(headers).forEach(function (k) { h.set(k, headers[k]); });
        h.set('Content-Type', 'text/html; charset=utf-8');
        return new Response(res.body, { status: 404, headers: h });
      }
    }
  } catch (e) {}
  return new Response('Not Found', { status: 404, headers: Object.assign({ 'Content-Type': 'text/plain' }, headers) });
}
