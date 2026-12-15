// Main website gate (hairiamri.buzz):
//  1. "login as user" sessions cannot touch account-level settings
//  2. global maintenance (published sites are gated by workers/sitehost-router)
import { getMaintenanceState, isOpenPath, maintenanceJson, maintenanceResponse } from './_maintenance.js';
import { authenticate, getCookie, json } from './_utils.js';
import { getImpersonation, BLOCKED_WHILE_IMPERSONATING } from './_impersonate.js';
import { isPlanGatedRequest, getUserPlanState } from './_plan.js';

export async function onRequest(context) {
  const { request, env, next } = context;
  const url = new URL(request.url);

  if (request.method !== 'GET' && BLOCKED_WHILE_IMPERSONATING.indexOf(url.pathname) >= 0) {
    const imp = await getImpersonation(env, getCookie(request, 'hh_session'));
    if (imp) {
      return json({ ok: false, code: 'IMPERSONATING', error: 'Not allowed while an admin is logged in as this user.' }, 403);
    }
  }

  // expired plan past its grace period: no creating, editing or publishing
  if (isPlanGatedRequest(request.method, url.pathname)) {
    try {
      const s = await authenticate(request, env);
      if (s && s.role === 'user' && !(await getImpersonation(env, getCookie(request, 'hh_session')))) {
        const plan = await getUserPlanState(env, s.userId);
        if (plan.locked) {
          return json({
            ok: false, code: 'PLAN_EXPIRED', plan: plan,
            error: 'Your plan expired on ' + plan.expires_at.slice(0, 10) + '. Renew it to create, edit or publish sites.'
          }, 402);
        }
      }
    } catch (e) {}
  }

  let state;
  try {
    state = await getMaintenanceState(env);
  } catch (e) {
    return next();
  }
  if (!state.main) return next();
  if (isOpenPath(url)) return next();

  // Admins keep full access so they can check things while it is on,
  // including while they are logged in as a user.
  try {
    const session = await authenticate(request, env);
    if (session && (session.role === 'admin' || session.role === 'superadmin')) return next();
    if (session && await getImpersonation(env, getCookie(request, 'hh_session'))) return next();
  } catch (e) {}

  if (url.pathname.indexOf('/api/') === 0) return maintenanceJson(state.message);
  return maintenanceResponse(env, request, state.message);
}
