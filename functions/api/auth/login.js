import { verifyUserPassword, hashUserPassword, createSession, buildCookie, json, verifyTurnstile } from '../../_utils.js';
import { sendEmail, loginAlertEmail } from '../../_emails.js';


function detectBrowser(ua) {
  if (!ua) return 'Unknown';
  if (/edg\//i.test(ua)) return 'Edge';
  if (/opr\//i.test(ua)) return 'Opera';
  if (/chrome\//i.test(ua)) return 'Chrome';
  if (/firefox\//i.test(ua)) return 'Firefox';
  if (/safari\//i.test(ua)) return 'Safari';
  return 'Unknown';
}

function detectOS(ua) {
  if (!ua) return 'Unknown';
  if (/android/i.test(ua)) return 'Android';
  if (/iphone|ipad|ipod/i.test(ua)) return 'iOS';
  if (/windows/i.test(ua)) return 'Windows';
  if (/mac os x/i.test(ua)) return 'macOS';
  if (/linux/i.test(ua)) return 'Linux';
  return 'Unknown';
}

async function logAttempt(env, userId, email, status, reason, request) {
  try {
    const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '';
    const ua = (request.headers.get('User-Agent') || '').slice(0, 500);
    await env.DB.prepare(
      'INSERT INTO login_logs (user_id, email, status, reason, ip, user_agent) VALUES (?, ?, ?, ?, ?, ?)'
    ).bind(userId, email, status, reason, ip, ua).run();
  } catch (e) {}
}

// Brute-force guard, counted from login_logs (no extra table):
//   5 wrong passwords for one email in 15 min (counted after its last good login)
//  20 failed attempts from one IP in 15 min
const LOCK_MINUTES = 15;
const MAX_FAILS_PER_EMAIL = 5;
const MAX_FAILS_PER_IP = 20;
const COUNTED = "('user_not_found','wrong_password')";
let indexReady = false;

async function tooManyAttempts(env, email, ip) {
  try {
    if (!indexReady) {
      await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_login_logs_email ON login_logs(email, created_at)').run();
      await env.DB.prepare('CREATE INDEX IF NOT EXISTS idx_login_logs_ip ON login_logs(ip, created_at)').run();
      indexReady = true;
    }
    const since = "datetime('now', '-" + LOCK_MINUTES + " minutes')";
    const byEmail = await env.DB.prepare(
      'SELECT COUNT(*) AS n FROM login_logs WHERE email = ? AND status = \'failed\' AND reason IN ' + COUNTED +
      ' AND created_at > ' + since +
      ' AND id > COALESCE((SELECT MAX(id) FROM login_logs WHERE email = ? AND status = \'success\'), 0)'
    ).bind(email, email).first();
    if (byEmail && byEmail.n >= MAX_FAILS_PER_EMAIL) return true;
    if (ip) {
      const byIp = await env.DB.prepare(
        'SELECT COUNT(*) AS n FROM login_logs WHERE ip = ? AND status = \'failed\' AND reason IN ' + COUNTED + ' AND created_at > ' + since
      ).bind(ip).first();
      if (byIp && byIp.n >= MAX_FAILS_PER_IP) return true;
    }
  } catch (e) {}
  return false; // never lock people out because of a DB hiccup
}

export async function onRequestPost({ request, env, waitUntil }) {
  try {
    const body = await request.json();

    // Turnstile verification
    const tsResult = await verifyTurnstile(env, body.turnstile_token, request.headers.get('CF-Connecting-IP') || '');
    if (!tsResult.ok) {
      return json({ ok: false, error: 'Captcha verification failed' }, 403);
    }
    const email = (body.email || '').trim().toLowerCase();
    const password = body.password || '';

    if (!email || !password) {
      await logAttempt(env, null, email, 'failed', 'missing_fields', request);
      return json({ ok: false, error: 'Email and password required' }, 400);
    }

    const clientIp = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '';
    if (await tooManyAttempts(env, email, clientIp)) {
      await logAttempt(env, null, email, 'failed', 'rate_limited', request);
      return json({ ok: false, code: 'RATE_LIMITED', error: 'Too many failed attempts. Please wait ' + LOCK_MINUTES + ' minutes and try again.', retry_after: LOCK_MINUTES * 60 }, 429, { 'Retry-After': String(LOCK_MINUTES * 60) });
    }

    const user = await env.DB.prepare(
      'SELECT id, email, password_hash, name, role, status, deactivated_at, settings FROM users WHERE email = ?'
    ).bind(email).first();

    if (!user) {
      await logAttempt(env, null, email, 'failed', 'user_not_found', request);
      return json({ ok: false, error: 'Email or password wrong' }, 401);
    }
    if (user.status === 'suspended') {
      await logAttempt(env, user.id, email, 'failed', 'suspended', request);
      return json({ ok: false, error: 'Account suspended' }, 403);
    }
    if (user.status !== 'active') {
      await logAttempt(env, user.id, email, 'failed', 'inactive', request);
      return json({ ok: false, error: 'Account inactive' }, 403);
    }

    const check = await verifyUserPassword(password, user.password_hash, env);
    const valid = check.ok;
    if (!valid) {
      await logAttempt(env, user.id, email, 'failed', 'wrong_password', request);
      return json({ ok: false, error: 'Email or password wrong' }, 401);
    }

    const ua = request.headers.get('User-Agent') || '';
    const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || '';
    const session = await createSession(env, user.id, { userAgent: ua, ip: ip });

    // move old SHA-256 hashes to PBKDF2 in the background (never blocks the login)
    if (check.upgrade) {
      const upgrade = hashUserPassword(password, env)
        .then(function (h) { return env.DB.prepare('UPDATE users SET password_hash = ? WHERE id = ?').bind(h, user.id).run(); })
        .catch(function (e) { console.error('password upgrade failed', e); });
      if (waitUntil) waitUntil(upgrade); else await upgrade;
    }

    await logAttempt(env, user.id, email, 'success', null, request);

    // ===== EMAIL ALERT =====
    try {
      var userSettings = {};
      if (user.settings) {
        try { userSettings = JSON.parse(user.settings); } catch(e) {}
      }
      var notif = userSettings.notifications || {};
      var shouldSend = notif.emailLogin !== false;
      if (shouldSend) {
        var ua2 = request.headers.get('User-Agent') || '';
        var ip2 = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'Unknown';
        var browser = detectBrowser(ua2);
        var os = detectOS(ua2);
        var deviceStr = browser + ' on ' + os;
        var timeStr = new Date().toLocaleString('en-GB', { timeZone: 'Asia/Kuala_Lumpur', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
        var emailPromise = sendEmail(env, user.email, 'New sign-in to your HairiHosting account', loginAlertEmail(user.name || 'there', ip2, deviceStr, timeStr)); if (waitUntil) { waitUntil(emailPromise); } else { await emailPromise; }
      }
    } catch(e) {}
    // ===== END EMAIL ALERT =====

    return json({
      ok: true,
      user: { id: user.id, email: user.email, name: user.name, role: user.role, deactivated_at: user.deactivated_at },
      redirect: '/dashboard/'
    }, 200, { 'Set-Cookie': buildCookie('hh_session', session.token) });
  } catch (error) {
    console.error('login failed', error);
    return json({ ok: false, error: 'Something went wrong. Please try again.' }, 500);
  }
}
