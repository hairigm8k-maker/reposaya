import { json, verifyTurnstile } from '../../_utils.js';
import { sendEmail, verificationCodeEmail } from '../../_emails.js';
import {
  CODE_TTL_MIN, RESEND_COOLDOWN_S, MAX_SENDS_PER_DAY, MAX_EMAILS_PER_IP_HOUR, EMAIL_RE,
  isSignupEnabled, ensureSignupTables, normEmail, cleanName, sixDigitCode, codeHash, today, clientIp
} from '../../_signup.js';

// POST /api/register/send-code  { email, name, turnstile_token }
export async function onRequestPost({ request, env }) {
  if (!(await isSignupEnabled(env))) return json({ ok: false, error: 'Not found' }, 404);

  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'Invalid request' }, 400); }

  const email = normEmail(body.email);
  const name = cleanName(body.name);
  if (!name) return json({ ok: false, error: 'Please enter your name' }, 400);
  if (!EMAIL_RE.test(email)) return json({ ok: false, error: 'Please enter a valid email address' }, 400);

  await ensureSignupTables(env);
  const now = Date.now();
  const ip = clientIp(request);
  const row = await env.DB.prepare('SELECT * FROM signup_codes WHERE email = ?').bind(email).first();

  // A fresh sign-up needs the captcha; a "resend" for a code we sent in the last 24h does not
  // (it is already limited by the cooldown and the daily cap).
  const isResend = !!row && (now - row.created_at) < 86400000;
  if (!isResend) {
    const ts = await verifyTurnstile(env, body.turnstile_token, ip);
    if (!ts.ok) return json({ ok: false, error: 'Captcha verification failed. Please try again.' }, 403);
  }

  const existing = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
  if (existing) return json({ ok: false, error: 'This email is already registered. Please sign in instead.' }, 409);

  if (row) {
    const wait = Math.ceil((row.last_sent_at + RESEND_COOLDOWN_S * 1000 - now) / 1000);
    if (wait > 0) return json({ ok: false, error: 'Please wait ' + wait + 's before requesting another code.', retry_after: wait }, 429);
    if (row.send_day === today() && row.sends_today >= MAX_SENDS_PER_DAY) {
      return json({ ok: false, error: 'Too many codes requested for this email today. Please try again tomorrow.' }, 429);
    }
  }
  if (!isResend && ip) {
    const r = await env.DB.prepare('SELECT COUNT(*) AS n FROM signup_codes WHERE ip = ? AND created_at > ?').bind(ip, now - 3600000).first();
    if (r && r.n >= MAX_EMAILS_PER_IP_HOUR) {
      return json({ ok: false, error: 'Too many sign-up attempts from your network. Please try again later.' }, 429);
    }
  }

  const code = sixDigitCode();
  const hash = await codeHash(email, code);
  const expires = now + CODE_TTL_MIN * 60000;
  const day = today();
  const sendsToday = row && row.send_day === day ? row.sends_today + 1 : 1;

  const sent = await sendEmail(env, email, 'Your HairiHosting verification code: ' + code, verificationCodeEmail(name, code, CODE_TTL_MIN));
  if (!sent || !sent.ok) return json({ ok: false, error: 'We could not send the email right now. Please try again in a moment.' }, 502);

  await env.DB.prepare(
    'INSERT INTO signup_codes (email, code_hash, attempts, expires_at, last_sent_at, send_day, sends_today, ip, created_at) ' +
    'VALUES (?, ?, 0, ?, ?, ?, ?, ?, ?) ' +
    'ON CONFLICT(email) DO UPDATE SET code_hash = excluded.code_hash, attempts = 0, expires_at = excluded.expires_at, ' +
    'last_sent_at = excluded.last_sent_at, send_day = excluded.send_day, sends_today = excluded.sends_today' +
    (isResend ? '' : ', ip = excluded.ip, created_at = excluded.created_at')
  ).bind(email, hash, expires, now, day, sendsToday, ip, now).run();

  // Occasionally clear out stale rows.
  if (Math.random() < 0.05) {
    try { await env.DB.prepare('DELETE FROM signup_codes WHERE created_at < ?').bind(now - 2 * 86400000).run(); } catch (e) {}
  }

  return json({ ok: true, expires_in: CODE_TTL_MIN * 60, resend_after: RESEND_COOLDOWN_S });
}
