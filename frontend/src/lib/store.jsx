// App-wide state: who is logged in, all visible projects/tasks/users, live updates (SSE) and actions.
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api, getToken, setToken, setUnauthorizedHandler } from './api.js';

const Ctx = createContext(null);
export const useApp = () => useContext(Ctx);

const upsert = (list, item) => {
  const i = list.findIndex((x) => x.id === item.id);
  if (i === -1) return [...list, item];
  const next = list.slice();
  next[i] = { ...list[i], ...item };
  return next;
};

export function AppProvider({ children }) {
  const [me, setMe] = useState(null);
  const [notifyPrefs, setNotifyPrefs] = useState({});
  const [booting, setBooting] = useState(!!getToken());
  const [users, setUsers] = useState([]);
  const [projects, setProjects] = useState([]);
  const [tasks, setTasks] = useState([]);
  const [unread, setUnread] = useState(0);
  const [online, setOnline] = useState(new Set());
  const [live, setLive] = useState('off'); // off | on | reconnecting
  const [toasts, setToasts] = useState([]);
  const [openTaskId, setOpenTaskId] = useState(null);
  const [creating, setCreating] = useState(null); // defaults for the "new task" form, or null
  const [celebrate, setCelebrate] = useState(0);
  const listeners = useRef(new Set()); // pages can listen to raw live events (comments, messages…)
  const meRef = useRef(null);
  meRef.current = me;

  // ---------- toasts ----------
  const toast = useCallback((text, kind = 'info') => {
    const id = Math.random().toString(36).slice(2);
    setToasts((t) => [...t.slice(-3), { id, text, kind }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), kind === 'error' ? 5000 : 3000);
  }, []);

  // ---------- session ----------
  const logout = useCallback(() => {
    setToken('');
    setMe(null);
    setProjects([]);
    setTasks([]);
    setUsers([]);
    setOpenTaskId(null);
    if (!location.hash.startsWith('#/login')) location.hash = '#/login';
  }, []);
  useEffect(() => setUnauthorizedHandler(() => { if (meRef.current) toast('Your session ended, please log in again', 'error'); logout(); }), [logout, toast]);

  const loadAll = useCallback(async () => {
    const [meData, boot, people] = await Promise.all([api.get('/api/auth/me'), api.get('/api/bootstrap'), api.get('/api/users')]);
    setMe(meData.user);
    setNotifyPrefs(meData.notifyPrefs || {});
    setProjects(boot.projects);
    setTasks(boot.tasks);
    setUnread(boot.unread);
    setUsers(people);
    setOnline(new Set(people.filter((p) => p.online).map((p) => p.id)));
  }, []);

  const loginWith = useCallback(async ({ token, user }) => {
    setToken(token);
    setMe(user);
    setBooting(true);
    try { await loadAll(); } finally { setBooting(false); }
  }, [loadAll]);

  useEffect(() => {
    if (!getToken()) return;
    loadAll().catch(() => {}).finally(() => setBooting(false));
  }, [loadAll]);

  // ---------- live updates (Server-Sent Events) ----------
  useEffect(() => {
    if (!me) return undefined;
    let es;
    let stopped = false;
    let retry = 0;
    const open = () => {
      es = new EventSource(`/api/events?token=${encodeURIComponent(getToken())}`);
      es.onopen = () => { setLive('on'); if (retry) loadAll().catch(() => {}); retry = 0; };
      es.onerror = () => { setLive('reconnecting'); };
      const on = (type, fn) => es.addEventListener(type, (e) => {
        const data = JSON.parse(e.data);
        fn?.(data);
        listeners.current.forEach((l) => l(type, data));
      });
      on('task', (t) => setTasks((list) => upsert(list, t)));
      on('task-removed', ({ id }) => { setTasks((list) => list.filter((t) => t.id !== id)); setOpenTaskId((o) => (o === id ? null : o)); });
      on('project', (p) => setProjects((list) => upsert(list, p)));
      on('project-removed', ({ id }) => { setProjects((list) => list.filter((p) => p.id !== id)); setTasks((list) => list.filter((t) => t.projectId !== id)); });
      on('user', (u) => { setUsers((list) => upsert(list, u)); if (u.id === meRef.current?.id) setMe((m) => ({ ...m, ...u })); });
      on('presence', ({ userId, online: isOn }) => setOnline((s) => { const n = new Set(s); isOn ? n.add(userId) : n.delete(userId); return n; }));
      on('notification', (n) => { setUnread((u) => u + 1); toast(`🔔 ${n.title}`); });
      ['activity', 'comment', 'comment-removed', 'message', 'typing', 'file', 'file-removed'].forEach((t) => on(t));
    };
    open();
    const watchdog = setInterval(() => { if (es.readyState === 2 && !stopped) { retry++; open(); } }, 5000);
    return () => { stopped = true; clearInterval(watchdog); es.close(); setLive('off'); };
  }, [me?.id, loadAll, toast]); // eslint-disable-line react-hooks/exhaustive-deps

  const subscribe = useCallback((fn) => { listeners.current.add(fn); return () => listeners.current.delete(fn); }, []);

  // ---------- actions ----------
  const run = useCallback(async (promise, ok) => {
    try {
      const r = await promise;
      if (ok) toast(ok, 'success');
      return r;
    } catch (e) {
      toast(e.message, 'error');
      throw e;
    }
  }, [toast]);

  const actions = useMemo(() => ({
    createTask: async (body) => { const t = await run(api.post('/api/tasks', body), 'Task created'); setTasks((l) => upsert(l, t)); return t; },
    updateTask: async (id, patch, msg) => {
      const before = tasks.find((t) => t.id === id);
      setTasks((l) => l.map((t) => (t.id === id ? { ...t, ...patch } : t))); // optimistic
      try {
        const t = await run(api.put(`/api/tasks/${id}`, patch), msg);
        setTasks((l) => upsert(l, t));
        if (patch.status === 'done' && before?.status !== 'done') setCelebrate((c) => c + 1);
        return t;
      } catch (e) {
        if (before) setTasks((l) => upsert(l, before));
        throw e;
      }
    },
    moveTask: async (id, status, order) => {
      const before = tasks.find((t) => t.id === id);
      setTasks((l) => l.map((t) => (t.id === id ? { ...t, status, order } : t)));
      try {
        const t = await api.post(`/api/tasks/${id}/move`, { status, order });
        setTasks((l) => upsert(l, t));
        if (status === 'done' && before?.status !== 'done') setCelebrate((c) => c + 1);
      } catch (e) {
        setTasks((l) => upsert(l, before)); // put it back
        toast(e.message, 'error');
      }
    },
    deleteTask: async (id) => { await run(api.del(`/api/tasks/${id}`), 'Task deleted'); setTasks((l) => l.filter((t) => t.id !== id)); setOpenTaskId(null); },
    createProject: async (body) => { const p = await run(api.post('/api/projects', body), 'Project created'); setProjects((l) => upsert(l, p)); return p; },
    updateProject: async (id, patch, msg = 'Project saved') => { const p = await run(api.put(`/api/projects/${id}`, patch), msg); setProjects((l) => upsert(l, p)); return p; },
    deleteProject: async (id) => { await run(api.del(`/api/projects/${id}`), 'Project deleted'); setProjects((l) => l.filter((p) => p.id !== id)); setTasks((l) => l.filter((t) => t.projectId !== id)); },
    timer: async (taskId, action) => { const r = await run(api.post(`/api/tasks/${taskId}/timer`, { action })); return r; },
    refreshUsers: async () => setUsers(await api.get('/api/users'))
  }), [run, tasks, toast]);

  const value = {
    me, setMe, notifyPrefs, setNotifyPrefs, booting, users, projects, tasks, unread, setUnread, online, live,
    toasts, toast, logout, loginWith, loadAll, subscribe, openTaskId, openTask: setOpenTaskId, creating, newTask: setCreating,
    celebrate, ...actions,
    userById: (id) => users.find((u) => u.id === id),
    projectById: (id) => projects.find((p) => p.id === id),
    canManage: (p) => !!me && !!p && (me.role === 'admin' || (me.role === 'manager' && p.managerId === me.id)),
    canEdit: (t) => !!me && !!t && (me.role !== 'employee' || t.assigneeId === me.id || t.reporterId === me.id)
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
