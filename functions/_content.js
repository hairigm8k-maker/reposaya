// Admin-managed content shown in the dashboard: site templates and AI prompts.

export const TEMPLATE_MAX_CHARS = 500000;   // well under D1's 2 MB value limit
export const PROMPT_MAX_CHARS = 50000;

export async function ensureContentTables(env) {
  await env.DB.batch([
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS site_templates (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        category TEXT,
        description TEXT,
        html TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`),
    env.DB.prepare(`
      CREATE TABLE IF NOT EXISTS ai_prompts (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        title TEXT NOT NULL,
        tag TEXT,
        description TEXT,
        categories TEXT,
        body TEXT NOT NULL,
        sort_order INTEGER NOT NULL DEFAULT 0,
        active INTEGER NOT NULL DEFAULT 1,
        created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
        updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
      )`)
  ]);
}

export function str(v, max) {
  return String(v == null ? '' : v).trim().slice(0, max);
}

// "Landing, Dark ,Agency" -> "Landing,Dark,Agency" (max 8 tags, 30 chars each)
export function cleanCategories(v) {
  var list = Array.isArray(v) ? v : String(v || '').split(',');
  var seen = {}, out = [];
  list.forEach(function (c) {
    c = String(c || '').trim().slice(0, 30);
    var k = c.toLowerCase();
    if (c && !seen[k] && out.length < 8) { seen[k] = 1; out.push(c); }
  });
  return out.join(',');
}

// Shared PATCH helper: reorder ({order:[ids]}) or update listed fields of one row.
// fields: { bodyKey: [column, sanitizer] }
export async function patchRow(env, table, body, fields) {
  if (Array.isArray(body.order)) {
    var ids = body.order.map(function (x) { return parseInt(x, 10); }).filter(Boolean);
    if (!ids.length) return { error: 'Order required' };
    await env.DB.batch(ids.map(function (id, i) {
      return env.DB.prepare('UPDATE ' + table + ' SET sort_order = ? WHERE id = ?').bind(i + 1, id);
    }));
    return { ok: true, action: 'reorder', detail: ids.join(',') };
  }
  var id = parseInt(body.id, 10);
  if (!id) return { error: 'ID required' };
  var sets = [], vals = [];
  for (var key in fields) {
    if (body[key] === undefined) continue;
    var r = fields[key][1](body[key]);
    if (r && r.error) return r;
    sets.push(fields[key][0] + ' = ?');
    vals.push(r);
  }
  if (body.active !== undefined) { sets.push('active = ?'); vals.push(body.active ? 1 : 0); }
  if (!sets.length) return { error: 'Nothing to update' };
  sets.push("updated_at = datetime('now')");
  vals.push(id);
  await env.DB.prepare('UPDATE ' + table + ' SET ' + sets.join(', ') + ' WHERE id = ?').bind(...vals).run();
  return { ok: true, action: 'update', id: id };
}
