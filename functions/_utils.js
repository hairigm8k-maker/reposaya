// ============================================
// AUTH UTILS
// ============================================

export async function hashPassword(password) {
  const enc = new TextEncoder();
  const data = enc.encode(password);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function verifyPassword(password, hash) {
  const computed = await hashPassword(password);
  return computed === hash;
}

export function generateToken(len) {
  len = len || 32;
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  return Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('');
}

// Session tokens: the browser keeps the random token, the database keeps only
// a hash of it ("h1_" + SHA-256). A leaked sessions table can't be replayed.
// Rows written before this change hold the raw token; verifySession upgrades
// them on their next use, so nobody gets logged out.
export async function sessionKey(token) {
  const data = new TextEncoder().encode('hh-session:' + token);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return 'h1_' + Array.from(new Uint8Array(hash)).map(b => b.toString(16).padStart(2, '0')).join('');
}

export async function createSession(env, userId, meta) {
  const token = generateToken(32);
  const key = await sessionKey(token);
  const ttlMs = (meta && meta.ttlSeconds ? meta.ttlSeconds : 7 * 24 * 60 * 60) * 1000;
  const expiresAt = new Date(Date.now() + ttlMs).toISOString();
  const ua = (meta && meta.userAgent) ? String(meta.userAgent).slice(0, 500) : null;
  const ip = (meta && meta.ip) ? String(meta.ip).slice(0, 60) : null;
  await env.DB.prepare(
    'INSERT INTO sessions (token, user_id, expires_at, user_agent, ip, last_active) VALUES (?, ?, ?, ?, ?, datetime(\'now\'))'
  ).bind(key, userId, expiresAt, ua, ip).run();
  return { token, key, expiresAt };
}

const SESSION_SELECT = 'SELECT s.token, s.user_id, s.expires_at, s.user_agent, s.ip, u.email, u.name, u.role, u.status FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ? AND s.expires_at > datetime(\'now\')';

// Looks a session up by its stored key (no legacy fallback, no side effects
// beyond last_active). Used when the server holds a key, not a raw token.
export async function verifySessionKey(env, key) {
  if (!key) return null;
  const row = await env.DB.prepare(SESSION_SELECT).bind(key).first();
  if (!row || row.status !== 'active') return null;
  return { userId: row.user_id, email: row.email, name: row.name, role: row.role, key: key, userAgent: row.user_agent, ip: row.ip };
}

export async function verifySession(env, token) {
  if (!token || token.indexOf('h1_') === 0) return null; // a stored key is never a valid cookie
  const key = await sessionKey(token);
  let row = await env.DB.prepare(SESSION_SELECT).bind(key).first();
  if (!row) {
    // legacy row with the raw token: move it to the hashed key
    row = await env.DB.prepare(SESSION_SELECT).bind(token).first();
    if (row) {
      try { await env.DB.prepare('UPDATE sessions SET token = ? WHERE token = ?').bind(key, token).run(); } catch (e) {}
    }
  }
  if (!row || row.status !== 'active') return null;
  try {
    await env.DB.prepare('UPDATE sessions SET last_active = datetime(\'now\') WHERE token = ?').bind(key).run();
  } catch (e) {}
  return {
    userId: row.user_id,
    email: row.email,
    name: row.name,
    role: row.role,
    token: token,   // raw cookie value (never store it)
    key: key,       // what the sessions table holds
    userAgent: row.user_agent,
    ip: row.ip
  };
}

// Deletes the session behind a raw cookie token (either storage format).
export async function deleteSession(env, token) {
  if (!token) return;
  const key = await sessionKey(token);
  await env.DB.prepare('DELETE FROM sessions WHERE token IN (?, ?)').bind(key, token).run();
}

export function getCookie(request, name) {
  const header = request.headers.get('Cookie') || '';
  const parts = header.split(';');
  for (let i = 0; i < parts.length; i++) {
    const c = parts[i].trim();
    if (c.indexOf(name + '=') === 0) return c.substring(name.length + 1);
  }
  return null;
}

export function buildCookie(name, value) {
  return name + '=' + value + '; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=604800';
}

export function clearCookie(name) {
  return name + '=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0';
}

export function json(data, status, extra) {
  status = status || 200;
  const headers = Object.assign({ 'Content-Type': 'application/json' }, extra);
  return new Response(JSON.stringify(data), { status: status, headers: headers });
}

// ============================================
// API KEY AUTH
// ============================================

export async function verifyApiKey(env, key) {
  if (!key || key.indexOf('hh_live_') !== 0) return null;
  const hash = await hashPassword(key);
  const row = await env.DB.prepare(
    'SELECT k.id, k.user_id, k.scopes, k.expires_at, u.email, u.name, u.role, u.status FROM api_keys k JOIN users u ON u.id = k.user_id WHERE k.key_hash = ?'
  ).bind(hash).first();
  if (!row) return null;
  if (row.status !== 'active') return null;
  if (row.expires_at) {
    const exp = new Date(row.expires_at).getTime();
    if (Date.now() > exp) return null;
  }
  try {
    await env.DB.prepare('UPDATE api_keys SET last_used = datetime(\'now\') WHERE id = ?').bind(row.id).run();
  } catch (e) {}
  return {
    userId: row.user_id,
    email: row.email,
    name: row.name,
    role: row.role,
    scopes: row.scopes || 'read,write',
    isApiKey: true,
    keyId: row.id
  };
}

// Explains why an API key was rejected (for CLI error messages). Never reveals other users' data.
export async function apiKeyFailureReason(env, request) {
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.indexOf('Bearer ') !== 0) return 'Missing Authorization: Bearer header';
  const key = authHeader.slice(7).trim();
  if (key.indexOf('hh_live_') !== 0) return 'Key must start with hh_live_';
  if (key.length !== 56) return 'Key looks incomplete (' + key.length + ' chars, expected 56). Copy it again from the dashboard when you create it.';
  const hash = await hashPassword(key);
  const row = await env.DB.prepare(
    'SELECT k.expires_at, u.status FROM api_keys k JOIN users u ON u.id = k.user_id WHERE k.key_hash = ?'
  ).bind(hash).first();
  if (!row) return 'API key not found (revoked, or copied wrongly)';
  if (row.status !== 'active') return 'Account is not active (status: ' + row.status + ')';
  if (row.expires_at && Date.now() > new Date(row.expires_at).getTime()) return 'API key expired';
  return 'Unauthorized';
}

export async function authenticate(request, env) {
  const cookieToken = getCookie(request, 'hh_session');
  if (cookieToken) {
    const session = await verifySession(env, cookieToken);
    if (session) return session;
  }
  const authHeader = request.headers.get('Authorization') || '';
  if (authHeader.indexOf('Bearer ') === 0) {
    const key = authHeader.slice(7).trim();
    if (key) {
      const session = await verifyApiKey(env, key);
      if (session) return session;
    }
  }
  return null;
}

// ============================================
// STUDENT TIER CHECK
// ============================================

export async function isStudentUser(env, userId) {
  try {
    const row = await env.DB.prepare('SELECT is_student, plan FROM users WHERE id = ?').bind(userId).first();
    if (!row) return false;
    return row.is_student === 1 || row.plan === 'student';
  } catch (e) {
    return false;
  }
}

export function studentBlocked(feature) {
  return json({
    ok: false,
    error: 'Student accounts cannot access ' + (feature || 'this feature') + '. Contact admin to upgrade.',
    code: 'STUDENT_BLOCKED'
  }, 403);
}

export async function verifyTurnstile(env, token, ip) {
  if (!token) return { ok: false, error: 'Captcha token missing' };
  if (!env.TURNSTILE_SECRET_KEY) {
    console.warn('TURNSTILE_SECRET_KEY not set - skipping verification');
    return { ok: true };
  }
  try {
    const formData = new FormData();
    formData.append('secret', env.TURNSTILE_SECRET_KEY);
    formData.append('response', token);
    if (ip) formData.append('remoteip', ip);
    const r = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: formData
    });
    const data = await r.json();
    if (data.success) return { ok: true };
    return { ok: false, error: 'Captcha failed', codes: data['error-codes'] };
  } catch (e) {
    return { ok: false, error: 'Captcha error: ' + e.message };
  }
}
