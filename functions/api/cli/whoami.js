import { authenticate, apiKeyFailureReason, isStudentUser, studentBlocked, json } from '../../_utils.js';

export async function onRequestGet({ request, env }) {
  const session = await authenticate(request, env);
  if (!session) {
    let reason = 'Unauthorized';
    try { reason = await apiKeyFailureReason(env, request); } catch (e) {}
    return json({ ok: false, error: reason }, 401);
  }
  if (await isStudentUser(env, session.userId)) return studentBlocked('CLI access');
  return json({
    ok: true,
    user: {
      id: session.userId,
      email: session.email,
      name: session.name,
      role: session.role
    },
    is_api_key: !!session.isApiKey
  });
}
