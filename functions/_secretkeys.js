// Secret keys: an admin shares one key with a class; each person who enters it
// on /secret-key receives a fresh single-use class token for that class.

export async function ensureSecretKeyTables(env) {
  await env.DB.prepare(`
    CREATE TABLE IF NOT EXISTS secret_keys (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      key_hash TEXT UNIQUE NOT NULL,
      key_hint TEXT NOT NULL,
      label TEXT,
      class_code TEXT NOT NULL,
      max_uses INTEGER NOT NULL DEFAULT 30,
      uses INTEGER NOT NULL DEFAULT 0,
      token_hours INTEGER NOT NULL DEFAULT 24,
      expires_at TEXT,
      active INTEGER NOT NULL DEFAULT 1,
      created_by INTEGER,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `).run();
}

// Keys are case-insensitive: users type them by hand.
export function normalizeSecretKey(raw) {
  return String(raw || '').trim().toUpperCase().replace(/\s+/g, '');
}

export const SECRET_KEY_PATTERN = /^[A-Z0-9-]{6,40}$/;

export function randomCode(len) {
  var chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  var out = '';
  var bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  for (var i = 0; i < len; i++) out += chars[bytes[i] % chars.length];
  return out;
}

// Highest studentN number in use, counting usernames already reserved by
// tokens that have not been redeemed yet.
async function maxStudentNumber(env) {
  const row = await env.DB.prepare(
    "SELECT MAX(n) AS n FROM (" +
      "SELECT CAST(SUBSTR(username, 8) AS INTEGER) AS n FROM users WHERE username GLOB 'student[0-9]*' " +
      "UNION ALL " +
      "SELECT CAST(SUBSTR(assigned_username, 8) AS INTEGER) AS n FROM login_tokens WHERE assigned_username GLOB 'student[0-9]*'" +
    ")"
  ).first();
  return (row && row.n) ? Number(row.n) : 0;
}

// Give a token row the next free studentN username. The conditional UPDATE
// is atomic in D1, so two people claiming at the same moment cannot end up
// with the same name; the loser simply tries the next number.
export async function assignStudentUsername(env, tokenId) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const candidate = 'student' + (await maxStudentNumber(env) + 1 + attempt);
    const res = await env.DB.prepare(
      'UPDATE login_tokens SET assigned_username = ? WHERE id = ? AND assigned_username IS NULL ' +
      'AND NOT EXISTS (SELECT 1 FROM login_tokens WHERE assigned_username = ?) ' +
      'AND NOT EXISTS (SELECT 1 FROM users WHERE username = ?)'
    ).bind(candidate, tokenId, candidate, candidate).run();
    if (res.meta && res.meta.changes) return candidate;
  }
  return null;
}
