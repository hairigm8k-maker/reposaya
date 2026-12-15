import { hashUserPassword, createSession, buildCookie, json } from '../../_utils.js';
import { MAX_ATTEMPTS, EMAIL_RE, isSignupEnabled, ensureSignupTables, normEmail, cleanName, codeHash, clientIp } from '../../_signup.js';

async function logAttempt(env, userId, email, status, reason, request) {
  try {
    await env.DB.prepare(
      'INSERT INTO login_logs (user_id, email, status, reason, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(userId, email, status, reason, clientIp(request), (request.headers.get('User-Agent') || '').slice(0, 500)).run();
  } catch (e) {}
}

// POST /api/register/verify  { email, code, name, password }
export async function onRequestPost({ request, env }) {
  if (!(await isSignupEnabled(env))) return json({ ok: false, error: 'Not found' }, 404);

  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'Invalid request' }, 400); }

  const email = normEmail(body.email);
  const code = String(body.code || '').replace(/\D/g, '');
  const name = cleanName(body.name);
  const password = String(body.password || '');

  if (!EMAIL_RE.test(email)) return json({ ok: false, error: 'Invalid email address' }, 400);
  if (code.length !== 6) return json({ ok: false, error: 'Enter the 6-digit code from your email' }, 400);
  if (!name) return json({ ok: false, error: 'Please enter your name' }, 400);
  if (password.length < 8 || password.length > 128) return json({ ok: false, error: 'Password must be 8–128 characters' }, 400);

  await ensureSignupTables(env);
  const now = Date.now();

  // Count this attempt first (atomic), so guesses are limited even under parallel requests.
  const took = await env.DB.prepare(
    'UPDATE signup_codes SET attempts = attempts + 1 WHERE email = ? AND attempts < ? AND expires_at > ?'
  ).bind(email, MAX_ATTEMPTS, now).run();
  if (!took.meta || !took.meta.changes) {
    const row = await env.DB.prepare('SELECT attempts, expires_at FROM signup_codes WHERE email = ?').bind(email).first();
    const msg = !row ? 'No code found for this email. Please request a new code.'
      : row.expires_at <= now ? 'This code has expired. Please request a new one.'
      : 'Too many wrong attempts. Please request a new code.';
    return json({ ok: false, error: msg, code: 'NEW_CODE_NEEDED' }, 400);
  }

  const hash = await codeHash(email, code);
  // Consume the code only if it matches (one-time use, even if two requests race).
  const used = await env.DB.prepare('DELETE FROM signup_codes WHERE email = ? AND code_hash = ?').bind(email, hash).run();
  if (!used.meta || !used.meta.changes) {
    const row = await env.DB.prepare('SELECT attempts FROM signup_codes WHERE email = ?').bind(email).first();
    const left = row ? Math.max(0, MAX_ATTEMPTS - row.attempts) : 0;
    return json({ ok: false, error: left ? 'Wrong code. ' + left + ' attempt' + (left === 1 ? '' : 's') + ' left.' : 'Too many wrong attempts. Please request a new code.', code: left ? 'WRONG_CODE' : 'NEW_CODE_NEEDED' }, 400);
  }

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) return json({ ok: false, error: 'This email is already registered. Please sign in instead.' }, 409);

  let newId = null;
  try {
    const res = await env.DB.prepare(
      "INSERT INTO users (email, name, password_hash, role, status, plan, settings) VALUES (?, ?, ?, 'user', 'active', 'free', ?)"
    ).bind(email, name, await hashUserPassword(password, env), JSON.stringify({ appearance: { reduceAnimations: false, lockZoom: false } })).run();
    newId = res.meta ? res.meta.last_row_id : null;
  } catch (e) {
    return json({ ok: false, error: 'Could not create the account. Please try again.' }, 500);
  }
  if (!newId) return json({ ok: false, error: 'Could not create the account. Please try again.' }, 500);

  const session = await createSession(env, newId, { userAgent: request.headers.get('User-Agent') || '', ip: clientIp(request) });
  await logAttempt(env, newId, email, 'success', 'self_register', request);

  return json(
    { ok: true, user: { id: newId, email: email, name: name, plan: 'free' }, redirect: '/dashboard/' },
    200,
    { 'Set-Cookie': buildCookie('hh_session', session.token) }
  );
}
