// Live 1v1 connection to the race Worker (/api/gaspol/live/ws).
// on(msg) gets every server message: hello, opp, go, ost, left, again, result,
// full, and { t: 'closed' } when the socket drops.
import { api } from './api.js';

export function connectLive({ room, bike, rider }, on) {
  const u = new URL('/api/gaspol/live/ws', location.href);
  u.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
  u.searchParams.set('room', room);
  u.searchParams.set('token', api.token);
  u.searchParams.set('bike', bike);
  u.searchParams.set('rider', rider);
  const ws = new WebSocket(u);
  let open = true;
  ws.onmessage = (e) => { let m; try { m = JSON.parse(e.data); } catch { return; } on(m); };
  ws.onclose = () => { if (open) { open = false; on({ t: 'closed' }); } };
  ws.onerror = () => {};
  return {
    room,
    send(m) { if (ws.readyState === 1) ws.send(JSON.stringify(m)); },
    close() { open = false; try { ws.close(); } catch { /* already closed */ } },
    get open() { return open && ws.readyState <= 1; }
  };
}

// Link a friend opens to join a room or race a ghost.
export function shareLink(params) {
  const u = new URL(location.href.split('?')[0].split('#')[0]);
  for (const [k, v] of Object.entries(params)) u.searchParams.set(k, v);
  return u.toString();
}

export async function share(text, url) {
  if (navigator.share) {
    try { await navigator.share({ title: 'GASPOL', text, url }); return 'shared'; } catch (e) { if (e.name === 'AbortError') return 'cancel'; }
  }
  try { await navigator.clipboard.writeText(text + ' ' + url); return 'copied'; } catch { return 'fail'; }
}

export const whatsapp = (text, url) => 'https://wa.me/?text=' + encodeURIComponent(text + ' ' + url);
