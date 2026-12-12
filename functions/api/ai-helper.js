import { authenticate, json } from '../_utils.js';
import {
  MAX_INPUT_CHARS, HISTORY_SENT, getCharacter, systemPrompt, publicCharacters,
  dayKey, resetsAt, ensureAiHelperTables, limitFor, usedToday, reserveMessage, refundMessage
} from '../_aihelper.js';

const MODELS = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct'];

function usage(limit, used) {
  return { limit: limit, used: used, remaining: Math.max(0, limit - used), resets_at: resetsAt() };
}

export async function onRequestGet({ request, env }) {
  const session = await authenticate(request, env);
  if (!session) return json({ ok: false, error: 'Unauthorized' }, 401);
  await ensureAiHelperTables(env);
  const limit = await limitFor(env, session.userId);
  const used = await usedToday(env, session.userId, dayKey());
  return json({ ok: true, characters: publicCharacters(), usage: usage(limit, used) });
}

export async function onRequestPost({ request, env }) {
  const session = await authenticate(request, env);
  if (!session) return json({ ok: false, error: 'Unauthorized' }, 401);
  if (!env.AI) return json({ ok: false, error: 'AI is not configured' }, 500);

  let body;
  try { body = await request.json(); } catch (e) { return json({ ok: false, error: 'Invalid JSON' }, 400); }

  const ch = getCharacter(body && body.character);
  if (!ch) return json({ ok: false, error: 'Unknown character' }, 400);

  const raw = Array.isArray(body.messages) ? body.messages : [];
  const messages = raw.slice(-HISTORY_SENT).map(function (m) {
    return { role: m && m.role === 'assistant' ? 'assistant' : 'user', content: String((m && m.content) || '').slice(0, MAX_INPUT_CHARS) };
  }).filter(function (m) { return m.content.trim(); });
  if (!messages.length || messages[messages.length - 1].role !== 'user') {
    return json({ ok: false, error: 'Message required' }, 400);
  }
  const lastLen = String(raw[raw.length - 1].content || '').length;
  if (lastLen > MAX_INPUT_CHARS) {
    return json({ ok: false, error: 'Message too long (max ' + MAX_INPUT_CHARS + ' characters)' }, 400);
  }

  await ensureAiHelperTables(env);
  const userId = session.userId;
  const day = dayKey();
  const limit = await limitFor(env, userId);

  if (!(await reserveMessage(env, userId, day, limit))) {
    return json({ ok: false, code: 'LIMIT', error: 'Daily limit reached', usage: usage(limit, limit) }, 429);
  }

  const aiMessages = [{ role: 'system', content: systemPrompt(ch) }].concat(messages);
  let reply = '';
  let lastErr = null;
  for (const model of MODELS) {
    try {
      const result = await env.AI.run(model, { messages: aiMessages, max_tokens: 1024, temperature: 0.6 });
      reply = String((result && (result.response || result.output_text)) || '').trim();
      if (reply) break;
    } catch (e) { lastErr = e; }
  }

  if (!reply) {
    await refundMessage(env, userId, day);
    const used = await usedToday(env, userId, day);
    return json({ ok: false, error: lastErr ? 'AI is busy, please try again' : 'No reply, please try again', usage: usage(limit, used) }, 502);
  }

  if (Math.random() < 0.02) {
    const cutoff = dayKey(Date.now() - 14 * 86400000);
    try { await env.DB.prepare('DELETE FROM ai_helper_usage WHERE day < ?').bind(cutoff).run(); } catch (e) {}
  }

  const used = await usedToday(env, userId, day);
  return json({ ok: true, reply: reply, usage: usage(limit, used) });
}
