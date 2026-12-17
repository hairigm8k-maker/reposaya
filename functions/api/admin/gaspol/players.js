import { requireAdmin, logAdmin } from '../../../_admin.js';
import { json } from '../../../_utils.js';
import { ensureGaspolTables, cleanName, PERMA, newToken } from '../../../_gaspol.js';
import { hashPassword } from '../../../_utils.js';

// GET   ?q=&banned=1   -> latest players (name search; banned only)
// PATCH { id, coins_delta }                         -> give or take coins
// PATCH { id, action: 'ban', days, reason, ip }      -> ban (days 0 = for good; ip also blocks new riders from their network)
// PATCH { id, action: 'unban' }                     -> lift the ban and any network block it made
// PATCH { id, action: 'rename', name }               -> change a rider's name
// PATCH { id, action: 'newkey' }                     -> a new rider key for a rider who lost theirs
export async function onRequestGet({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureGaspolTables(env);
    const u = new URL(request.url).searchParams;
    const q = String(u.get('q') || '').trim().toUpperCase().slice(0, 14);
    const banned = u.get('banned') === '1';
    const where = [];
    const args = [];
    if (q) { where.push('name LIKE ?'); args.push('%' + q + '%'); }
    if (banned) { where.push('banned_until > ?'); args.push(Date.now()); }
    const sql = 'SELECT id, name, coins, xp, wins, races, owned, banned_until, ban_reason, created_at, updated_at FROM gaspol_players' +
      (where.length ? ' WHERE ' + where.join(' AND ') : '') + ' ORDER BY updated_at DESC LIMIT 100';
    const { results } = await env.DB.prepare(sql).bind(...args).all();
    const now = Date.now();
    const players = (results || []).map((p) => Object.assign(p, {
      banned: p.banned_until > now,
      ban_forever: p.banned_until >= PERMA
    }));
    return json({ ok: true, players: players });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

export async function onRequestPatch({ request, env }) {
  const guard = await requireAdmin(request, env);
  if (guard.error) return guard.error;
  try {
    await ensureGaspolTables(env);
    const b = await request.json();
    const id = parseInt(b.id, 10);
    if (!id) return json({ ok: false, error: 'Player required' }, 400);
    const p = await env.DB.prepare('SELECT id, name, last_ip FROM gaspol_players WHERE id = ?').bind(id).first();
    if (!p) return json({ ok: false, error: 'No such player' }, 404);
    const log = (action, details) => logAdmin(env, guard.session.userId, action, 'gaspol_player', id, details, request);

    if (b.action === 'ban') {
      const days = Number(b.days) || 0;
      if (days < 0 || days > 3650) return json({ ok: false, error: 'Days must be 0 to 3650' }, 400);
      const until = days ? Date.now() + Math.round(days * 86400000) : PERMA;
      const reason = String(b.reason || '').trim().slice(0, 120);
      await env.DB.prepare("UPDATE gaspol_players SET banned_until = ?, ban_reason = ?, updated_at = datetime('now') WHERE id = ?").bind(until, reason, id).run();
      let ipBlocked = false;
      if (b.ip && p.last_ip) {
        await env.DB.prepare('INSERT OR REPLACE INTO gaspol_ip_bans (ip_hash, until, reason, player_id) VALUES (?, ?, ?, ?)').bind(p.last_ip, until, reason, id).run();
        ipBlocked = true;
      }
      await log('gaspol.ban', (days ? days + 'd' : 'forever') + (ipBlocked ? ' +ip' : '') + (reason ? ' ' + reason : ''));
      return json({ ok: true, ip_blocked: ipBlocked, ip_known: !!p.last_ip });
    }

    if (b.action === 'unban') {
      await env.DB.batch([
        env.DB.prepare("UPDATE gaspol_players SET banned_until = 0, ban_reason = NULL, updated_at = datetime('now') WHERE id = ?").bind(id),
        env.DB.prepare('DELETE FROM gaspol_ip_bans WHERE player_id = ?').bind(id)
      ]);
      await log('gaspol.unban', '');
      return json({ ok: true });
    }

    // a rider who lost their key: make a new one (the old key stops working)
    if (b.action === 'newkey') {
      const key = newToken();
      await env.DB.prepare("UPDATE gaspol_players SET token_hash = ?, updated_at = datetime('now') WHERE id = ?").bind(await hashPassword(key), id).run();
      await log('gaspol.newkey', p.name);
      return json({ ok: true, key: key, name: p.name });
    }

    if (b.action === 'rename') {
      const name = cleanName(b.name);
      if (!name) return json({ ok: false, error: 'Use 2 to 14 letters, numbers, _ . or -' }, 400);
      const taken = await env.DB.prepare('SELECT id FROM gaspol_players WHERE name = ? AND id != ?').bind(name, id).first();
      if (taken) return json({ ok: false, error: 'That name is taken' }, 409);
      await env.DB.prepare("UPDATE gaspol_players SET name = ?, updated_at = datetime('now') WHERE id = ?").bind(name, id).run();
      await log('gaspol.rename', p.name + ' -> ' + name);
      return json({ ok: true });
    }

    const d = parseInt(b.coins_delta, 10);
    if (!d || Math.abs(d) > 1000000) return json({ ok: false, error: 'Player and amount required' }, 400);
    await env.DB.prepare("UPDATE gaspol_players SET coins = MAX(0, coins + ?), updated_at = datetime('now') WHERE id = ?").bind(d, id).run();
    await log('gaspol.coins', String(d));
    return json({ ok: true });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
