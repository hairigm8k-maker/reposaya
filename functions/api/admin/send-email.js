import { requireAdmin, logAdmin } from '../../_admin.js';
import { json } from '../../_utils.js';
import { sendEmail, customEmail as themedEmail } from '../../_emails.js';

export async function onRequestPost({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    const body = await request.json();
    const subject = (body.subject || '').trim();
    const htmlBody = (body.body || '').trim();
    const target = body.target || 'all';
    const userId = body.user_id ? parseInt(body.user_id) : null;

    if (!subject) return json({ ok: false, error: 'Subject required' }, 400);
    if (!htmlBody) return json({ ok: false, error: 'Body required' }, 400);
    if (subject.length > 200) return json({ ok: false, error: 'Subject too long' }, 400);
    if (htmlBody.length > 50000) return json({ ok: false, error: 'Body too long' }, 400);

    const wrappedHtml = themedEmail(subject, htmlBody);

    if (target === 'custom' && body.custom_email) {
      const customEmail = body.custom_email.trim().toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(customEmail)) {
        return json({ ok: false, error: 'Invalid email format' }, 400);
      }
      const r = await sendEmail(env, customEmail, subject, wrappedHtml);
      if (!r.ok) return json({ ok: false, error: 'Email failed: ' + (r.error || 'unknown') }, 500);
      await logAdmin(env, guard.session.userId, 'email.custom', 'user', null, subject + ' -> ' + customEmail, request);
      return json({ ok: true, sent: 1 });
    }

    if (target === 'user' && userId) {
      const user = await env.DB.prepare("SELECT id, email, name FROM users WHERE id = ? AND role = 'user'").bind(userId).first();
      if (!user) return json({ ok: false, error: 'User not found' }, 404);
      const r = await sendEmail(env, user.email, subject, wrappedHtml);
      if (!r.ok) return json({ ok: false, error: 'Email failed: ' + (r.error || 'unknown') }, 500);
      await logAdmin(env, guard.session.userId, 'email.user', 'user', user.id, subject, request);
      return json({ ok: true, sent: 1 });
    }

    const users = await env.DB.prepare("SELECT id, email, name FROM users WHERE role = 'user' AND status = 'active'").all();
    let sent = 0, failed = 0;
    for (let i = 0; i < (users.results || []).length; i++) {
      const u = users.results[i];
      try {
        const r = await sendEmail(env, u.email, subject, wrappedHtml);
        if (r.ok) sent++; else failed++;
      } catch (e) { failed++; }
    }
    await logAdmin(env, guard.session.userId, 'email.broadcast', 'all', null, subject + ' (' + sent + '/' + failed + ')', request);
    return json({ ok: true, sent: sent, failed: failed });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

