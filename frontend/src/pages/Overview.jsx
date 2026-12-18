import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { Area, Bars, Donut } from '../components/Charts.jsx';
import { AiButton } from '../components/TaskForm.jsx';
import { Avatar, AvatarStack, Bar, PriorityBadge, Ring } from '../components/ui.jsx';
import { useApp } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { PRIORITY, addDays, cx, diffDays, dueLabel, isOverdue, parseKey, progressOf, timeAgo, toKey, todayKey } from '../lib/utils.js';

function Stat({ icon, label, value, sub, color, i, href }) {
  return (
    <a className="stat glass" style={{ '--c': color, '--i': i }} href={href}>
      <span className="stat-ic"><Icon name={icon} size={20} /></span>
      <span className="stat-val">{value}</span>
      <span className="stat-label">{label}</span>
      {sub && <small className="stat-sub">{sub}</small>}
      <svg className="stat-wave" viewBox="0 0 100 30" preserveAspectRatio="none"><path d="M0 22 C 20 8, 35 28, 55 15 S 85 6, 100 12 L100 30 L0 30Z" /></svg>
    </a>
  );
}

export default function Overview() {
  const { tasks, projects, users, me, userById, openTask } = useApp();
  const [feed, setFeed] = useState([]);
  const [summary, setSummary] = useState('');
  const { subscribe } = useApp();
  useEffect(() => {
    api.get('/api/activity?limit=25').then(setFeed).catch(() => {});
    return subscribe((type, a) => type === 'activity' && setFeed((f) => [a, ...f].slice(0, 25)));
  }, [subscribe]);

  const t0 = todayKey();
  const s = useMemo(() => {
    const done = tasks.filter((t) => t.status === 'done');
    const open = tasks.filter((t) => t.status !== 'done');
    return {
      projects: projects.length,
      activeProjects: projects.filter((p) => p.status === 'active').length,
      completed: done.length,
      pending: open.length,
      overdue: open.filter(isOverdue).length,
      team: new Set(projects.flatMap((p) => [p.managerId, ...p.memberIds])).size,
      doneThisWeek: done.filter((t) => t.completedAt && diffDays(t0, toKey(new Date(t.completedAt))) < 7).length
    };
  }, [tasks, projects, t0]);

  // weekly productivity: completed vs created, last 7 days
  const week = [...Array(7)].map((_, i) => addDays(t0, i - 6));
  const completedPerDay = week.map((d) => tasks.filter((t) => t.completedAt && toKey(new Date(t.completedAt)) === d).length);
  const createdPerDay = week.map((d) => tasks.filter((t) => t.createdAt && toKey(new Date(t.createdAt)) === d).length);
  const dayLabels = week.map((d) => parseKey(d).toLocaleDateString('en-IN', { weekday: 'short' }));
  const completion = progressOf(tasks);
  const upcoming = tasks.filter((t) => t.status !== 'done' && t.dueDate && diffDays(t.dueDate, t0) <= 7).sort((a, b) => (a.dueDate < b.dueDate ? -1 : 1)).slice(0, 7);
  const workload = users.map((u) => {
    const open = tasks.filter((t) => t.assigneeId === u.id && t.status !== 'done');
    return { u, open: open.length, urgent: open.filter((t) => t.priority === 'urgent' || t.priority === 'high').length, hours: open.reduce((h, t) => h + (t.estimateHours || 0), 0) };
  }).filter((w) => w.open > 0).sort((a, b) => b.open - a.open);
  const maxLoad = Math.max(1, ...workload.map((w) => w.open));
  const prio = ['urgent', 'high', 'medium', 'low'].map((p) => ({ label: PRIORITY[p].label, value: tasks.filter((t) => t.priority === p && t.status !== 'done').length, color: PRIORITY[p].color }));
  const myNext = tasks.filter((t) => t.assigneeId === me.id && t.status !== 'done').sort((a, b) => (a.dueDate || '9') < (b.dueDate || '9') ? -1 : 1).slice(0, 4);

  return (
    <div className="page overview">
      <section className="stats">
        <Stat i={0} icon="folder" label="Total Projects" value={s.projects} sub={`${projects.filter((p) => p.status === 'completed').length} completed`} color="#8b7bff" href="#/projects" />
        <Stat i={1} icon="fire" label="Active Projects" value={s.activeProjects} sub="in progress now" color="#4cc9f0" href="#/projects" />
        <Stat i={2} icon="checkCircle" label="Completed Tasks" value={s.completed} sub={`+${s.doneThisWeek} this week`} color="#c6ff3d" href="#/reports" />
        <Stat i={3} icon="layers" label="Pending Tasks" value={s.pending} sub="still open" color="#ffb347" href="#/board" />
        <Stat i={4} icon="alert" label="Overdue Tasks" value={s.overdue} sub={s.overdue ? 'need attention' : 'all on time'} color="#ff5d73" href="#/my-tasks" />
        <Stat i={5} icon="users" label="Team Members" value={s.team} sub={`${users.length} accounts`} color="#ff7aa2" href="#/team" />
      </section>

      <section className="grid-2">
        <div className="card glass span-2x">
          <div className="card-head"><h3>Weekly productivity</h3><span className="legend-inline"><i style={{ background: 'var(--lime)' }} />Completed <i style={{ background: 'var(--accent)' }} />Created</span></div>
          <Bars labels={dayLabels} series={[{ name: 'Completed', color: 'var(--lime)', values: completedPerDay }, { name: 'Created', color: 'var(--accent)', values: createdPerDay }]} />
        </div>
        <div className="card glass ring-card">
          <div className="card-head"><h3>Task completion</h3></div>
          <Ring value={completion} size={168} stroke={16} sub={`${s.completed} of ${tasks.length} done`} />
          <div className="ring-legend">
            <span><i style={{ background: 'var(--lime)' }} />Done {s.completed}</span>
            <span><i style={{ background: 'var(--accent)' }} />Open {s.pending}</span>
            <span><i style={{ background: 'var(--danger)' }} />Late {s.overdue}</span>
          </div>
        </div>
      </section>

      <section className="grid-3">
        <div className="card glass">
          <div className="card-head"><h3>Upcoming deadlines</h3><a className="link" href="#/calendar">Calendar</a></div>
          <ul className="deadline-list">
            {upcoming.map((t) => {
              const p = projects.find((x) => x.id === t.projectId);
              return (
                <li key={t.id} onClick={() => openTask(t.id)} className={cx(isOverdue(t) && 'late')}>
                  <span className="dl-date"><b>{parseKey(t.dueDate).getDate()}</b><small>{parseKey(t.dueDate).toLocaleDateString('en-IN', { month: 'short' })}</small></span>
                  <span className="dl-text"><b>{t.title}</b><small><i style={{ background: p?.color }} />{p?.name} · {dueLabel(t.dueDate)}</small></span>
                  <Avatar user={userById(t.assigneeId)} size={26} />
                </li>
              );
            })}
            {!upcoming.length && <p className="muted small">No deadlines in the next 7 days 🎉</p>}
          </ul>
        </div>
        <div className="card glass">
          <div className="card-head"><h3>Team activity</h3><span className="live-dot" /></div>
          <ul className="feed">
            {feed.slice(0, 9).map((a) => (
              <li key={a.id} className="feed-item">
                <Avatar user={userById(a.userId)} size={28} />
                <span><b>{userById(a.userId)?.name.split(' ')[0]}</b> {a.text}<small>{timeAgo(a.createdAt)}</small></span>
              </li>
            ))}
          </ul>
        </div>
        <div className="card glass">
          <div className="card-head"><h3>Priority overview</h3></div>
          <Donut parts={prio} center={prio.reduce((a, b) => a + b.value, 0)} />
        </div>
      </section>

      <section className="grid-2b">
        <div className="card glass">
          <div className="card-head"><h3>Team workload</h3><a className="link" href="#/team">Team</a></div>
          <ul className="workload">
            {workload.map(({ u, open, urgent, hours }) => (
              <li key={u.id}>
                <Avatar user={u} size={32} showOnline />
                <span className="wl-name"><b>{u.name}</b><small>{u.title || u.role}</small></span>
                <span className="wl-bar"><Bar value={(open / maxLoad) * 100} color={open / maxLoad > 0.8 ? 'var(--danger)' : open / maxLoad > 0.5 ? 'var(--amber)' : 'var(--accent)'} /></span>
                <span className="wl-num"><b>{open}</b> tasks{urgent ? <small className="hot">{urgent} high</small> : null}{hours ? <small>{hours}h est.</small> : null}</span>
              </li>
            ))}
          </ul>
        </div>
        <div className="card glass">
          <div className="card-head"><h3>My next tasks</h3><a className="link" href="#/my-tasks">All</a></div>
          <ul className="mini-tasks">
            {myNext.map((t) => <li key={t.id} onClick={() => openTask(t.id)}><PriorityBadge p={t.priority} /><span>{t.title}</span><small className={cx(isOverdue(t) && 'late')}>{dueLabel(t.dueDate)}</small></li>)}
            {!myNext.length && <p className="muted small">Nothing assigned to you. Enjoy! ☕</p>}
          </ul>
          <div className="ai-summary">
            <div className="card-head"><h3><Icon name="sparkle" size={16} /> AI project summary</h3>
              <AiButton mode="summary" label={summary ? 'Refresh' : 'Summarise'} title="" description="" onResult={(r) => setSummary(r.text)} /></div>
            {summary ? <pre className="summary-text">{summary}</pre> : <p className="muted small">Get a short status of all your projects: progress, risks and next actions.</p>}
          </div>
        </div>
      </section>

      <section className="card glass">
        <div className="card-head"><h3>Projects at a glance</h3><a className="link" href="#/projects">All projects</a></div>
        <div className="proj-row">
          {projects.filter((p) => p.status === 'active').map((p) => {
            const pt = tasks.filter((t) => t.projectId === p.id);
            const pr = progressOf(pt);
            return (
              <a key={p.id} href={`#/projects/${p.id}`} className="proj-mini" style={{ '--c': p.color }}>
                <span className="pm-icon">{p.icon}</span>
                <b>{p.name}</b>
                <small>{pt.filter((t) => t.status !== 'done').length} open · {p.deadline ? `due ${dueLabel(p.deadline)}` : 'no deadline'}</small>
                <Bar value={pr} color={p.color} />
                <span className="pm-foot"><AvatarStack ids={[p.managerId, ...p.memberIds]} max={4} size={22} /><b>{pr}%</b></span>
              </a>
            );
          })}
        </div>
      </section>
      <section className="card glass">
        <div className="card-head"><h3>30-day trend</h3></div>
        <Area labels={[...Array(30)].map((_, i) => parseKey(addDays(t0, i - 29)).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }))}
          series={[{ name: 'Completed', color: '#c6ff3d', values: [...Array(30)].map((_, i) => tasks.filter((t) => t.completedAt && toKey(new Date(t.completedAt)) === addDays(t0, i - 29)).length) }]} height={180} />
      </section>
    </div>
  );
}
