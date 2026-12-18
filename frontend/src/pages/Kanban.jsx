// Kanban board with pointer-based drag & drop (mouse, pen and touch).
// While dragging: a floating copy follows the pointer and tilts, a placeholder shows where it lands,
// other cards slide out of the way, and the board scrolls near the edges. On drop the task is saved
// (status + position) and every teammate sees the move live.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import TaskCard from '../components/TaskCard.jsx';
import { Avatar, Empty } from '../components/ui.jsx';
import { useApp } from '../lib/store.jsx';
import { PRIORITIES, PRIORITY, STATUS, STATUSES, byOrder, cx, orderBetween } from '../lib/utils.js';

export default function Kanban({ params }) {
  const { projects, tasks, users, me, moveTask, newTask, canEdit, userById, toast } = useApp();
  const active = projects.filter((p) => p.status !== 'completed');
  const [projectId, setProjectId] = useState(params.project || localStorage.getItem('tf.board') || active[0]?.id || 'all');
  const [who, setWho] = useState('');
  const [prio, setPrio] = useState('');
  const [q, setQ] = useState('');
  const [drag, setDrag] = useState(null); // { id, status, index, x, y, w, h, offX, offY }
  const boardRef = useRef(null);
  const positions = useRef(new Map());

  useEffect(() => { if (params.project) setProjectId(params.project); }, [params.project]);
  useEffect(() => { try { localStorage.setItem('tf.board', projectId); } catch { /* ignore */ } }, [projectId]);

  const project = projects.find((p) => p.id === projectId);
  const visible = useMemo(() => tasks.filter((t) => (projectId === 'all' ? projects.some((p) => p.id === t.projectId && p.status !== 'completed') : t.projectId === projectId)
    && (!who || (who === 'none' ? !t.assigneeId : t.assigneeId === who)) && (!prio || t.priority === prio)
    && (!q || `${t.title} ${(t.tags || []).join(' ')}`.toLowerCase().includes(q.toLowerCase()))), [tasks, projectId, projects, who, prio, q]);
  const columns = useMemo(() => Object.fromEntries(STATUSES.map((s) => [s, visible.filter((t) => t.status === s).sort(byOrder)])), [visible]);
  const people = project ? users.filter((u) => [project.managerId, ...project.memberIds].includes(u.id)) : users;

  // ---------- FLIP: cards glide to their new place when the list changes ----------
  useLayoutEffect(() => {
    const board = boardRef.current;
    if (!board) return;
    const next = new Map();
    board.querySelectorAll('[data-task-id]').forEach((el) => {
      // layout position without transforms (so a running animation never feeds into the next one)
      let x = -board.scrollLeft, y = 0, n = el;
      while (n) { x += n.offsetLeft; y += n.offsetTop; n = n.offsetParent; }
      const r = { left: x, top: y };
      next.set(el.dataset.taskId, r);
      const prev = positions.current.get(el.dataset.taskId);
      if (prev && !el.classList.contains('dragging') && (Math.abs(prev.top - r.top) > 2 || Math.abs(prev.left - r.left) > 2)) {
        el.getAnimations().forEach((an) => an.id === 'flip' && an.cancel());
        const anim = el.animate([{ transform: `translate(${prev.left - r.left}px, ${prev.top - r.top}px)` }, { transform: 'none' }], { duration: 260, easing: 'cubic-bezier(.2,.8,.2,1)' });
        anim.id = 'flip';
      }
    });
    positions.current = next;
  });

  // ---------- drag & drop ----------
  const startDrag = (e, task) => {
    if (e.button !== undefined && e.button !== 0) return;
    if (!canEdit(task)) return;
    const el = e.currentTarget;
    const rect = el.getBoundingClientRect();
    const start = { x: e.clientX, y: e.clientY };
    let started = false;
    const move = (ev) => {
      if (!started) {
        if (Math.hypot(ev.clientX - start.x, ev.clientY - start.y) < 6) return; // a small move is still a click
        started = true;
        el.setPointerCapture?.(ev.pointerId);
        document.body.classList.add('is-dragging');
      }
      ev.preventDefault();
      const target = dropTarget(ev.clientX, ev.clientY, task.id);
      setDrag({ id: task.id, x: ev.clientX, y: ev.clientY, w: rect.width, h: rect.height, offX: start.x - rect.left, offY: start.y - rect.top, vx: ev.movementX || 0, ...(target || { status: task.status, index: null }) });
      autoScroll(ev.clientX);
    };
    const up = (ev) => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      document.body.classList.remove('is-dragging');
      if (!started) return;
      // swallow the click that follows a drag
      const stop = (ce) => { ce.stopPropagation(); ce.preventDefault(); };
      el.addEventListener('click', stop, { capture: true, once: true });
      setTimeout(() => el.removeEventListener('click', stop, { capture: true }), 50);
      const target = dropTarget(ev.clientX, ev.clientY, task.id);
      setDrag(null);
      if (ev.type === 'pointercancel' || !target) return;
      const list = columns[target.status].filter((t) => t.id !== task.id);
      const before = list[target.index - 1];
      const after = list[target.index];
      const order = orderBetween(before?.order, after?.order);
      if (target.status === task.status && order === task.order) return;
      const blocker = target.status === 'done' && (task.dependsOn || []).map((d) => tasks.find((t) => t.id === d)).find((d) => d && d.status !== 'done');
      if (blocker) return toast(`"${task.title}" is blocked: finish "${blocker.title}" first`, 'error');
      moveTask(task.id, target.status, order);
      if (target.status !== task.status) toast(`Moved to ${STATUS[target.status].label}`, 'success');
    };
    window.addEventListener('pointermove', move, { passive: false });
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
  };

  /** which column and position is under the pointer */
  function dropTarget(x, y, dragId) {
    const cols = boardRef.current?.querySelectorAll('[data-col]') || [];
    for (const col of cols) {
      const r = col.getBoundingClientRect();
      if (x < r.left || x > r.right) continue;
      const cards = [...col.querySelectorAll('[data-task-id]')].filter((c) => c.dataset.taskId !== dragId);
      let index = cards.length;
      for (let i = 0; i < cards.length; i++) {
        const cr = cards[i].getBoundingClientRect();
        if (y < cr.top + cr.height / 2) { index = i; break; }
      }
      return { status: col.dataset.col, index };
    }
    return null;
  }
  function autoScroll(x) {
    const b = boardRef.current;
    if (!b) return;
    const r = b.getBoundingClientRect();
    if (x > r.right - 70) b.scrollLeft += 14;
    else if (x < r.left + 70) b.scrollLeft -= 14;
  }

  // keyboard: move the focused card with Alt + ← / →
  const onKey = (e, task) => {
    if (!e.altKey || !['ArrowLeft', 'ArrowRight'].includes(e.key) || !canEdit(task)) return;
    e.preventDefault();
    const i = STATUSES.indexOf(task.status) + (e.key === 'ArrowRight' ? 1 : -1);
    if (i < 0 || i >= STATUSES.length) return;
    const list = columns[STATUSES[i]];
    moveTask(task.id, STATUSES[i], orderBetween(list[list.length - 1]?.order, null));
  };

  if (!active.length) return <Empty icon="board" title="No active projects" text="Create a project first, then plan its work here." />;
  const dragTask = drag && tasks.find((t) => t.id === drag.id);

  return (
    <div className="page kanban-page">
      <div className="toolbar glass-soft">
        <select className="proj-select" value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Project">
          <option value="all">All active projects</option>
          {active.map((p) => <option key={p.id} value={p.id}>{p.icon} {p.name}</option>)}
        </select>
        <label className="mini-search"><Icon name="search" size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Filter cards" /></label>
        <div className="people-filter">
          {people.slice(0, 7).map((u) => (
            <button key={u.id} className={cx('pf', who === u.id && 'on')} onClick={() => setWho(who === u.id ? '' : u.id)} title={u.name}><Avatar user={u} size={30} /></button>
          ))}
          <button className={cx('pf text', who === me.id && 'on')} onClick={() => setWho(who === me.id ? '' : me.id)}>Only mine</button>
        </div>
        <select value={prio} onChange={(e) => setPrio(e.target.value)} aria-label="Priority filter">
          <option value="">All priorities</option>{PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY[p].label}</option>)}
        </select>
        {(who || prio || q) && <button className="link" onClick={() => { setWho(''); setPrio(''); setQ(''); }}>Clear</button>}
        <span className="grow" />
        <span className="muted small hint-dnd"><Icon name="grip" size={14} /> Drag cards between columns · Alt + ←/→</span>
      </div>

      <div className="board" ref={boardRef}>
        {STATUSES.map((s, ci) => {
          const list = columns[s];
          const showPh = drag && drag.status === s;
          const items = list.filter((t) => t.id !== drag?.id);
          const doneCount = list.length;
          return (
            <section key={s} className={cx('column glass-soft', showPh && 'over')} data-col={s} style={{ '--c': STATUS[s].color, '--i': ci }}>
              <header className="col-head">
                <i className="col-dot" />
                <h3>{STATUS[s].label}</h3>
                <span className="col-count">{doneCount}</span>
                <span className="grow" />
                <button className="icon-btn sm" title={`Add to ${STATUS[s].label}`} onClick={() => newTask({ status: s, projectId: projectId === 'all' ? undefined : projectId })}><Icon name="plus" size={16} /></button>
              </header>
              <p className="col-hint">{STATUS[s].hint}</p>
              <div className="col-body">
                {items.map((t, i) => (
                  <div key={t.id} className="card-slot">
                    {showPh && drag.index === i && <div className="placeholder" style={{ height: drag.h }} />}
                    <TaskCard task={t} showProject={projectId === 'all'} locked={!canEdit(t)} dragProps={{ onPointerDown: (e) => startDrag(e, t), onKeyDown: (e) => onKey(e, t) }} />
                  </div>
                ))}
                {showPh && (drag.index === null || drag.index >= items.length) && <div className="placeholder" style={{ height: drag.h }} />}
                {!items.length && !showPh && <div className="col-empty"><Icon name={s === 'done' ? 'checkCircle' : 'layers'} size={22} /><span>{s === 'done' ? 'Finished work lands here' : 'Drop a card here'}</span></div>}
              </div>
            </section>
          );
        })}
      </div>

      {drag && dragTask && (
        <div className="drag-ghost" style={{ width: drag.w, transform: `translate(${drag.x - drag.offX}px, ${drag.y - drag.offY}px) rotate(${Math.max(-6, Math.min(6, drag.vx * 0.6))}deg)` }}>
          <TaskCard task={dragTask} dragging showProject={projectId === 'all'} />
        </div>
      )}
      {project && <p className="muted small board-foot">Project manager: <Avatar user={userById(project.managerId)} size={18} /> {userById(project.managerId)?.name} · Cards with a 🔒 can only be moved by their assignee, creator or a manager.</p>}
    </div>
  );
}
