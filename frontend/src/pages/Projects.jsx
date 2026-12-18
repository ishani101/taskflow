import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import TaskCard from '../components/TaskCard.jsx';
import { AiButton } from '../components/TaskForm.jsx';
import { Avatar, AvatarStack, Bar, Empty, Modal, Ring, StatusBadge, confirmBox } from '../components/ui.jsx';
import { useApp } from '../lib/store.jsx';
import { api, fileUrl } from '../lib/api.js';
import { ROLE_LABEL, STATUS, STATUSES, bytes, cx, diffDays, dueLabel, fmtDate, isOverdue, money, progressOf, timeAgo, todayKey, addDays } from '../lib/utils.js';

const COLORS = ['#8b7bff', '#4cc9f0', '#c6ff3d', '#ff7aa2', '#ffb347', '#5eead4', '#f472b6', '#a78bfa'];
const ICONS = ['🚀', '🎨', '📱', '⚙️', '📣', '📦', '🛒', '🧪', '📊', '🌐', '🔐', '🎯'];

export function ProjectForm({ project, onClose }) {
  const { users, me, createProject, updateProject } = useApp();
  const [f, setF] = useState(() => project ? { ...project } : {
    name: '', description: '', color: COLORS[0], icon: '🚀', startDate: todayKey(), deadline: addDays(todayKey(), 30), budget: 0, status: 'active', memberIds: [], managerId: me.id,
    milestones: [{ id: 'm1', title: 'Planning', status: 'pending', due: '' }]
  });
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const toggleMember = (id) => set('memberIds', f.memberIds.includes(id) ? f.memberIds.filter((x) => x !== id) : [...f.memberIds, id]);
  const submit = async (e) => {
    e?.preventDefault();
    setBusy(true);
    try {
      const body = { ...f, budget: Number(f.budget) || 0, milestones: f.milestones.filter((m) => m.title.trim()) };
      const p = project ? await updateProject(project.id, body) : await createProject(body);
      onClose(p);
    } catch { /* toast shown */ } finally { setBusy(false); }
  };
  return (
    <Modal title={project ? 'Edit project' : 'Create a new project'} onClose={() => onClose()} wide footer={<>
      <button className="btn ghost" onClick={() => onClose()}>Cancel</button>
      <button className="btn primary" onClick={submit} disabled={busy}>{busy ? 'Saving…' : project ? 'Save changes' : 'Create project'}</button>
    </>}>
      <form className="task-form" onSubmit={submit}>
        <label className="field span2">Project name<input value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. Website Redesign" maxLength={80} /></label>
        <label className="field span2">Description<textarea rows={3} value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="What is this project about?" /></label>
        <div className="field">Icon<div className="icon-pick">{ICONS.map((i) => <button type="button" key={i} className={cx(f.icon === i && 'on')} onClick={() => set('icon', i)}>{i}</button>)}</div></div>
        <div className="field">Colour<div className="color-pick">{COLORS.map((c) => <button type="button" key={c} className={cx(f.color === c && 'on')} style={{ background: c }} onClick={() => set('color', c)} aria-label={c} />)}</div></div>
        <label className="field">Start date<input type="date" value={f.startDate || ''} onChange={(e) => set('startDate', e.target.value)} /></label>
        <label className="field">Deadline<input type="date" value={f.deadline || ''} min={f.startDate} onChange={(e) => set('deadline', e.target.value)} /></label>
        <label className="field">Budget (₹)<input type="number" min="0" step="1000" value={f.budget} onChange={(e) => set('budget', e.target.value)} /></label>
        <label className="field">Status<select value={f.status} onChange={(e) => set('status', e.target.value)}><option value="active">Active</option><option value="on-hold">On hold</option><option value="completed">Completed</option></select></label>
        {me.role === 'admin' && <label className="field">Project manager<select value={f.managerId} onChange={(e) => set('managerId', e.target.value)}>{users.filter((u) => u.role !== 'employee').map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></label>}
        <div className="field span2">Team members
          <div className="member-pick">
            {users.map((u) => <button type="button" key={u.id} className={cx('mp', f.memberIds.includes(u.id) && 'on')} onClick={() => toggleMember(u.id)}><Avatar user={u} size={26} /><span>{u.name}<small>{u.title || ROLE_LABEL[u.role]}</small></span><Icon name="check" size={14} /></button>)}
          </div>
        </div>
        <div className="field span2">Milestones
          {f.milestones.map((m, i) => (
            <div key={m.id} className="ms-row">
              <input value={m.title} placeholder="Milestone" onChange={(e) => set('milestones', f.milestones.map((x, k) => (k === i ? { ...x, title: e.target.value } : x)))} />
              <input type="date" value={m.due || ''} onChange={(e) => set('milestones', f.milestones.map((x, k) => (k === i ? { ...x, due: e.target.value } : x)))} />
              <select value={m.status} onChange={(e) => set('milestones', f.milestones.map((x, k) => (k === i ? { ...x, status: e.target.value } : x)))}><option value="pending">Pending</option><option value="progress">In progress</option><option value="completed">Completed</option></select>
              <button type="button" className="mini-x" onClick={() => set('milestones', f.milestones.filter((_, k) => k !== i))}>×</button>
            </div>
          ))}
          <button type="button" className="btn ghost sm" onClick={() => set('milestones', [...f.milestones, { id: `m${Date.now()}`, title: '', status: 'pending', due: '' }])}><Icon name="plus" size={14} /> Add milestone</button>
        </div>
      </form>
    </Modal>
  );
}

export default function Projects({ params }) {
  const { projects, tasks, me, userById } = useApp();
  const [form, setForm] = useState(params.new === '1');
  const [filter, setFilter] = useState('active');
  const [q, setQ] = useState('');
  const list = projects.filter((p) => (filter === 'all' || p.status === filter) && (!q || p.name.toLowerCase().includes(q.toLowerCase())));
  return (
    <div className="page">
      <div className="toolbar glass-soft">
        <div className="seg">{[['active', 'Active'], ['on-hold', 'On hold'], ['completed', 'Completed'], ['all', 'All']].map(([k, l]) => <button key={k} className={cx(filter === k && 'on')} onClick={() => setFilter(k)}>{l} <small>{k === 'all' ? projects.length : projects.filter((p) => p.status === k).length}</small></button>)}</div>
        <label className="mini-search"><Icon name="search" size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a project" /></label>
        <span className="grow" />
        {me.role !== 'employee' && <button className="btn primary" onClick={() => setForm(true)}><Icon name="plus" size={17} /> New project</button>}
      </div>
      {!list.length && <Empty icon="folder" title="No projects here" text={me.role === 'employee' ? 'When a manager adds you to a project it shows up here.' : 'Create your first project to start planning.'} />}
      <div className="project-grid">
        {list.map((p, i) => {
          const pt = tasks.filter((t) => t.projectId === p.id);
          const pr = progressOf(pt);
          const late = pt.filter(isOverdue).length;
          const daysLeft = p.deadline ? diffDays(p.deadline, todayKey()) : null;
          return (
            <a key={p.id} href={`#/projects/${p.id}`} className="project-card glass" style={{ '--c': p.color, '--i': i }}>
              <div className="pc-top">
                <span className="pc-icon">{p.icon}</span>
                <span className={`pc-status s-${p.status}`}>{p.status === 'on-hold' ? 'On hold' : p.status}</span>
              </div>
              <h3>{p.name}</h3>
              <p className="pc-desc">{p.description}</p>
              <div className="pc-progress"><span>Progress</span><b>{pr}%</b></div>
              <Bar value={pr} color={p.color} />
              <div className="pc-stats">
                <span><b>{pt.length}</b> tasks</span>
                <span><b>{pt.filter((t) => t.status === 'done').length}</b> done</span>
                <span className={cx(late && 'late')}><b>{late}</b> late</span>
              </div>
              <footer className="pc-foot">
                <AvatarStack ids={[p.managerId, ...p.memberIds]} max={5} size={26} />
                <span className={cx('pc-deadline', daysLeft !== null && daysLeft < 7 && p.status === 'active' && 'soon')}><Icon name="flag" size={13} />{p.deadline ? (p.status === 'completed' ? fmtDate(p.deadline) : daysLeft >= 0 ? `${daysLeft} days left` : `${-daysLeft} days over`) : 'No deadline'}</span>
              </footer>
              <span className="pc-manager">PM: {userById(p.managerId)?.name}</span>
            </a>
          );
        })}
      </div>
      {form && <ProjectForm onClose={(p) => { setForm(false); if (p) location.hash = `#/projects/${p.id}`; }} />}
    </div>
  );
}

export function ProjectDetails({ id }) {
  const { projects, tasks, users, userById, canManage, deleteProject, updateProject, newTask, me, subscribe } = useApp();
  const p = projects.find((x) => x.id === id);
  const [edit, setEdit] = useState(false);
  const [files, setFiles] = useState([]);
  const [feed, setFeed] = useState([]);
  const [summary, setSummary] = useState('');
  useEffect(() => {
    if (!p) return undefined;
    api.get(`/api/files?projectId=${id}`).then(setFiles).catch(() => {});
    api.get(`/api/activity?projectId=${id}&limit=20`).then(setFeed).catch(() => {});
    return subscribe((type, d) => {
      if (type === 'activity' && d.projectId === id) setFeed((f) => [d, ...f].slice(0, 20));
      if (type === 'file' && d.projectId === id) setFiles((f) => [d, ...f]);
    });
  }, [id, !!p, subscribe]); // eslint-disable-line react-hooks/exhaustive-deps
  const pt = useMemo(() => tasks.filter((t) => t.projectId === id), [tasks, id]);
  if (!p) return <Empty icon="folder" title="Project not found" text="It may have been deleted, or you are not a member."><a className="btn primary" href="#/projects">All projects</a></Empty>;
  const pr = progressOf(pt);
  const manage = canManage(p);
  const daysTotal = p.deadline && p.startDate ? Math.max(1, diffDays(p.deadline, p.startDate)) : null;
  const daysGone = daysTotal ? Math.min(daysTotal, Math.max(0, diffDays(todayKey(), p.startDate))) : 0;
  const timePct = daysTotal ? Math.round((daysGone / daysTotal) * 100) : 0;
  const msDone = (p.milestones || []).filter((m) => m.status === 'completed').length;
  const spentHours = Math.round(pt.reduce((s, t) => s + (t.loggedSeconds || 0), 0) / 360) / 10;

  return (
    <div className="page project-details" style={{ '--c': p.color }}>
      <section className="pd-hero glass">
        <div className="pd-title">
          <span className="pd-icon">{p.icon}</span>
          <div>
            <p className="crumb"><a href="#/projects">Projects</a> / {p.key}</p>
            <h2>{p.name}</h2>
            <p className="muted">{p.description}</p>
          </div>
        </div>
        <div className="pd-actions">
          <a className="btn ghost" href={`#/board?project=${p.id}`}><Icon name="board" size={16} /> Board</a>
          <a className="btn ghost" href={`#/timeline?project=${p.id}`}><Icon name="timeline" size={16} /> Timeline</a>
          <button className="btn primary" onClick={() => newTask({ projectId: p.id })}><Icon name="plus" size={16} /> Task</button>
          {manage && <button className="icon-btn" title="Edit project" onClick={() => setEdit(true)}><Icon name="edit" size={17} /></button>}
          {manage && <button className="icon-btn danger" title="Delete project" onClick={async () => { if (await confirmBox('Delete this project?', `${p.name}, its ${pt.length} tasks and comments will be deleted. This cannot be undone.`, 'Delete project')) { await deleteProject(p.id); location.hash = '#/projects'; } }}><Icon name="trash" size={17} /></button>}
        </div>
        <div className="pd-facts">
          <div><small>Manager</small><span className="who"><Avatar user={userById(p.managerId)} size={24} /> {userById(p.managerId)?.name}</span></div>
          <div><small>Start</small><b>{fmtDate(p.startDate, { day: 'numeric', month: 'short', year: 'numeric' })}</b></div>
          <div><small>Deadline</small><b>{p.deadline ? fmtDate(p.deadline, { day: 'numeric', month: 'short', year: 'numeric' }) : '—'}</b></div>
          <div><small>Budget</small><b>{money(p.budget)}</b></div>
          <div><small>Status</small><b className="cap">{p.status}</b></div>
          <div><small>Time logged</small><b>{spentHours} h</b></div>
        </div>
      </section>

      <section className="grid-3">
        <div className="card glass center-card">
          <Ring value={pr} size={150} stroke={14} color={p.color} sub="tasks done" />
          <div className="pd-time"><span>Time used</span><Bar value={timePct} color={timePct > pr + 15 ? 'var(--danger)' : 'var(--accent)'} /><small>{timePct}% of the schedule · {pr}% of the work</small></div>
        </div>
        <div className="card glass">
          <div className="card-head"><h3>Tasks</h3></div>
          <div className="pd-counts">
            <div><b>{pt.length}</b><span>Total</span></div>
            <div><b>{pt.filter((t) => t.status === 'done').length}</b><span>Completed</span></div>
            <div><b>{pt.filter((t) => t.status !== 'done').length}</b><span>Pending</span></div>
            <div className="late"><b>{pt.filter(isOverdue).length}</b><span>Overdue</span></div>
          </div>
          <ul className="status-bars">
            {STATUSES.map((s) => { const n = pt.filter((t) => t.status === s).length; return <li key={s}><span>{STATUS[s].label}</span><Bar value={pt.length ? (n / pt.length) * 100 : 0} color={STATUS[s].color} /><b>{n}</b></li>; })}
          </ul>
        </div>
        <div className="card glass">
          <div className="card-head"><h3>Milestones</h3><small className="muted">{msDone}/{(p.milestones || []).length}</small></div>
          <ol className="milestones">
            {(p.milestones || []).map((m, i) => (
              <li key={m.id} className={`ms-${m.status}`}>
                <button className="ms-dot" disabled={!manage} title={manage ? 'Click to change status' : ''} onClick={() => {
                  const next = { pending: 'progress', progress: 'completed', completed: 'pending' }[m.status];
                  updateProject(p.id, { milestones: p.milestones.map((x) => (x.id === m.id ? { ...x, status: next } : x)) }, `Milestone: ${next}`);
                }}>{m.status === 'completed' ? <Icon name="check" size={13} stroke={3} /> : i + 1}</button>
                <span><b>{m.title}</b><small>{m.status === 'completed' ? 'Completed' : m.status === 'progress' ? 'In progress' : 'Pending'}{m.due ? ` · ${fmtDate(m.due)}` : ''}</small></span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section className="grid-2b">
        <div className="card glass">
          <div className="card-head"><h3>Open work</h3><a className="link" href={`#/board?project=${p.id}`}>Open board</a></div>
          <div className="pd-tasks">
            {pt.filter((t) => t.status !== 'done').sort((a, b) => STATUSES.indexOf(b.status) - STATUSES.indexOf(a.status)).slice(0, 6).map((t) => <TaskCard key={t.id} task={t} />)}
            {!pt.some((t) => t.status !== 'done') && <p className="muted small">Everything is done 🎉</p>}
          </div>
        </div>
        <div className="col-stack">
          <div className="card glass">
            <div className="card-head"><h3>Team</h3>{manage && <a className="link" href="#/team">Invite</a>}</div>
            <ul className="team-mini">
              {[p.managerId, ...p.memberIds.filter((x) => x !== p.managerId)].map(userById).filter(Boolean).map((u) => (
                <li key={u.id}><Avatar user={u} size={32} showOnline /><span><b>{u.name}</b><small>{u.id === p.managerId ? 'Project Manager' : u.title || ROLE_LABEL[u.role]}</small></span><em>{pt.filter((t) => t.assigneeId === u.id && t.status !== 'done').length} open</em></li>
              ))}
            </ul>
          </div>
          <div className="card glass">
            <div className="card-head"><h3>Files</h3><a className="link" href={`#/files?project=${p.id}`}>All files</a></div>
            <ul className="file-list compact">
              {files.slice(0, 5).map((f) => <li key={f.id}>{f.mime.startsWith('image/') ? <img src={fileUrl(f.id, true)} alt="" /> : <span className="f-ic"><Icon name="file" size={16} /></span>}<span className="f-name"><b>{f.name}</b><small>{bytes(f.size)} · {timeAgo(f.createdAt)}</small></span><a className="icon-btn" href={fileUrl(f.id)} download><Icon name="download" size={15} /></a></li>)}
              {!files.length && <p className="muted small">No files yet.</p>}
            </ul>
          </div>
        </div>
      </section>

      <section className="grid-2b">
        <div className="card glass">
          <div className="card-head"><h3>Activity history</h3></div>
          <ul className="feed">{feed.slice(0, 10).map((a) => <li key={a.id} className="feed-item"><Avatar user={userById(a.userId)} size={26} /><span><b>{userById(a.userId)?.name.split(' ')[0]}</b> {a.text}<small>{timeAgo(a.createdAt)}</small></span></li>)}</ul>
        </div>
        <div className="card glass ai-summary">
          <div className="card-head"><h3><Icon name="sparkle" size={16} /> AI project summary</h3><AiButton mode="summary" label={summary ? 'Refresh' : 'Summarise'} title="" description="" projectId={p.id} onResult={(r) => setSummary(r.text)} /></div>
          {summary ? <pre className="summary-text">{summary}</pre> : <p className="muted small">Progress, risks and the next three actions for {p.name}.</p>}
        </div>
      </section>
      {edit && <ProjectForm project={p} onClose={() => setEdit(false)} />}
    </div>
  );
}
