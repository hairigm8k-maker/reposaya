import { json } from '../../_utils.js';
import {
  ensureGaspolTables, playerFromRequest, needPlayer, ownsBike, bikeSpec, replay, settleRace, ghostById, banOf, bannedResponse, setupOf, ghostSetup
} from '../../_gaspol.js';

// POST /api/gaspol/race { bike, rider, seed, tape, mode: 'ai' | 'ghost', ghost, win }
// The race runs in the browser. The server replays the posted inputs (tape)
// with the same physics, so the time, the record and the ghost are its own.
// Against a ghost the server replays the ghost too and decides the winner;
// against the AI (random, browser only) it trusts the win flag of a valid run.
const MIN_GAP_MS = 9000;

export async function onRequestPost({ request, env }) {
  try {
    await ensureGaspolTables(env);
    const p = await playerFromRequest(env, request);
    if (!p) return needPlayer();
    if (banOf(p)) return bannedResponse(banOf(p));
    const b = await request.json().catch(function () { return {}; });

    const bike = String(b.bike || '');
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(bike) || !ownsBike(p, bike)) return json({ ok: false, error: 'Unknown bike.' }, 400);
    if (Date.now() - Number(p.last_race_at || 0) < MIN_GAP_MS) return json({ ok: false, code: 'TOO_FAST', error: 'Slow down.' }, 429);

    const setup = await setupOf(env, p.id, bike);
    const spec = await bikeSpec(env, bike, setup);
    if (!spec) return json({ ok: false, error: 'Unknown bike.' }, 400);
    const sim = replay(spec, b.seed, b.tape);

    let win = !!b.win, rival = null;
    if (b.mode === 'ghost') {
      const g = await ghostById(env, parseInt(b.ghost, 10) || 0);
      const gs = g && (await bikeSpec(env, g.bike, ghostSetup(g)));
      const gsim = gs && replay(gs, g.seed, JSON.parse(g.tape));
      win = !!(sim && sim.finished && (!gsim || !gsim.finished || sim.finishK < gsim.finishK));
      rival = gsim ? { et: gsim.et, trap: gsim.trap, finished: gsim.finished } : null;
    }

    const out = await settleRace(env, p, { bike: bike, rider: b.rider, sim: sim, setup: setup, win: win, mode: b.mode === 'ghost' ? 'ghost' : 'ai' });
    out.ok = true;
    out.rival = rival;
    if (!sim) out.reward.note = 'This race could not be checked, so it does not count for records.';
    return json(out);
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
