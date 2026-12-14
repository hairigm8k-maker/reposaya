// Global maintenance gate for the main website (hairiamri.buzz).
// Published sites on subdomains are gated by workers/sitehost-router instead.
import { getMaintenanceState, isOpenPath, maintenanceJson, maintenanceResponse } from './_maintenance.js';
import { authenticate } from './_utils.js';

export async function onRequest(context) {
  const { request, env, next } = context;
  let state;
  try {
    state = await getMaintenanceState(env);
  } catch (e) {
    return next();
  }
  if (!state.main) return next();

  const url = new URL(request.url);
  if (isOpenPath(url)) return next();

  // Admins keep full access so they can check things while it is on.
  try {
    const session = await authenticate(request, env);
    if (session && (session.role === 'admin' || session.role === 'superadmin')) return next();
  } catch (e) {}

  if (url.pathname.indexOf('/api/') === 0) return maintenanceJson(state.message);
  return maintenanceResponse(env, request, state.message);
}
