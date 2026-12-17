import { json, hashPassword, authenticate } from '../../_utils.js';
import {
  ensureGaspolTables, playerFromRequest, publicPlayer, needPlayer, newToken, cleanName, nameAllowed
} from '../../_gaspol.js';

// GET /api/gaspol/me  (header X-Gaspol-Token) -> the player
export async function onRequestGet({ request, env }) {
  try {
    await ensureGaspolTables(env);
    const p = await playerFromRequest(env, request);
    if (!p) return needPlayer();
    return json({ ok: true, player: await publicPlayer(env, p) });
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
    const taken = await env.DB.prepare('SELECT id FROM gaspol_players WHERE name = ?').bind(name).first();
    if (taken && (!p || taken.id !== p.id)) return json({ ok: false, error: 'That name is taken. Try another.' }, 409);

    if (p) {
      await env.DB.prepare("UPDATE gaspol_players SET name = ?, updated_at = datetime('now') WHERE id = ?").bind(name, p.id).run();
      p.name = name;
      return json({ ok: true, player: await publicPlayer(env, p) });
    }

    const token = newToken();
    let userId = null;
    try { const s = await authenticate(request, env); if (s) userId = s.userId; } catch (e) {}
    await env.DB.prepare('INSERT INTO gaspol_players (token_hash, user_id, name) VALUES (?, ?, ?)')
      .bind(await hashPassword(token), userId, name).run();
    const np = await env.DB.prepare('SELECT * FROM gaspol_players WHERE name = ?').bind(name).first();
    return json({ ok: true, token: token, player: await publicPlayer(env, np) });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
