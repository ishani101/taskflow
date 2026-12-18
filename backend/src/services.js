// Shared rules: who can see / change what, activity history and notifications.
import * as db from './db.js';
import { broadcast } from './realtime.js';

export const STATUSES = ['backlog', 'todo', 'progress', 'review', 'done'];
export const STATUS_LABEL = { backlog: 'Backlog', todo: 'To Do', progress: 'In Progress', review: 'In Review', done: 'Done' };
export const PRIORITIES = ['low', 'medium', 'high', 'urgent'];
export const ROLES = ['admin', 'manager', 'employee'];

export class HttpError extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export const fail = (status, message) => { throw new HttpError(status, message); };

// ---------- access rules ----------
export function canSeeProject(user, p) {
  if (!p) return false;
  return user.role === 'admin' || p.managerId === user.id || (p.memberIds || []).includes(user.id);
}
export function canManageProject(user, p) {
  return !!p && (user.role === 'admin' || (user.role === 'manager' && p.managerId === user.id));
}
export function visibleProjects(user) {
  return db.filter('projects', (p) => canSeeProject(user, p));
}
export function visibleProjectIds(user) {
  return new Set(visibleProjects(user).map((p) => p.id));
}
/** employees may edit tasks assigned to them or created by them; managers/admins every task in their projects */
export function canEditTask(user, t) {
  const p = db.get('projects', t.projectId);
  if (!canSeeProject(user, p)) return false;
  if (canManageProject(user, p) || user.role === 'manager') return true;
  return t.assigneeId === user.id || t.reporterId === user.id;
}
export function getProjectOr404(user, projectId) {
  const p = db.get('projects', projectId);
  if (!p || !canSeeProject(user, p)) fail(404, 'Project not found');
  return p;
}
export function getTaskOr404(user, taskId) {
  const t = db.get('tasks', taskId);
  if (!t || !canSeeProject(user, db.get('projects', t.projectId))) fail(404, 'Task not found');
  return t;
}

// ---------- activity + notifications ----------
export function logActivity(user, action, text, { projectId = null, taskId = null } = {}) {
  const a = db.insert('activities', { userId: user.id, action, text, projectId, taskId });
  // keep the history file small: last 2000 entries
  const list = db.all('activities');
  if (list.length > 2000) db.remove('activities', (x) => list.indexOf(x) < list.length - 2000);
  broadcast('activity', a, projectId ? { projectId } : undefined);
  return a;
}

export function notify(userId, { type, title, body = '', link = '' }, actor = null) {
  if (!userId || (actor && actor.id === userId)) return null; // don't notify people about their own actions
  const u = db.get('users', userId);
  if (!u) return null;
  const prefs = u.notifyPrefs || {};
  if (prefs[type] === false) return null; // user turned this kind off in Settings
  const n = db.insert('notifications', { userId, type, title, body, link, read: false, actorId: actor?.id || null });
  const mine = db.filter('notifications', (x) => x.userId === userId);
  if (mine.length > 200) db.remove('notifications', (x) => x.userId === userId && mine.indexOf(x) < mine.length - 200);
  broadcast('notification', n, { userIds: [userId] });
  return n;
}

// ---------- validation helpers ----------
export const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
export const isDate = (v) => /^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) && !Number.isNaN(Date.parse(v));
export const dateOrNull = (v) => (isDate(v) ? String(v) : null);
// dates are kept as YYYY-MM-DD in the server's local time zone
const pad = (n) => String(n).padStart(2, '0');
export const localKey = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const today = () => localKey();
/** the local calendar day of an ISO timestamp */
export const dayOf = (iso) => (iso ? localKey(new Date(iso)) : null);
export function addDays(dateStr, n) {
  const [y, m, d] = dateStr.split('-').map(Number);
  return localKey(new Date(y, m - 1, d + n));
}
