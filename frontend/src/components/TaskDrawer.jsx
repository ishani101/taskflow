// Task details panel: edit everything, checklist, dependencies, comments (live), files, time tracking, history.
import { useEffect, useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import { AiButton } from './TaskForm.jsx';
import { Avatar, Bar, PriorityBadge, StatusBadge, confirmBox } from './ui.jsx';
import { useApp } from '../lib/store.jsx';
import { api, fileUrl, readAsDataURL } from '../lib/api.js';
import { PRIORITIES, PRIORITY, STATUS, STATUSES, bytes, clock, cx, dueLabel, duration, isOverdue, subtaskProgress, timeAgo } from '../lib/utils.js';

export default function TaskDrawer() {
  const app = useApp();
  const { openTaskId, openTask, tasks, me, users, userById, projectById, updateTask, deleteTask, subscribe, toast, canEdit, canManage, timer } = app;
  const task = tasks.find((t) => t.id === openTaskId);
  const [tab, setTab] = useState('comments');
  const [comments, setComments] = useState([]);
  const [activity, setActivity] = useState([]);
  const [files, setFiles] = useState([]);
  const [text, setText] = useState('');
  const [title, setTitle] = useState('');
  const [desc, setDesc] = useState('');
  const [newSub, setNewSub] = useState('');
  const [tick, setTick] = useState(0);

  useEffect(() => {
    if (!openTaskId) return undefined;
    setTab('comments');
    api.get(`/api/tasks/${openTaskId}/comments`).then(setComments).catch(() => setComments([]));
    api.get(`/api/activity?taskId=${openTaskId}`).then(setActivity).catch(() => setActivity([]));
    api.get(`/api/files?taskId=${openTaskId}`).then(setFiles).catch(() => setFiles([]));
    const off = subscribe((type, d) => {
      if (type === 'comment' && d.taskId === openTaskId) setComments((c) => (c.some((x) => x.id === d.id) ? c : [...c, d]));
      if (type === 'comment-removed' && d.taskId === openTaskId) setComments((c) => c.filter((x) => x.id !== d.id));
      if (type === 'activity' && d.taskId === openTaskId) setActivity((a) => [d, ...a]);
      if (type === 'file' && d.taskId === openTaskId) setFiles((f) => (f.some((x) => x.id === d.id) ? f : [d, ...f]));
      if (type === 'file-removed') setFiles((f) => f.filter((x) => x.id !== d.id));
    });
    const onKey = (e) => e.key === 'Escape' && !document.querySelector('.overlay') && openTask(null);
    window.addEventListener('keydown', onKey);
    return () => { off(); window.removeEventListener('keydown', onKey); };
  }, [openTaskId, subscribe, openTask]);

  useEffect(() => { if (task) { setTitle(task.title); setDesc(task.description || ''); } }, [task?.id, task?.title, task?.description]); // eslint-disable-line react-hooks/exhaustive-deps

  // running timer display
  const running = task?.runningTimer && task.runningTimer.userId === me.id ? task.runningTimer : null;
  useEffect(() => {
    if (!running) return undefined;
    const i = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(i);
  }, [running]);

  const project = task && projectById(task.projectId);
  const members = useMemo(() => (project ? users.filter((u) => [project.managerId, ...project.memberIds].includes(u.id) || u.role === 'admin') : []), [project, users]);
  if (!task || !project) return null;

  const editable = canEdit(task);
  const save = (patch, msg) => updateTask(task.id, patch, msg).catch(() => {});
  const sp = subtaskProgress(task);
  const deps = (task.dependsOn || []).map((d) => tasks.find((t) => t.id === d)).filter(Boolean);
  const blocked = deps.filter((d) => d.status !== 'done');
  const elapsed = running ? Math.floor((Date.now() - Date.parse(running.start)) / 1000) + tick * 0 : 0;

  const sendComment = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    try {
      const c = await api.post(`/api/tasks/${task.id}/comments`, { text });
      setComments((cs) => (cs.some((x) => x.id === c.id) ? cs : [...cs, c]));
      setText('');
    } catch (err) { toast(err.message, 'error'); }
  };
  const upload = async (list) => {
    for (const file of list) {
      try {
        const f = await api.post('/api/files', { projectId: task.projectId, taskId: task.id, name: file.name, data: await readAsDataURL(file) });
        setFiles((fs) => (fs.some((x) => x.id === f.id) ? fs : [f, ...fs]));
        toast(`Uploaded ${file.name}`, 'success');
      } catch (err) { toast(`${file.name}: ${err.message}`, 'error'); }
    }
  };

  return (
    <>
      <div className="drawer-scrim" onClick={() => openTask(null)} />
      <aside className="drawer glass" role="dialog" aria-label={task.title}>
        <header className="drawer-head">
          <span className="proj-chip" style={{ '--c': project.color }}>{project.icon} {project.key}-{task.id.replace(/\D/g, '').slice(-3) || '•'}</span>
          <StatusBadge s={task.status} />
          {task.recurring !== 'none' && task.recurring && <span className="badge soft"><Icon name="repeat" size={13} /> {task.recurring}</span>}
          <span className="grow" />
          <button className="icon-btn" title="Copy link" onClick={() => { navigator.clipboard?.writeText(`${location.origin}/#/task/${task.id}`); toast('Link copied', 'success'); }}><Icon name="link" size={17} /></button>
          {(canManage(project) || task.reporterId === me.id) && <button className="icon-btn danger" title="Delete task" onClick={async () => { if (await confirmBox('Delete this task?', `"${task.title}" and its comments will be removed.`, 'Delete')) deleteTask(task.id); }}><Icon name="trash" size={17} /></button>}
          <button className="icon-btn" onClick={() => openTask(null)} aria-label="Close"><Icon name="x" /></button>
        </header>

        <div className="drawer-body">
          <textarea className="title-edit" rows={1} value={title} disabled={!editable} onChange={(e) => setTitle(e.target.value)} onBlur={() => title.trim() && title !== task.title && save({ title: title.trim() })} onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), e.target.blur())} />
          {!editable && <p className="readonly-note"><Icon name="lock" size={14} /> View only: you can comment, but only the assignee, creator or a manager can edit.</p>}
          {blocked.length > 0 && <p className="blocked-note"><Icon name="alert" size={15} /> Blocked by {blocked.map((b) => `"${b.title}"`).join(', ')}</p>}

          <div className="status-steps">
            {STATUSES.map((s) => (
              <button key={s} disabled={!editable} className={cx('step', task.status === s && 'on')} style={{ '--c': STATUS[s].color }} onClick={() => save({ status: s })}>{STATUS[s].label}</button>
            ))}
          </div>

          <div className="props">
            <span>Assignee</span>
            <div className="select-with-avatar"><Avatar user={userById(task.assigneeId)} size={24} />
              <select disabled={!editable} value={task.assigneeId || ''} onChange={(e) => save({ assigneeId: e.target.value || null }, 'Assignee updated')}>
                <option value="">Unassigned</option>{members.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select></div>
            <span>Priority</span>
            <select disabled={!editable} value={task.priority} onChange={(e) => save({ priority: e.target.value })} style={{ color: PRIORITY[task.priority].color }}>
              {PRIORITIES.map((p) => <option key={p} value={p}>{PRIORITY[p].label}</option>)}
            </select>
            <span>Start</span><input type="date" disabled={!editable} value={task.startDate || ''} onChange={(e) => save({ startDate: e.target.value || null })} />
            <span>Due</span>
            <div className="due-cell"><input type="date" disabled={!editable} value={task.dueDate || ''} min={task.startDate || undefined} onChange={(e) => save({ dueDate: e.target.value || null })} />{task.dueDate && <small className={cx(isOverdue(task) && 'late')}>{dueLabel(task.dueDate)}</small>}</div>
            <span>Repeat</span>
            <select disabled={!editable} value={task.recurring || 'none'} onChange={(e) => save({ recurring: e.target.value }, 'Repeat updated')}>
              <option value="none">Does not repeat</option><option value="daily">Daily</option><option value="weekly">Weekly</option><option value="monthly">Monthly</option>
            </select>
            <span>Reminder</span>
            <label className="switch"><input type="checkbox" disabled={!editable} checked={!!task.reminder} onChange={(e) => save({ reminder: e.target.checked }, e.target.checked ? 'Reminder on' : 'Reminder off')} /><i /> {task.reminder ? 'On' : 'Off'}</label>
            <span>Reporter</span><span className="who"><Avatar user={userById(task.reporterId)} size={22} /> {userById(task.reporterId)?.name || '—'}</span>
          </div>

          <section className="d-sec">
            <h4>Description</h4>
            <textarea className="desc-edit" rows={4} value={desc} disabled={!editable} placeholder="Add more details…" onChange={(e) => setDesc(e.target.value)} onBlur={() => desc !== (task.description || '') && save({ description: desc }, 'Description saved')} />
            {editable && <div className="ai-row">
              <AiButton mode="describe" label="Write with AI" title={task.title} description={desc} projectId={task.projectId} onResult={(r) => { setDesc(r.text); save({ description: r.text }, 'Description written'); }} />
              <AiButton mode="subtasks" label="Suggest subtasks" title={task.title} description={desc} projectId={task.projectId} onResult={(r) => save({ subtasks: [...(task.subtasks || []), ...r.subtasks.map((s) => ({ title: s, done: false }))] }, 'Subtasks added')} />
            </div>}
          </section>

          <section className="d-sec">
            <h4>Checklist <small>{sp.done}/{sp.total}</small></h4>
            {sp.total > 0 && <Bar value={(sp.done / sp.total) * 100} color="var(--lime)" />}
            <ul className="checklist">
              {(task.subtasks || []).map((s) => (
                <li key={s.id} className={cx(s.done && 'done')}>
                  <label><input type="checkbox" disabled={!editable} checked={s.done} onChange={() => save({ subtasks: task.subtasks.map((x) => (x.id === s.id ? { ...x, done: !x.done } : x)) })} /><i className="box"><Icon name="check" size={12} stroke={3} /></i><span>{s.title}</span></label>
                  {editable && <button className="mini-x" onClick={() => save({ subtasks: task.subtasks.filter((x) => x.id !== s.id) })} aria-label="Remove">×</button>}
                </li>
              ))}
            </ul>
            {editable && <form className="inline-add" onSubmit={(e) => { e.preventDefault(); if (newSub.trim()) { save({ subtasks: [...(task.subtasks || []), { title: newSub.trim(), done: false }] }); setNewSub(''); } }}>
              <input value={newSub} onChange={(e) => setNewSub(e.target.value)} placeholder="Add an item…" /><button className="btn ghost sm">Add</button>
            </form>}
          </section>

          <section className="d-sec">
            <h4>Depends on</h4>
            {deps.length ? <ul className="deps">{deps.map((d) => <li key={d.id}><button className="link" onClick={() => openTask(d.id)}>{d.title}</button><StatusBadge s={d.status} />{editable && <button className="mini-x" onClick={() => save({ dependsOn: task.dependsOn.filter((x) => x !== d.id) })}>×</button>}</li>)}</ul> : <p className="muted small">No dependencies.</p>}
            {editable && <select value="" onChange={(e) => e.target.value && save({ dependsOn: [...(task.dependsOn || []), e.target.value] }, 'Dependency added')}>
              <option value="">+ Add a task that must be finished first…</option>
              {tasks.filter((t) => t.projectId === task.projectId && t.id !== task.id && !(task.dependsOn || []).includes(t.id)).map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
            </select>}
          </section>

          <section className="d-sec time-sec">
            <h4>Time tracking</h4>
            <div className="timer-row">
              <span className={cx('timer-clock', running && 'on')}>{running ? clock(elapsed) : duration(task.loggedSeconds || 0)}</span>
              <span className="muted small">{running ? 'running…' : `logged${task.estimateHours ? ` of ${task.estimateHours}h estimate` : ''}`}</span>
              <button className={cx('btn', running ? 'danger' : 'primary', 'sm')} onClick={() => timer(task.id, running ? 'stop' : 'start')}>
                <Icon name={running ? 'stop' : 'play'} size={15} /> {running ? 'Stop' : 'Start timer'}
              </button>
            </div>
            {task.estimateHours > 0 && <Bar value={((task.loggedSeconds || 0) / 3600 / task.estimateHours) * 100} color={(task.loggedSeconds || 0) / 3600 > task.estimateHours ? 'var(--danger)' : 'var(--accent)'} />}
          </section>

          <div className="tabs">
            {[['comments', `Comments (${comments.length})`], ['files', `Files (${files.length})`], ['history', 'History']].map(([k, l]) => <button key={k} className={cx(tab === k && 'on')} onClick={() => setTab(k)}>{l}</button>)}
          </div>
          {tab === 'comments' && (
            <section className="comments">
              {comments.map((c) => {
                const u = userById(c.userId);
                return (
                  <div key={c.id} className="comment">
                    <Avatar user={u} size={30} />
                    <div><p><b>{u?.name}</b> <small>{timeAgo(c.createdAt)}</small></p><p className="c-text">{c.text.split(/(@\w+)/g).map((part, i) => (part.startsWith('@') ? <mark key={i}>{part}</mark> : part))}</p></div>
                    {(c.userId === me.id || me.role === 'admin') && <button className="mini-x" onClick={() => api.del(`/api/comments/${c.id}`).then(() => setComments((cs) => cs.filter((x) => x.id !== c.id)))} aria-label="Delete comment">×</button>}
                  </div>
                );
              })}
              {!comments.length && <p className="muted small">No comments yet. Start the discussion, use @name to mention someone.</p>}
              <form className="comment-box" onSubmit={sendComment}>
                <Avatar user={me} size={30} />
                <input value={text} onChange={(e) => setText(e.target.value)} placeholder="Write a comment… (@name to mention)" maxLength={2000} />
                <button className="icon-btn send" aria-label="Send"><Icon name="send" size={17} /></button>
              </form>
            </section>
          )}
          {tab === 'files' && (
            <section>
              <label className="drop-zone" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload([...e.dataTransfer.files]); }}>
                <Icon name="upload" size={18} /> <span>Drop files or <u>browse</u></span>
                <input type="file" multiple hidden onChange={(e) => upload([...e.target.files])} />
              </label>
              <ul className="file-list">
                {files.map((f) => (
                  <li key={f.id}>
                    {f.mime.startsWith('image/') ? <img src={fileUrl(f.id, true)} alt="" /> : <span className="f-ic"><Icon name="file" size={18} /></span>}
                    <span className="f-name"><b>{f.name}</b><small>{bytes(f.size)} · {timeAgo(f.createdAt)}</small></span>
                    <a className="icon-btn" href={fileUrl(f.id)} download title="Download"><Icon name="download" size={16} /></a>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {tab === 'history' && (
            <ul className="history">
              {activity.map((a) => <li key={a.id}><Avatar user={userById(a.userId)} size={22} /><span><b>{userById(a.userId)?.name}</b> {a.text}</span><small>{timeAgo(a.createdAt)}</small></li>)}
              {!activity.length && <p className="muted small">No history yet.</p>}
            </ul>
          )}
        </div>
        <footer className="drawer-foot muted small">
          <PriorityBadge p={task.priority} /> Created {timeAgo(task.createdAt)}{task.completedAt ? ` · completed ${timeAgo(task.completedAt)}` : ''}
        </footer>
      </aside>
    </>
  );
}
