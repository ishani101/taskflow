// Calendar (month / week / day, drag a task to another day to reschedule) and Timeline (Gantt).
import { useMemo, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { Avatar, Empty, PriorityBadge, StatusBadge } from '../components/ui.jsx';
import { useApp } from '../lib/store.jsx';
import { PRIORITY, STATUS, addDays, cx, diffDays, fmtDate, isOverdue, parseKey, toKey, todayKey } from '../lib/utils.js';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const mondayOf = (k) => { const d = parseKey(k); const w = (d.getDay() + 6) % 7; return addDays(k, -w); };

export function CalendarPage() {
  const { tasks, projects, openTask, updateTask, canEdit, newTask, me, userById } = useApp();
  const [view, setView] = useState('month');
  const [cursor, setCursor] = useState(todayKey());
  const [projectId, setProjectId] = useState('all');
  const [onlyMine, setOnlyMine] = useState(false);
  const [over, setOver] = useState(null);
  const t0 = todayKey();
  const list = tasks.filter((t) => t.dueDate && (projectId === 'all' || t.projectId === projectId) && (!onlyMine || t.assigneeId === me.id));
  const byDay = useMemo(() => {
    const m = {};
    list.forEach((t) => { (m[t.dueDate] ||= []).push(t); });
    return m;
  }, [list]);
  const projectColor = (id) => projects.find((p) => p.id === id)?.color || '#888';

  const c = parseKey(cursor);
  let days = [];
  let title = '';
  if (view === 'month') {
    const first = toKey(new Date(c.getFullYear(), c.getMonth(), 1));
    const start = mondayOf(first);
    days = [...Array(42)].map((_, i) => addDays(start, i));
    title = c.toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });
  } else if (view === 'week') {
    const start = mondayOf(cursor);
    days = [...Array(7)].map((_, i) => addDays(start, i));
    title = `${fmtDate(days[0])} – ${fmtDate(days[6], { day: 'numeric', month: 'short', year: 'numeric' })}`;
  } else {
    days = [cursor];
    title = c.toLocaleDateString('en-IN', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  }
  const move = (n) => {
    if (view === 'month') setCursor(toKey(new Date(c.getFullYear(), c.getMonth() + n, 1)));
    else setCursor(addDays(cursor, view === 'week' ? 7 * n : n));
  };
  // HTML5 drag & drop: drop a task on another day to change its due date
  const drop = (e, day) => {
    e.preventDefault();
    setOver(null);
    const id = e.dataTransfer.getData('text/task');
    const t = tasks.find((x) => x.id === id);
    if (!t || t.dueDate === day) return;
    if (!canEdit(t)) return;
    const patch = { dueDate: day };
    if (t.startDate && t.startDate > day) patch.startDate = day;
    updateTask(id, patch, `Moved to ${fmtDate(day, { weekday: 'short', day: 'numeric', month: 'short' })}`).catch(() => {});
  };

  const chip = (t) => (
    <button key={t.id} className={cx('cal-chip', t.status === 'done' && 'done', isOverdue(t) && 'late')} style={{ '--c': projectColor(t.projectId) }}
      draggable={canEdit(t)} onDragStart={(e) => { e.dataTransfer.setData('text/task', t.id); e.dataTransfer.effectAllowed = 'move'; }}
      onClick={(e) => { e.stopPropagation(); openTask(t.id); }} title={`${t.title} · ${STATUS[t.status].label}`}>
      <i style={{ background: PRIORITY[t.priority].color }} />{t.title}
    </button>
  );

  return (
    <div className="page calendar-page">
      <div className="toolbar glass-soft">
        <button className="icon-btn" onClick={() => move(-1)} aria-label="Previous"><Icon name="left" /></button>
        <button className="btn ghost sm" onClick={() => setCursor(t0)}>Today</button>
        <button className="icon-btn" onClick={() => move(1)} aria-label="Next"><Icon name="right" /></button>
        <h2 className="cal-title">{title}</h2>
        <span className="grow" />
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Project"><option value="all">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.icon} {p.name}</option>)}</select>
        <label className="check-row"><input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} /> Only mine</label>
        <div className="seg">{['month', 'week', 'day'].map((v) => <button key={v} className={cx(view === v && 'on')} onClick={() => setView(v)}>{v[0].toUpperCase() + v.slice(1)}</button>)}</div>
      </div>

      {view !== 'day' ? (
        <div className={cx('cal-grid glass', view)}>
          {WEEKDAYS.map((w) => <div key={w} className="cal-wd">{w}</div>)}
          {days.map((d) => {
            const items = byDay[d] || [];
            const other = view === 'month' && parseKey(d).getMonth() !== c.getMonth();
            const max = view === 'month' ? 3 : 12;
            return (
              <div key={d} className={cx('cal-day', other && 'other', d === t0 && 'today', over === d && 'over', parseKey(d).getDay() % 6 === 0 && 'weekend')}
                onDragOver={(e) => { e.preventDefault(); setOver(d); }} onDragLeave={() => setOver((o) => (o === d ? null : o))} onDrop={(e) => drop(e, d)}
                onDoubleClick={() => newTask({ dueDate: d, startDate: d < t0 ? d : t0 })}>
                <span className="cal-num">{parseKey(d).getDate()}</span>
                <div className="cal-items">
                  {items.slice(0, max).map(chip)}
                  {items.length > max && <button className="cal-more" onClick={() => { setCursor(d); setView('day'); }}>+{items.length - max} more</button>}
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="card glass day-view" onDragOver={(e) => e.preventDefault()} onDrop={(e) => drop(e, cursor)}>
          {(byDay[cursor] || []).map((t) => (
            <div key={t.id} className="day-row" onClick={() => openTask(t.id)}>
              <i style={{ background: projectColor(t.projectId) }} />
              <span><b>{t.title}</b><small>{projects.find((p) => p.id === t.projectId)?.name}</small></span>
              <StatusBadge s={t.status} /><PriorityBadge p={t.priority} /><Avatar user={userById(t.assigneeId)} size={26} />
            </div>
          ))}
          {!(byDay[cursor] || []).length && <Empty icon="calendar" title="Nothing due this day" text="Double-click a day in Month or Week view to add a task."><button className="btn primary" onClick={() => newTask({ dueDate: cursor })}><Icon name="plus" size={16} /> Add task</button></Empty>}
        </div>
      )}
      <p className="muted small">Drag a task to another day to change its due date · double-click a day to add a task · colours show the project.</p>
    </div>
  );
}

export function TimelinePage({ params }) {
  const { projects, tasks, openTask, userById, updateTask, canEdit } = useApp();
  const [projectId, setProjectId] = useState(params.project || projects.find((p) => p.status === 'active')?.id || projects[0]?.id);
  const [zoom, setZoom] = useState(34); // px per day
  const [drag, setDrag] = useState(null);
  const scroller = useRef(null);
  const p = projects.find((x) => x.id === projectId);
  const pt = tasks.filter((t) => t.projectId === projectId && (t.startDate || t.dueDate)).sort((a, b) => ((a.startDate || a.dueDate) < (b.startDate || b.dueDate) ? -1 : 1));
  if (!p) return <Empty icon="timeline" title="No projects yet" />;
  const t0 = todayKey();
  const starts = [p.startDate, ...pt.map((t) => t.startDate || t.dueDate)].filter(Boolean).sort();
  const ends = [p.deadline, ...pt.map((t) => t.dueDate || t.startDate), ...(p.milestones || []).map((m) => m.due)].filter(Boolean).sort();
  const from = addDays(mondayOf(starts[0] || t0), -3);
  const to = addDays(ends[ends.length - 1] || addDays(t0, 30), 7);
  const total = Math.max(14, diffDays(to, from) + 1);
  const days = [...Array(total)].map((_, i) => addDays(from, i));
  const x = (k) => diffDays(k, from) * zoom;
  const ROW = 44;
  const rowIndex = Object.fromEntries(pt.map((t, i) => [t.id, i]));

  // drag a bar to move the task in time (keeps its length)
  const startDrag = (e, t) => {
    if (!canEdit(t)) return;
    e.preventDefault();
    const startX = e.clientX;
    const move = (ev) => setDrag({ id: t.id, dx: Math.round((ev.clientX - startX) / zoom) });
    const up = (ev) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      const dx = Math.round((ev.clientX - startX) / zoom);
      setDrag(null);
      if (!dx) return openTask(t.id);
      updateTask(t.id, { startDate: t.startDate ? addDays(t.startDate, dx) : null, dueDate: t.dueDate ? addDays(t.dueDate, dx) : null }, `Rescheduled by ${dx > 0 ? '+' : ''}${dx} day${Math.abs(dx) === 1 ? '' : 's'}`).catch(() => {});
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
  };

  return (
    <div className="page timeline-page">
      <div className="toolbar glass-soft">
        <select className="proj-select" value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Project">{projects.map((x) => <option key={x.id} value={x.id}>{x.icon} {x.name}</option>)}</select>
        <span className="muted small">{fmtDate(p.startDate, { day: 'numeric', month: 'short', year: 'numeric' })} → {p.deadline ? fmtDate(p.deadline, { day: 'numeric', month: 'short', year: 'numeric' }) : 'no deadline'}</span>
        <span className="grow" />
        <button className="btn ghost sm" onClick={() => { const el = scroller.current; if (el) el.scrollLeft = x(t0) - el.clientWidth / 3; }}>Today</button>
        <div className="seg">{[[18, 'Months'], [34, 'Weeks'], [60, 'Days']].map(([z, l]) => <button key={z} className={cx(zoom === z && 'on')} onClick={() => setZoom(z)}>{l}</button>)}</div>
      </div>
      {!pt.length ? <Empty icon="timeline" title="No dated tasks" text="Give tasks a start and due date to see them on the timeline." /> : (
        <div className="gantt glass">
          <div className="gantt-left">
            <div className="g-head">Task</div>
            {pt.map((t) => (
              <button key={t.id} className="g-name" style={{ height: ROW }} onClick={() => openTask(t.id)}>
                <i style={{ background: STATUS[t.status].color }} /><span>{t.title}</span><Avatar user={userById(t.assigneeId)} size={22} />
              </button>
            ))}
          </div>
          <div className="gantt-right" ref={scroller}>
            <div style={{ width: total * zoom, position: 'relative' }}>
              <div className="g-scale">
                {days.map((d) => {
                  const dt = parseKey(d);
                  const isMon = dt.getDay() === 1;
                  // a label like "30 Nov" needs about 48px; skip a Monday label that would overlap a nearby month-start label
                  const room = Math.ceil(48 / zoom);
                  const nearMonthStart = [...Array(2 * room - 1)].some((_, i) => i !== room - 1 && parseKey(addDays(d, i - room + 1)).getDate() === 1);
                  const show = zoom >= 50 || dt.getDate() === 1 || (isMon && !nearMonthStart);
                  return <span key={d} className={cx('g-day', d === t0 && 'today', dt.getDay() % 6 === 0 && 'weekend')} style={{ left: x(d), width: zoom }}>{show ? (zoom >= 50 ? `${WEEKDAYS[(dt.getDay() + 6) % 7].slice(0, 2)} ${dt.getDate()}` : fmtDate(d)) : ''}</span>;
                })}
              </div>
              <div className="g-body" style={{ height: pt.length * ROW }}>
                {days.map((d) => parseKey(d).getDay() % 6 === 0 && <span key={d} className="g-weekend" style={{ left: x(d), width: zoom }} />)}
                <span className="g-today" style={{ left: x(t0) + zoom / 2 }}><b>Today</b></span>
                {(p.milestones || []).filter((m) => m.due).sort((a, b) => a.due.localeCompare(b.due)).map((m, i, list) => {
                  // the name may only run until the next milestone's diamond; longer names end in "…" (full name on hover)
                  const next = list.slice(i + 1).find((n) => n.due > m.due);
                  const room = next ? x(next.due) - x(m.due) - 22 : null;
                  return (
                    <span key={m.id} className={`g-milestone ms-${m.status}`} style={{ left: x(m.due) + zoom / 2 }} title={`${m.title} · ${m.status}`}>
                      <i /> {(room === null || room >= 24) && <b style={room === null ? undefined : { maxWidth: room }}>{m.title}</b>}
                    </span>
                  );
                })}
                {p.deadline && <span className="g-deadline" style={{ left: x(p.deadline) + zoom }}><b>Deadline</b></span>}
                {/* dependency arrows */}
                <svg className="g-links" width={total * zoom} height={pt.length * ROW}>
                  <defs><marker id="arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="6" markerHeight="6" orient="auto"><path d="M0 0 10 5 0 10z" fill="currentColor" /></marker></defs>
                  {pt.flatMap((t) => (t.dependsOn || []).filter((d) => rowIndex[d] !== undefined).map((d) => {
                    const dep = pt[rowIndex[d]];
                    const x1 = x(dep.dueDate || dep.startDate) + zoom;
                    const y1 = rowIndex[d] * ROW + ROW / 2;
                    const x2 = x(t.startDate || t.dueDate);
                    const y2 = rowIndex[t.id] * ROW + ROW / 2;
                    return <path key={`${d}-${t.id}`} d={`M${x1} ${y1} C ${x1 + 24} ${y1}, ${x2 - 24} ${y2}, ${x2} ${y2}`} markerEnd="url(#arrow)" />;
                  }))}
                </svg>
                {pt.map((t, i) => {
                  const s = t.startDate || t.dueDate;
                  const e = t.dueDate || t.startDate;
                  const dx = drag?.id === t.id ? drag.dx : 0;
                  const sp = (t.subtasks || []).length ? (t.subtasks.filter((z) => z.done).length / t.subtasks.length) * 100 : t.status === 'done' ? 100 : 0;
                  return (
                    <div key={t.id} className={cx('g-bar', t.status === 'done' && 'done', isOverdue(t) && 'late', canEdit(t) && 'movable', drag?.id === t.id && 'dragging')}
                      style={{ left: x(s) + dx * zoom + 3, width: Math.max(zoom - 6, (diffDays(e, s) + 1) * zoom - 6), top: i * ROW + 8, '--c': STATUS[t.status].color }}
                      onPointerDown={(ev) => startDrag(ev, t)} title={`${t.title}\n${fmtDate(s)} → ${fmtDate(e)}`}>
                      <i className="g-fill" style={{ width: `${sp}%` }} />
                      <span>{t.title}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}
      <p className="muted small">Drag a bar to move a task in time · arrows show dependencies · diamonds are milestones.</p>
    </div>
  );
}
