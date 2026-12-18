import { useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { Avatar, Empty, PriorityBadge, StatusBadge, Tag } from '../components/ui.jsx';
import { useApp } from '../lib/store.jsx';
import { PRIORITIES, PRIORITY, cx, diffDays, dueLabel, isOverdue, subtaskProgress, todayKey } from '../lib/utils.js';

const GROUPS = [
  ['overdue', 'Overdue', 'alert'],
  ['today', 'Today', 'fire'],
  ['week', 'Next 7 days', 'calendar'],
  ['later', 'Later', 'layers'],
  ['nodate', 'No due date', 'clock'],
  ['done', 'Recently completed', 'checkCircle']
];

export default function MyTasks() {
  const { tasks, me, projectById, openTask, updateTask, timer, canEdit, userById } = useApp();
  const [scope, setScope] = useState('assigned');
  const [prio, setPrio] = useState('');
  const [q, setQ] = useState('');
  const [hideDone, setHideDone] = useState(false);
  const t0 = todayKey();
  const mine = tasks.filter((t) => (scope === 'assigned' ? t.assigneeId === me.id : t.reporterId === me.id)
    && (!prio || t.priority === prio) && (!q || t.title.toLowerCase().includes(q.toLowerCase())));
  const groups = useMemo(() => {
    const g = Object.fromEntries(GROUPS.map(([k]) => [k, []]));
    mine.forEach((t) => {
      if (t.status === 'done') { if (t.completedAt && Date.now() - Date.parse(t.completedAt) < 7 * 86400000) g.done.push(t); return; }
      if (!t.dueDate) g.nodate.push(t);
      else if (t.dueDate < t0) g.overdue.push(t);
      else if (t.dueDate === t0) g.today.push(t);
      else if (diffDays(t.dueDate, t0) <= 7) g.week.push(t);
      else g.later.push(t);
    });
    Object.values(g).forEach((l) => l.sort((a, b) => (a.dueDate || '9') < (b.dueDate || '9') ? -1 : 1));
    return g;
  }, [mine, t0]);
  const openCount = mine.filter((t) => t.status !== 'done').length;

  return (
    <div className="page">
      <div className="toolbar glass-soft">
        <div className="seg">
          <button className={cx(scope === 'assigned' && 'on')} onClick={() => setScope('assigned')}>Assigned to me</button>
          <button className={cx(scope === 'created' && 'on')} onClick={() => setScope('created')}>Created by me</button>
        </div>
        <label className="mini-search"><Icon name="search" size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a task" /></label>
        <select value={prio} onChange={(e) => setPrio(e.target.value)} aria-label="Priority"><option value="">All priorities</option>{PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY[p].label}</option>)}</select>
        <label className="check-row"><input type="checkbox" checked={hideDone} onChange={(e) => setHideDone(e.target.checked)} /> Hide completed</label>
        <span className="grow" />
        <span className="muted small">{openCount} open · {groups.overdue.length} overdue</span>
      </div>
      {!mine.length && <Empty icon="checkCircle" title="No tasks here" text={scope === 'assigned' ? 'Tasks assigned to you will appear here.' : 'Tasks you create will appear here.'} />}
      {GROUPS.filter(([k]) => groups[k].length && !(hideDone && k === 'done')).map(([k, label, icon]) => (
        <section key={k} className={cx('task-group glass', `g-${k}`)}>
          <h3><Icon name={icon} size={17} /> {label} <span className="count">{groups[k].length}</span></h3>
          <ul className="task-rows">
            {groups[k].map((t) => {
              const p = projectById(t.projectId);
              const sp = subtaskProgress(t);
              const running = t.runningTimer?.userId === me.id;
              return (
                <li key={t.id} className={cx('task-row', t.status === 'done' && 'done')}>
                  <button className={cx('round-check', t.status === 'done' && 'on')} disabled={!canEdit(t)} aria-label={t.status === 'done' ? 'Mark as not done' : 'Mark as done'}
                    onClick={() => updateTask(t.id, { status: t.status === 'done' ? 'todo' : 'done' }, t.status === 'done' ? 'Task reopened' : 'Nice work! Task completed 🎉').catch(() => {})}>
                    <Icon name="check" size={14} stroke={3} />
                  </button>
                  <button className="tr-main" onClick={() => openTask(t.id)}>
                    <b>{t.title}</b>
                    <small><i style={{ background: p?.color }} />{p?.name}{sp.total ? ` · ${sp.done}/${sp.total} subtasks` : ''}{t.commentCount ? ` · ${t.commentCount} comments` : ''}</small>
                  </button>
                  <span className="tr-tags">{(t.tags || []).slice(0, 2).map((x) => <Tag key={x} t={x} />)}</span>
                  <StatusBadge s={t.status} />
                  <PriorityBadge p={t.priority} />
                  <span className={cx('tr-due', isOverdue(t) && 'late')}>{t.dueDate ? dueLabel(t.dueDate) : '—'}</span>
                  {t.status !== 'done' && <button className={cx('icon-btn timer-btn', running && 'on')} title={running ? 'Stop timer' : 'Start timer'} onClick={() => timer(t.id, running ? 'stop' : 'start')}><Icon name={running ? 'stop' : 'play'} size={15} /></button>}
                  {scope === 'created' && <Avatar user={userById(t.assigneeId)} size={24} />}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
