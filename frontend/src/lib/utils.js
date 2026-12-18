export const STATUSES = ['backlog', 'todo', 'progress', 'review', 'done'];
export const STATUS = {
  backlog: { label: 'Backlog', color: '#8a8fb8', hint: 'Not started yet' },
  todo: { label: 'To Do', color: '#4cc9f0', hint: 'Ready to start' },
  progress: { label: 'In Progress', color: '#8b7bff', hint: 'Being worked on' },
  review: { label: 'In Review', color: '#ffb347', hint: 'Waiting for a check' },
  done: { label: 'Done', color: '#c6ff3d', hint: 'Finished' }
};
export const PRIORITIES = ['urgent', 'high', 'medium', 'low'];
export const PRIORITY = {
  urgent: { label: 'Urgent', color: '#ff5d73' },
  high: { label: 'High', color: '#ffb347' },
  medium: { label: 'Medium', color: '#4cc9f0' },
  low: { label: 'Low', color: '#8a8fb8' }
};
export const ROLE_LABEL = { admin: 'Admin', manager: 'Project Manager', employee: 'Employee' };

export const cx = (...a) => a.filter(Boolean).join(' ');
export const initials = (name = '') => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('');

// ---------- dates (tasks use YYYY-MM-DD strings in local time) ----------
export const pad = (n) => String(n).padStart(2, '0');
export const toKey = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const todayKey = () => toKey(new Date());
export const parseKey = (k) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return toKey(d); };
export const diffDays = (a, b) => Math.round((parseKey(a) - parseKey(b)) / 86400000);
export function fmtDate(k, opts = { day: 'numeric', month: 'short' }) {
  if (!k) return '';
  return parseKey(k).toLocaleDateString('en-IN', opts);
}
export function dueLabel(k) {
  if (!k) return '';
  const d = diffDays(k, todayKey());
  if (d === 0) return 'Today';
  if (d === 1) return 'Tomorrow';
  if (d === -1) return 'Yesterday';
  if (d < 0) return `${-d} days late`;
  if (d < 7) return parseKey(k).toLocaleDateString('en-IN', { weekday: 'short' });
  return fmtDate(k);
}
export const isOverdue = (t) => t.status !== 'done' && t.dueDate && t.dueDate < todayKey();
export function timeAgo(iso) {
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000);
  if (s < 45) return 'just now';
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h}h ago`;
  const d = Math.round(h / 24);
  if (d < 7) return `${d}d ago`;
  return new Date(iso).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
export function duration(sec) {
  const h = Math.floor(sec / 3600);
  const m = Math.floor((sec % 3600) / 60);
  return h ? `${h}h ${pad(m)}m` : `${m}m`;
}
export const clock = (sec) => `${pad(Math.floor(sec / 3600))}:${pad(Math.floor((sec % 3600) / 60))}:${pad(Math.floor(sec % 60))}`;
export const bytes = (n) => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
export const money = (n) => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 }).format(n || 0);

export function progressOf(tasks) {
  if (!tasks.length) return 0;
  return Math.round((tasks.filter((t) => t.status === 'done').length / tasks.length) * 100);
}
export const subtaskProgress = (t) => {
  const s = t.subtasks || [];
  return { done: s.filter((x) => x.done).length, total: s.length };
};
/** new order value for a card dropped between two neighbours */
export function orderBetween(before, after) {
  if (before == null && after == null) return Date.now();
  if (before == null) return after - 1024;
  if (after == null) return before + 1024;
  return (before + after) / 2;
}
export const byOrder = (a, b) => (a.order ?? 0) - (b.order ?? 0);
export const download = (href, name) => { const a = document.createElement('a'); a.href = href; a.download = name || ''; document.body.appendChild(a); a.click(); a.remove(); };
