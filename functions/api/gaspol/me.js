import { json, hashPassword, authenticate } from '../../_utils.js';
import {
  ensureGaspolTables, playerFromRequest, publicPlayer, needPlayer, newToken, cleanName, nameAllowed,
  banOf, bannedResponse, ipHash, ipBan, inviterFor, tokenCookie
} from '../../_gaspol.js';

// GET /api/gaspol/me  (header X-Gaspol-Token) -> the player
export async function onRequestGet({ request, env }) {
  try {
    await ensureGaspolTables(env);
    const p = await playerFromRequest(env, request);
    if (!p) return needPlayer();
    const ip = await ipHash(request);
    if (ip && ip !== p.last_ip) await env.DB.prepare('UPDATE gaspol_players SET last_ip = ? WHERE id = ?').bind(ip, p.id).run();
    // found by the cookie only: hand the token back so the game keeps it again
    const head = (request.headers.get('X-Gaspol-Token') || '').trim();
    const out = { ok: true, player: await publicPlayer(env, p) };
    if (p._token !== head) out.token = p._token;
    return json(out, 200, { 'Set-Cookie': tokenCookie(p._token), 'Cache-Control': 'no-store' });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}

// POST /api/gaspol/me { name }
//  - with a valid token: rename
//  - without: create a player and return its token (shown once, kept by the browser)
export async function onRequestPost({ request, env }) {
  try {
    await ensureGaspolTables(env);
    const body = await request.json().catch(function () { return {}; });
    const name = cleanName(body.name);
    if (!name) return json({ ok: false, error: 'Use 2 to 14 letters, numbers, _ . or -' }, 400);
    if (!nameAllowed(name)) return json({ ok: false, error: 'Pick another name.' }, 400);

    const p = await playerFromRequest(env, request);
    if (p && banOf(p)) return bannedResponse(banOf(p));
    const ip = await ipHash(request);
    if (!p) {
      const ib = await ipBan(env, ip);
      if (ib) return json({ ok: false, code: 'BANNED', ban: ib, error: 'New riders cannot be made from this network right now.' }, 403);
    }
    const taken = await env.DB.prepare('SELECT id FROM gaspol_players WHERE name = ?').bind(name).first();
    if (taken && (!p || taken.id !== p.id)) return json({ ok: false, code: 'TAKEN', error: 'That name is taken. Try another.' }, 409);

    if (p) {
      await env.DB.prepare("UPDATE gaspol_players SET name = ?, updated_at = datetime('now') WHERE id = ?").bind(name, p.id).run();
      p.name = name;
      return json({ ok: true, player: await publicPlayer(env, p) });
    }

    const token = newToken();
    let userId = null;
    try { const s = await authenticate(request, env); if (s) userId = s.userId; } catch (e) {}
    // body.ref: the invite code this rider came with (counts only for brand new riders)
    const inviter = await inviterFor(env, body.ref, ip);
    await env.DB.prepare('INSERT INTO gaspol_players (token_hash, user_id, name, last_ip, referred_by) VALUES (?, ?, ?, ?, ?)')
      .bind(await hashPassword(token), userId, name, ip || null, inviter ? inviter.id : null).run();
    const np = await env.DB.prepare('SELECT * FROM gaspol_players WHERE name = ?').bind(name).first();
    return json({ ok: true, token: token, player: await publicPlayer(env, np) }, 200, { 'Set-Cookie': tokenCookie(token) });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
