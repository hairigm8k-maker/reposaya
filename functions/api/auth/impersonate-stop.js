import { json, getCookie } from '../../_utils.js';
import { getImpersonation, endImpersonation } from '../../_impersonate.js';

// POST /api/auth/impersonate-stop
// Ends a "login as user" session and signs the admin back in.
export async function onRequestPost({ request, env }) {
  const token = getCookie(request, 'hh_session');
  const imp = await getImpersonation(env, token);
  if (!imp) return json({ ok: false, error: 'You are not logged in as another user.' }, 400);
  return endImpersonation(env, request, token, imp);
}
