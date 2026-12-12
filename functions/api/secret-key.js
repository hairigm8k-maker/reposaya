import { hashPassword, generateToken, json, verifyTurnstile } from '../_utils.js';
import { ensureSecretKeyTables, normalizeSecretKey, SECRET_KEY_PATTERN, assignStudentUsername } from '../_secretkeys.js';

async function logAttempt(env, status, reason, request) {
  try {
    const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '';
    const ua = (request.headers.get('User-Agent') || '').slice(0, 500);
    await env.DB.prepare(
      'INSERT INTO login_logs (user_id, email, status, reason, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(null, '', status, reason, ip, ua).run();
  } catch (e) {}
}

// POST /api/secret-key  { secret_key, turnstile_token }
// Returns a fresh single-use class token for the class the key belongs to.
export async function onRequestPost({ request, env }) {
  let reservedKeyId = null;
  try {
    const body = await request.json();

    const ts = await verifyTurnstile(env, body.turnstile_token, request.headers.get('CF-Connecting-IP') || '');
    if (!ts.ok) return json({ ok: false, error: 'Captcha verification failed' }, 403);

    const key = normalizeSecretKey(body.secret_key);
    if (!key) return json({ ok: false, error: 'Secret key required' }, 400);
    if (!SECRET_KEY_PATTERN.test(key)) {
      await logAttempt(env, 'failed', 'secret_key_invalid', request);
      return json({ ok: false, error: 'Invalid secret key' }, 404);
    }

    await ensureSecretKeyTables(env);
    const sk = await env.DB.prepare(
      'SELECT k.id, k.class_code, k.max_uses, k.uses, k.token_hours, k.expires_at, k.active, c.cohort ' +
      'FROM secret_keys k LEFT JOIN class_codes c ON c.code = k.class_code WHERE k.key_hash = ?'
    ).bind(await hashPassword(key)).first();

    if (!sk || !sk.cohort) {
      await logAttempt(env, 'failed', 'secret_key_invalid', request);
      return json({ ok: false, error: 'Invalid secret key' }, 404);
    }
    if (!sk.active) {
      await logAttempt(env, 'failed', 'secret_key_disabled', request);
      return json({ ok: false, error: 'This secret key has been disabled' }, 403);
    }
    if (sk.expires_at && new Date(sk.expires_at).getTime() < Date.now()) {
      await logAttempt(env, 'failed', 'secret_key_expired', request);
      return json({ ok: false, error: 'This secret key has expired' }, 403);
    }

    // Reserve one use atomically so the limit holds even with many people at once.
    const reserve = await env.DB.prepare(
      'UPDATE secret_keys SET uses = uses + 1 WHERE id = ? AND active = 1 AND uses < max_uses'
    ).bind(sk.id).run();
    if (!reserve.meta || !reserve.meta.changes) {
      await logAttempt(env, 'failed', 'secret_key_full', request);
      return json({ ok: false, error: 'This secret key has reached its limit' }, 403);
    }
    reservedKeyId = sk.id;

    const raw = 'hh_tok_' + generateToken(20);
    const expiresAt = new Date(Date.now() + (sk.token_hours || 24) * 3600000).toISOString();
    const ins = await env.DB.prepare(
      'INSERT INTO login_tokens (user_id, token_hash, token_prefix, label, expires_at, is_class_token, class_code, cohort) VALUES (?, ?, ?, ?, ?, 1, ?, ?)'
    ).bind(0, await hashPassword(raw), raw.slice(0, 16), 'Secret key: ' + sk.cohort, expiresAt, sk.class_code, sk.cohort).run();
    const tokenId = ins.meta ? ins.meta.last_row_id : null;
    if (!tokenId) throw new Error('Failed to create token');

    const username = await assignStudentUsername(env, tokenId);
    if (!username) {
      await env.DB.prepare('DELETE FROM login_tokens WHERE id = ?').bind(tokenId).run();
      throw new Error('Could not assign a username, please try again');
    }

    await env.DB.prepare('UPDATE class_codes SET token_count = token_count + 1 WHERE code = ?').bind(sk.class_code).run();
    await logAttempt(env, 'success', 'secret_key_claim', request);
    reservedKeyId = null;

    return json({
      ok: true,
      class_code: sk.class_code,
      cohort: sk.cohort,
      token: raw,
      username: username,
      expires_at: expiresAt
    });
  } catch (err) {
    if (reservedKeyId) {
      try { await env.DB.prepare('UPDATE secret_keys SET uses = uses - 1 WHERE id = ? AND uses > 0').bind(reservedKeyId).run(); } catch (e) {}
    }
    return json({ ok: false, error: err.message }, 500);
  }
}
