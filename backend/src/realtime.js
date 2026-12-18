// Real-time updates with Server-Sent Events (built into every browser, no extra library).
// Each event is sent only to the users who are allowed to see it.
import * as db from './db.js';

const clients = new Set(); // { res, user }

export function connect(req, res) {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache, no-transform', Connection: 'keep-alive', 'X-Accel-Buffering': 'no' });
  res.flushHeaders?.();
  res.write('retry: 3000\n\n');
  const client = { res, userId: req.user.id };
  clients.add(client);
  db.update('users', req.user.id, { lastSeen: db.now() });
  broadcast('presence', { userId: req.user.id, online: true });
  const ping = setInterval(() => res.write(': ping\n\n'), 25000);
  req.on('close', () => {
    clearInterval(ping);
    clients.delete(client);
    if (!onlineIds().includes(req.user.id)) broadcast('presence', { userId: req.user.id, online: false });
  });
}

export const onlineIds = () => [...new Set([...clients].map((c) => c.userId))];

/** who may see something that belongs to a project */
export function projectAudience(projectId) {
  const p = db.get('projects', projectId);
  const ids = new Set(db.filter('users', (u) => u.role === 'admin').map((u) => u.id));
  if (p) [p.managerId, ...(p.memberIds || [])].forEach((x) => ids.add(x));
  return ids;
}

/**
 * Send an event. `to` can be:
 *  - undefined  → everyone logged in
 *  - { projectId } → members of that project (+ admins)
 *  - { userIds: [...] } → only those users
 */
export function broadcast(type, payload, to) {
  let allowed = null;
  if (to?.projectId) allowed = projectAudience(to.projectId);
  if (to?.userIds) allowed = new Set(to.userIds);
  const msg = `event: ${type}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const c of clients) {
    if (allowed && !allowed.has(c.userId)) continue;
    try { c.res.write(msg); } catch { /* client gone */ }
  }
}
