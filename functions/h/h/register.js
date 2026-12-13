import { isSignupEnabled, notFound } from '../../_signup.js';
import { REGISTER_HTML } from '../../_register_page.js';

// GET /h/h/register: hidden sign-up page. Shows the normal 404 page unless
// admin Settings > "Signups Enabled" is on.
export async function onRequestGet({ request, env }) {
  if (!(await isSignupEnabled(env))) return notFound(request, env);
  return new Response(REGISTER_HTML, {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Robots-Tag': 'noindex, nofollow'
    }
  });
}

// Any other method looks like a missing page too.
export async function onRequest({ request, env }) {
  return notFound(request, env);
}
