import { getCookie, deleteSession, clearCookie, json } from '../../_utils.js';
import { getImpersonation, endImpersonation } from '../../_impersonate.js';

export async function onRequestPost({ request, env }) {
  const token = getCookie(request, 'hh_session');
  // an admin using "Login as user" goes back to the admin panel instead
  const imp = await getImpersonation(env, token);
  if (imp) return endImpersonation(env, request, token, imp);
  if (token) await deleteSession(env, token);
  return json({ ok: true, redirect: '/' }, 200, { 'Set-Cookie': clearCookie('hh_session') });
}
