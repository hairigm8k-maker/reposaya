import { json } from '../../_utils.js';
import {
  ensureGaspolTables, playerFromRequest, needPlayer, ownsBike, bikeSpec, setupOf, banOf, bannedResponse
} from '../../_gaspol.js';
import { PARTS, TUNES, PART_IDS, TUNE_IDS, MAX_LVL } from '../../../gaspol/js/tune.js';

// POST /api/gaspol/chat { bike, messages: [{ role: 'user' | 'assistant', content }] }
// Bang Jai, the crew chief: a drag-racing mechanic who helps with tuning and
// riding, in casual Malay. Runs on the site's Workers AI, a few messages a day.
const MODELS = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct'];
const DAILY = 30;
const HISTORY = 10;
const MAX_CHARS = 500;

function persona(p, bike, spec, setup, best) {
  const e = spec.engine;
  const parts = PART_IDS.map((id) => `${PARTS[id].name}: stage ${setup.parts[id]}/${MAX_LVL} (${PARTS[id].stages[setup.parts[id]]})` +
    (setup.parts[id] < MAX_LVL ? `, next stage ${PARTS[id].price[setup.parts[id]]} coins` : ', maxed')).join('\n');
  const tune = TUNE_IDS.map((id) => `${TUNES[id].name}: ${setup.tune[id]} (range ${TUNES[id].min} to ${TUNES[id].max}, ${TUNES[id].lo} <-> ${TUNES[id].hi}). ${TUNES[id].blurb}`).join('\n');
  return `You are Bang Jai, crew chief and head mechanic of a Malaysian drag racing team in the game GASPOL (402 m motorcycle drag racing).
You talk like a real pit-lane mechanic from Malaysia: casual Malay mixed with English racing words (Manglish), short and direct, friendly but a bit garang.
Use words like "bro", "geng", "member", "power band", "launch", "ET", "trap speed", "sprocket", "gear rapat", "full system". No emoji. Keep replies under 90 words unless asked for detail.

Rules:
- Help only with GASPOL: tuning, upgrades, riding technique, coins, bikes, online races. Small talk about motorcycles and drag racing is fine.
- Racing belongs on a closed track. If someone talks about racing on public roads, tell them clearly not to (lumba haram bahaya, nyawa satu je) and bring it back to the game.
- Never invent game features. If you do not know, say so.
- Never ask for or repeat passwords, rider keys or personal details.

How GASPOL works:
- Hold GAS on the lights. At green the bike launches by itself. Revs at green decide the launch: 55-85% of redline is a great launch, more than that spins the tyre (softer tyres and drag slicks raise that limit), less bogs.
- SHIFT at 88% of redline or more (the gauge flashes green) for a PERFECT shift: faster shift and a short power boost. Below 75% is too early. Bouncing on the limiter too long is too late.
- One nitro per race. Best fired in a high gear after half the strip.
- Upgrades cost coins and are per bike, ${MAX_LVL} stages each: exhaust (power), carb/ECU (power and +200 rpm redline per stage), drag tyres (less wheelspin), clutch/quickshifter (10% faster shifts per stage).
- Tuning is free: final drive (+ = more pull, less top speed; each step about 3%), gear spacing (wide = short first gear and bigger rev drops; close = revs stay up), rev limiter (rpm past redline before the cut; torque falls off up high), tyre pressure (softer = more launch grip but more rolling drag).
- Coins: 40 a valid race, +100 for a win (+150 online), +10 per perfect shift, +50 for a new best. Invite a friend: 1,300 coins when they finish 3 races.
- The leaderboard ranks by ET, the 402 m time; lower is better.

This rider:
Name ${p.name}, ${p.coins} coins, ${p.wins} wins in ${p.races} races.
Bike: ${bike} — ${spec.gears.length}-speed, redline ${e.redline} rpm, limiter ${e.limiter} rpm, power ${e.power}, top speed ${Math.round(spec.topSpeed * 3.6)} km/h, shift time ${spec.shiftTime} s.
Best 402 m on this bike: ${best ? best.et.toFixed(3) + ' s at ' + best.trap + ' km/h' : 'none yet'}.
Parts:
${parts}
Tuning now:
${tune}`;
}

export async function onRequestPost({ request, env }) {
  try {
    await ensureGaspolTables(env);
    const p = await playerFromRequest(env, request);
    if (!p) return needPlayer();
    if (banOf(p)) return bannedResponse(banOf(p));
    if (!env.AI) return json({ ok: false, error: 'Bang Jai is off today. Try later.' }, 503);
    const b = await request.json().catch(function () { return {}; });

    const raw = Array.isArray(b.messages) ? b.messages : [];
    const messages = raw.slice(-HISTORY).map(function (m) {
      return { role: m && m.role === 'assistant' ? 'assistant' : 'user', content: String((m && m.content) || '').slice(0, MAX_CHARS) };
    }).filter(function (m) { return m.content.trim(); });
    if (!messages.length || messages[messages.length - 1].role !== 'user') return json({ ok: false, error: 'Say something first.' }, 400);

    // one more message today, only while under the limit
    const day = new Date().toISOString().slice(0, 10);
    const took = await env.DB.prepare(
      'UPDATE gaspol_players SET chat_n = CASE WHEN chat_day = ? THEN chat_n + 1 ELSE 1 END, chat_day = ? WHERE id = ? AND (chat_day IS NOT ? OR chat_n < ?)'
    ).bind(day, day, p.id, day, DAILY).run();
    if (!took.meta || took.meta.changes !== 1) {
      return json({ ok: false, code: 'LIMIT', error: `Bang Jai dah penat hari ni. ${DAILY} messages a day, come back tomorrow.` }, 429);
    }
    const refund = () => env.DB.prepare('UPDATE gaspol_players SET chat_n = MAX(0, chat_n - 1) WHERE id = ? AND chat_day = ?').bind(p.id, day).run();

    let bike = String(b.bike || 'kapcai110');
    if (!/^[a-zA-Z0-9_-]{1,40}$/.test(bike) || !ownsBike(p, bike)) bike = 'kapcai110';
    const setup = await setupOf(env, p.id, bike);
    const spec = await bikeSpec(env, bike, setup);
    const best = await env.DB.prepare('SELECT et, trap FROM gaspol_records WHERE player_id = ? AND bike = ?').bind(p.id, bike).first();
    const system = persona(p, spec ? spec.name : bike, spec, setup, best);

    let reply = '';
    for (const model of MODELS) {
      try {
        const r = await env.AI.run(model, { messages: [{ role: 'system', content: system }].concat(messages), max_tokens: 400, temperature: 0.7 });
        reply = String((r && (r.response || r.output_text)) || '').trim();
        if (reply) break;
      } catch (e) { /* try the next model */ }
    }
    if (!reply) { await refund(); return json({ ok: false, error: 'Bang Jai tak dengar tadi. Try again.' }, 502); }
    const row = await env.DB.prepare('SELECT chat_n FROM gaspol_players WHERE id = ?').bind(p.id).first();
    return json({ ok: true, reply: reply.slice(0, 1500), left: Math.max(0, DAILY - Number((row && row.chat_n) || 0)) });
  } catch (err) {
    return json({ ok: false, error: err.message }, 500);
  }
}
