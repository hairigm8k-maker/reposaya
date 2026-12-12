import { requireAdmin, logAdmin } from '../../_admin.js';
import { hashPassword, json } from '../../_utils.js';
import { ensureSecretKeyTables, normalizeSecretKey, SECRET_KEY_PATTERN, randomCode } from '../../_secretkeys.js';

export async function onRequestGet({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureSecretKeyTables(env);
    const { results } = await env.DB.prepare(
      'SELECT k.id, k.key_hint, k.label, k.class_code, k.max_uses, k.uses, k.token_hours, k.expires_at, k.active, k.created_at, c.cohort ' +
      'FROM secret_keys k LEFT JOIN class_codes c ON c.code = k.class_code ORDER BY k.created_at DESC LIMIT 100'
    ).all();
    return json({ ok: true, keys: results || [] });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

export async function onRequestPost({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureSecretKeyTables(env);
    const body = await request.json();
    const classCode = String(body.class_code || '').trim().toUpperCase();
    const label = String(body.label || '').trim().slice(0, 80) || null;
    const maxUses = parseInt(body.max_uses);
    const tokenHours = parseInt(body.token_hours) || 24;
    const keyHours = parseInt(body.expires_hours) || 0; // 0 = never

    if (!classCode) return json({ ok: false, error: 'Class required' }, 400);
    if (!maxUses || maxUses < 1 || maxUses > 500) return json({ ok: false, error: 'Max uses must be 1-500' }, 400);
    if (tokenHours < 1 || tokenHours > 8760) return json({ ok: false, error: 'Token expiry must be 1-8760 hours' }, 400);
    if (keyHours < 0 || keyHours > 8760) return json({ ok: false, error: 'Key expiry must be 0-8760 hours' }, 400);

    const cls = await env.DB.prepare('SELECT code FROM class_codes WHERE code = ?').bind(classCode).first();
    if (!cls) return json({ ok: false, error: 'Class not found' }, 404);

    let key = normalizeSecretKey(body.custom_key);
    if (key) {
      if (!SECRET_KEY_PATTERN.test(key)) return json({ ok: false, error: 'Custom key: 6-40 characters, letters, numbers and dashes only' }, 400);
    } else {
      key = 'SK-' + randomCode(4) + '-' + randomCode(4);
    }
    const keyHash = await hashPassword(key);
    const taken = await env.DB.prepare('SELECT id FROM secret_keys WHERE key_hash = ?').bind(keyHash).first();
    if (taken) return json({ ok: false, error: 'That key is already in use, choose another' }, 409);

    const hint = key.slice(0, 4);
    const expiresAt = keyHours ? new Date(Date.now() + keyHours * 3600000).toISOString() : null;

    const result = await env.DB.prepare(
      'INSERT INTO secret_keys (key_hash, key_hint, label, class_code, max_uses, token_hours, expires_at, created_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
    ).bind(keyHash, hint, label, classCode, maxUses, tokenHours, expiresAt, guard.session.userId).run();
    const id = result.meta ? result.meta.last_row_id : null;

    await logAdmin(env, guard.session.userId, 'secret_key.create', 'secret_key', id, classCode + ' · max ' + maxUses, request);

    return json({ ok: true, id: id, key: key, class_code: classCode, max_uses: maxUses, token_hours: tokenHours, expires_at: expiresAt });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

// Enable / disable
export async function onRequestPatch({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureSecretKeyTables(env);
    const body = await request.json();
    const id = parseInt(body.id);
    if (!id) return json({ ok: false, error: 'ID required' }, 400);
    const active = body.active ? 1 : 0;
    await env.DB.prepare('UPDATE secret_keys SET active = ? WHERE id = ?').bind(active, id).run();
    await logAdmin(env, guard.session.userId, active ? 'secret_key.enable' : 'secret_key.disable', 'secret_key', id, null, request);
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

export async function onRequestDelete({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  const id = parseInt(new URL(request.url).searchParams.get('id'));
  if (!id) return json({ ok: false, error: 'ID required' }, 400);
  try {
    await ensureSecretKeyTables(env);
    await env.DB.prepare('DELETE FROM secret_keys WHERE id = ?').bind(id).run();
    await logAdmin(env, guard.session.userId, 'secret_key.delete', 'secret_key', id, null, request);
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
