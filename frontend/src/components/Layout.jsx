import { useEffect, useMemo, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { Avatar } from './ui.jsx';
import { useApp } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { ROLE_LABEL, STATUS, cx, isOverdue, timeAgo } from '../lib/utils.js';

export const NAV = [
  ['overview', 'Overview', 'home'],
  ['my-tasks', 'My Tasks', 'checkCircle'],
  ['projects', 'Projects', 'folder'],
  ['board', 'Kanban Board', 'board'],
  ['calendar', 'Calendar', 'calendar'],
  ['timeline', 'Timeline', 'timeline'],
  ['team', 'Team', 'users'],
  ['messages', 'Messages', 'chat'],
  ['files', 'Files', 'file'],
  ['reports', 'Reports', 'chart'],
  ['notifications', 'Notifications', 'bell'],
  ['settings', 'Settings', 'gear']
];

export function Sidebar({ page, open, onClose, collapsed, setCollapsed }) {
  const { me, tasks, unread, projects } = useApp();
  const myOpen = tasks.filter((t) => t.assigneeId === me.id && t.status !== 'done').length;
  const badges = { 'my-tasks': myOpen, notifications: unread };
  return (
    <>
      <div className={cx('scrim', open && 'show')} onClick={onClose} />
      <aside className={cx('sidebar glass', open && 'open', collapsed && 'collapsed')}>
        <div className="brand">
          <span className="brand-mark"><svg viewBox="0 0 32 32" width="22" height="22"><path d="M6 9h20M6 16h13M6 23h7" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" /><circle cx="24" cy="23" r="4" fill="var(--lime)" /></svg></span>
          <b>TaskFlow</b>
          <button className="icon-btn collapse-btn" onClick={() => setCollapsed(!collapsed)} aria-label="Collapse sidebar"><Icon name={collapsed ? 'right' : 'left'} size={16} /></button>
        </div>
        <nav className="nav">
          {NAV.map(([id, label, icon], i) => (
            <a key={id} href={`#/${id}`} className={cx('nav-item', page === id && 'active')} onClick={onClose} style={{ '--i': i }} title={collapsed ? label : undefined}>
              <Icon name={icon} size={19} />
              <span className="nav-label">{label}</span>
              {badges[id] > 0 && <span className="nav-badge">{badges[id] > 99 ? '99+' : badges[id]}</span>}
            </a>
          ))}
        </nav>
        <div className="side-projects">
          <p className="side-title">Projects</p>
          {projects.filter((p) => p.status !== 'completed').slice(0, 5).map((p) => (
            <a key={p.id} href={`#/projects/${p.id}`} className="side-proj" onClick={onClose} title={p.name}>
              <i style={{ background: p.color }} /> <span>{p.icon} {p.name}</span>
            </a>
          ))}
        </div>
        <a href="#/settings" className="side-me" onClick={onClose}>
          <Avatar user={me} size={36} showOnline />
          <span className="nav-label"><b>{me.name}</b><small>{ROLE_LABEL[me.role]}</small></span>
        </a>
      </aside>
    </>
  );
}

function SearchBox() {
  const { tasks, projects, users, openTask } = useApp();
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [sel, setSel] = useState(0);
  const input = useRef(null);
  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); input.current?.focus(); setOpen(true); } };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const results = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!s) return [];
    return [
      ...projects.filter((p) => p.name.toLowerCase().includes(s)).slice(0, 3).map((p) => ({ kind: 'Project', label: `${p.icon} ${p.name}`, go: () => (location.hash = `#/projects/${p.id}`) })),
      ...tasks.filter((t) => `${t.title} ${(t.tags || []).join(' ')}`.toLowerCase().includes(s)).slice(0, 6).map((t) => ({ kind: STATUS[t.status].label, label: t.title, go: () => openTask(t.id) })),
      ...users.filter((u) => u.name.toLowerCase().includes(s)).slice(0, 3).map((u) => ({ kind: 'Person', label: u.name, go: () => (location.hash = '#/team') }))
    ];
  }, [q, tasks, projects, users, openTask]);
  const pick = (r) => { r.go(); setQ(''); setOpen(false); input.current?.blur(); };
  return (
    <div className="search-wrap">
      <label className="search glass-soft">
        <Icon name="search" size={17} />
        <input ref={input} value={q} placeholder="Search tasks, projects, people…" onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
          onChange={(e) => { setQ(e.target.value); setSel(0); }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') { e.preventDefault(); setSel((s) => Math.min(results.length - 1, s + 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setSel((s) => Math.max(0, s - 1)); }
            if (e.key === 'Enter' && results[sel]) pick(results[sel]);
            if (e.key === 'Escape') { setQ(''); input.current.blur(); }
          }} aria-label="Search" />
        <kbd>Ctrl K</kbd>
      </label>
      {open && q && (
        <div className="search-pop glass">
          {results.length ? results.map((r, i) => (
            <button key={i} className={cx('search-item', i === sel && 'sel')} onMouseDown={() => pick(r)} onMouseEnter={() => setSel(i)}>
              <span>{r.label}</span><small>{r.kind}</small>
            </button>
          )) : <p className="muted pad">No results for “{q}”</p>}
        </div>
      )}
    </div>
  );
}

function NotifyBell() {
  const { unread, setUnread, subscribe } = useApp();
  const [open, setOpen] = useState(false);
  const [list, setList] = useState([]);
  const [ring, setRing] = useState(false);
  useEffect(() => subscribe((type, n) => {
    if (type !== 'notification') return;
    setList((l) => [n, ...l].slice(0, 20));
    setRing(true);
    setTimeout(() => setRing(false), 900);
  }), [subscribe]);
  const toggle = async () => {
    const next = !open;
    setOpen(next);
    if (next) setList(await api.get('/api/notifications').catch(() => []));
  };
  const readAll = async () => {
    const r = await api.post('/api/notifications/read', {});
    setUnread(r.unread);
    setList((l) => l.map((n) => ({ ...n, read: true })));
  };
  const go = async (n) => {
    setOpen(false);
    if (!n.read) { const r = await api.post('/api/notifications/read', { ids: [n.id] }); setUnread(r.unread); }
    if (n.link) location.hash = n.link;
  };
  return (
    <div className="bell-wrap">
      <button className={cx('icon-btn bell', ring && 'ring')} onClick={toggle} aria-label={`Notifications, ${unread} unread`}>
        <Icon name="bell" size={19} />
        {unread > 0 && <span className="dot-count">{unread > 9 ? '9+' : unread}</span>}
      </button>
      {open && (
        <>
          <div className="click-away" onClick={() => setOpen(false)} />
          <div className="bell-pop glass">
            <div className="bell-head"><b>Notifications</b>{unread > 0 && <button className="link" onClick={readAll}>Mark all read</button>}</div>
            <div className="bell-list">
              {list.length ? list.slice(0, 8).map((n) => (
                <button key={n.id} className={cx('bell-item', !n.read && 'unread')} onClick={() => go(n)}>
                  <span className={`n-ic t-${n.type}`}><Icon name={{ assigned: 'user', comment: 'comment', mention: 'chat', deadline: 'clock', status: 'checkCircle', team: 'users' }[n.type] || 'bell'} size={15} /></span>
                  <span className="n-text"><b>{n.title}</b><small>{n.body}</small></span>
                  <small className="n-time">{timeAgo(n.createdAt)}</small>
                </button>
              )) : <p className="muted pad">You're all caught up 🎉</p>}
            </div>
            <a href="#/notifications" className="bell-all" onClick={() => setOpen(false)}>See all notifications</a>
          </div>
        </>
      )}
    </div>
  );
}

export function Topbar({ title, onMenu, theme, setTheme }) {
  const { me, newTask, live, tasks } = useApp();
  const overdue = tasks.filter((t) => t.assigneeId === me.id && isOverdue(t)).length;
  const hour = new Date().getHours();
  const hello = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
  return (
    <header className="topbar">
      <button className="icon-btn only-mobile" onClick={onMenu} aria-label="Open menu"><Icon name="menu" /></button>
      <div className="top-title">
        <h1>{title}</h1>
        <p>{hello}, {me.name.split(' ')[0]} 👋{overdue ? <> · <a href="#/my-tasks" className="warn-link">{overdue} overdue</a></> : null}</p>
      </div>
      <SearchBox />
      <span className={cx('live-pill', live)} title={live === 'on' ? 'Real-time updates are on' : 'Reconnecting…'}><i />{live === 'on' ? 'Live' : 'Offline'}</span>
      <button className="icon-btn" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label="Switch theme" title="Light / dark"><Icon name={theme === 'dark' ? 'sun' : 'moon'} size={19} /></button>
      <NotifyBell />
      <button className="btn primary new-btn" onClick={() => newTask({})}><Icon name="plus" size={18} /><span>New task</span></button>
    </header>
  );
}
