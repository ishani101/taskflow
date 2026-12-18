// "+ New task" form: all fields from the plan (project, assignee, priority, status, dates, tags,
// subtasks, dependencies, recurring, reminder, attachments) plus the AI assistant.
import { useMemo, useState } from 'react';
import Icon from './Icon.jsx';
import { Avatar, Modal } from './ui.jsx';
import { useApp } from '../lib/store.jsx';
import { api, readAsDataURL } from '../lib/api.js';
import { PRIORITIES, PRIORITY, STATUS, STATUSES, addDays, cx, todayKey } from '../lib/utils.js';

export function AiButton({ mode, title, description, projectId, onResult, label }) {
  const [busy, setBusy] = useState(false);
  const { toast } = useApp();
  return (
    <button type="button" className="btn ai" disabled={busy} onClick={async () => {
      if (mode !== 'summary' && !title.trim()) return toast('Write a task title first', 'error');
      setBusy(true);
      try { onResult(await api.post('/api/ai/assist', { mode, title, description, projectId })); } catch (e) { toast(e.message, 'error'); } finally { setBusy(false); }
    }}>
      <Icon name="sparkle" size={16} className={busy ? 'spin' : ''} /> {busy ? 'Thinking…' : label}
    </button>
  );
}

export default function TaskForm({ defaults = {}, onClose }) {
  const { projects, me, users, tasks, createTask, toast, canManage } = useApp();
  const usable = projects.filter((p) => p.status !== 'completed');
  const [f, setF] = useState({
    title: '', description: '', projectId: defaults.projectId || usable[0]?.id || '', assigneeId: defaults.assigneeId ?? me.id,
    priority: 'medium', status: defaults.status || 'todo', startDate: defaults.startDate || todayKey(), dueDate: defaults.dueDate || addDays(todayKey(), 3),
    tags: [], subtasks: [], dependsOn: [], recurring: 'none', reminder: false, estimateHours: 0
  });
  const [tagInput, setTagInput] = useState('');
  const [subInput, setSubInput] = useState('');
  const [files, setFiles] = useState([]);
  const [busy, setBusy] = useState(false);
  const set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const project = projects.find((p) => p.id === f.projectId);
  const members = useMemo(() => (project ? users.filter((u) => [project.managerId, ...project.memberIds].includes(u.id) || u.role === 'admin') : []), [project, users]);
  const projectTasks = tasks.filter((t) => t.projectId === f.projectId);

  if (!usable.length) {
    return (
      <Modal title="New task" onClose={onClose}>
        <p className="muted">There is no active project yet. {me.role !== 'employee' ? 'Create a project first.' : 'Ask a project manager to add you to a project.'}</p>
        {me.role !== 'employee' && <a className="btn primary" href="#/projects?new=1" onClick={onClose}>Create a project</a>}
      </Modal>
    );
  }

  const addTag = () => {
    const t = tagInput.trim().toLowerCase().replace(/^#/, '');
    if (t && !f.tags.includes(t) && f.tags.length < 8) set('tags', [...f.tags, t]);
    setTagInput('');
  };
  const addSub = (title) => {
    const t = (title ?? subInput).trim();
    if (t) set('subtasks', [...f.subtasks, { id: Math.random().toString(36).slice(2, 9), title: t, done: false }]);
    setSubInput('');
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!f.title.trim()) return toast('Please give the task a title', 'error');
    setBusy(true);
    try {
      const t = await createTask({ ...f, assigneeId: f.assigneeId || null });
      for (const file of files) {
        await api.post('/api/files', { projectId: t.projectId, taskId: t.id, name: file.name, data: await readAsDataURL(file) }).catch((err) => toast(`${file.name}: ${err.message}`, 'error'));
      }
      onClose();
    } catch { /* toast already shown */ } finally { setBusy(false); }
  };

  return (
    <Modal title="Create new task" onClose={onClose} wide footer={<>
      <span className="muted small">{project && !canManage(project) && f.assigneeId !== me.id ? 'Tip: you can always edit tasks you create.' : ''}</span>
      <button className="btn ghost" onClick={onClose}>Cancel</button>
      <button className="btn primary" onClick={submit} disabled={busy}><Icon name="plus" size={17} />{busy ? 'Creating…' : 'Create task'}</button>
    </>}>
      <form className="task-form" onSubmit={submit}>
        <label className="field span2">Task title
          <input value={f.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Build the pricing page" maxLength={140} autoFocus />
        </label>
        <label className="field span2">Description
          <textarea rows={4} value={f.description} onChange={(e) => set('description', e.target.value)} placeholder="What needs to be done? Add links, notes and acceptance criteria." />
        </label>
        <div className="ai-row span2">
          <AiButton mode="describe" label="Write description" title={f.title} description={f.description} projectId={f.projectId} onResult={(r) => set('description', r.text)} />
          <AiButton mode="subtasks" label="Split into subtasks" title={f.title} description={f.description} projectId={f.projectId} onResult={(r) => set('subtasks', [...f.subtasks, ...r.subtasks.map((s) => ({ id: Math.random().toString(36).slice(2, 9), title: s, done: false }))])} />
          <span className="muted small">AI project assistant</span>
        </div>
        <label className="field">Project
          <select value={f.projectId} onChange={(e) => { set('projectId', e.target.value); set('dependsOn', []); }}>
            {usable.map((p) => <option key={p.id} value={p.id}>{p.icon} {p.name}</option>)}
          </select>
        </label>
        <label className="field">Assigned to
          <div className="select-with-avatar">
            <Avatar user={users.find((u) => u.id === f.assigneeId)} size={24} />
            <select value={f.assigneeId || ''} onChange={(e) => set('assigneeId', e.target.value)}>
              <option value="">Unassigned</option>
              {members.map((u) => <option key={u.id} value={u.id}>{u.name}{u.id === me.id ? ' (me)' : ''}</option>)}
            </select>
          </div>
        </label>
        <div className="field">Priority
          <div className="chips">
            {PRIORITIES.map((p) => <button type="button" key={p} className={cx('chip', f.priority === p && 'on')} style={{ '--c': PRIORITY[p].color }} onClick={() => set('priority', p)}>{PRIORITY[p].label}</button>)}
          </div>
        </div>
        <label className="field">Status
          <select value={f.status} onChange={(e) => set('status', e.target.value)}>
            {STATUSES.map((s) => <option key={s} value={s}>{STATUS[s].label}</option>)}
          </select>
        </label>
        <label className="field">Start date<input type="date" value={f.startDate} onChange={(e) => set('startDate', e.target.value)} /></label>
        <label className="field">Due date<input type="date" value={f.dueDate} min={f.startDate} onChange={(e) => set('dueDate', e.target.value)} /></label>
        <div className="field span2">Tags
          <div className="tag-input">
            {f.tags.map((t) => <span key={t} className="tag removable">#{t}<button type="button" onClick={() => set('tags', f.tags.filter((x) => x !== t))} aria-label={`Remove ${t}`}>×</button></span>)}
            <input value={tagInput} onChange={(e) => setTagInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); addTag(); } }} onBlur={addTag} placeholder={f.tags.length ? '' : 'design, development, bug… (Enter)'} />
          </div>
          <div className="quick-tags">{['design', 'development', 'bug', 'backend', 'frontend', 'testing'].filter((t) => !f.tags.includes(t)).map((t) => <button type="button" key={t} onClick={() => set('tags', [...f.tags, t])}>+ {t}</button>)}</div>
        </div>
        <div className="field span2">Subtasks / checklist
          <ul className="sub-list">
            {f.subtasks.map((s) => <li key={s.id}><Icon name="check" size={14} /><span>{s.title}</span><button type="button" onClick={() => set('subtasks', f.subtasks.filter((x) => x.id !== s.id))} aria-label="Remove">×</button></li>)}
          </ul>
          <div className="inline-add"><input value={subInput} onChange={(e) => setSubInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addSub(); } }} placeholder="Add a subtask and press Enter" /><button type="button" className="btn ghost sm" onClick={() => addSub()}>Add</button></div>
        </div>
        <label className="field">Depends on (finish first)
          <select multiple size={3} value={f.dependsOn} onChange={(e) => set('dependsOn', [...e.target.selectedOptions].map((o) => o.value))}>
            {projectTasks.filter((t) => t.status !== 'done').map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}
          </select>
          <small className="muted">Ctrl/Cmd + click to pick several</small>
        </label>
        <div className="field">
          Repeat &amp; reminder
          <select value={f.recurring} onChange={(e) => set('recurring', e.target.value)}>
            <option value="none">Does not repeat</option><option value="daily">Every day</option><option value="weekly">Every week</option><option value="monthly">Every month</option>
          </select>
          <label className="check-row"><input type="checkbox" checked={f.reminder} onChange={(e) => set('reminder', e.target.checked)} /> Remind the assignee before the due date</label>
          <label className="check-row">Estimate <input type="number" min="0" max="999" className="tiny" value={f.estimateHours || ''} onChange={(e) => set('estimateHours', Number(e.target.value))} /> hours</label>
        </div>
        <div className="field span2">Attachments
          <label className="drop-zone" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); setFiles([...files, ...e.dataTransfer.files]); }}>
            <Icon name="paperclip" size={18} /> <span>Drop files here or <u>browse</u> (images, PDF, Office, max 5 MB)</span>
            <input type="file" multiple hidden onChange={(e) => setFiles([...files, ...e.target.files])} />
          </label>
          {files.length > 0 && <ul className="sub-list">{files.map((file, i) => <li key={i}><Icon name="file" size={14} /><span>{file.name}</span><button type="button" onClick={() => setFiles(files.filter((_, k) => k !== i))}>×</button></li>)}</ul>}
        </div>
      </form>
    </Modal>
  );
}
