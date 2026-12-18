// Files, Reports & analytics, Notifications, Settings.
import { useEffect, useMemo, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { Area, Bars, Donut } from '../components/Charts.jsx';
import { Avatar, Bar, Empty, confirmBox } from '../components/ui.jsx';
import { useApp } from '../lib/store.jsx';
import { api, fileUrl, getToken, readAsDataURL, squareImage } from '../lib/api.js';
import { PRIORITY, ROLE_LABEL, STATUS, STATUSES, bytes, cx, download, parseKey, timeAgo } from '../lib/utils.js';

// ---------------------------------------------------------------- Files
export function FilesPage({ params }) {
  const { projects, userById, me, canManage, toast, subscribe, tasks } = useApp();
  const [files, setFiles] = useState([]);
  const [projectId, setProjectId] = useState(params.project || '');
  const [view, setView] = useState('grid');
  const [kind, setKind] = useState('');
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(0);
  const [preview, setPreview] = useState(null);
  useEffect(() => {
    api.get(`/api/files${projectId ? `?projectId=${projectId}` : ''}`).then(setFiles).catch(() => {});
    return subscribe((type, d) => {
      if (type === 'file' && (!projectId || d.projectId === projectId)) setFiles((f) => (f.some((x) => x.id === d.id) ? f : [d, ...f]));
      if (type === 'file-removed') setFiles((f) => f.filter((x) => x.id !== d.id));
    });
  }, [projectId, subscribe]);
  const target = projectId || projects.find((p) => p.status !== 'completed')?.id;
  const upload = async (list) => {
    if (!target) return toast('Create a project first', 'error');
    for (const file of list) {
      setBusy((b) => b + 1);
      try {
        const f = await api.post('/api/files', { projectId: target, name: file.name, data: await readAsDataURL(file) });
        setFiles((fs) => (fs.some((x) => x.id === f.id) ? fs : [f, ...fs]));
        toast(`Uploaded ${file.name}`, 'success');
      } catch (e) { toast(`${file.name}: ${e.message}`, 'error'); } finally { setBusy((b) => b - 1); }
    }
  };
  const kindOf = (m) => (m.startsWith('image/') ? 'image' : m === 'application/pdf' ? 'pdf' : /sheet|excel|csv/.test(m) ? 'sheet' : /word|text|json/.test(m) ? 'doc' : 'other');
  const shown = files.filter((f) => !kind || kindOf(f.mime) === kind);
  const totalSize = files.reduce((s, f) => s + f.size, 0);
  const remove = async (f) => {
    if (!(await confirmBox('Delete this file?', f.name, 'Delete'))) return;
    try { await api.del(`/api/files/${f.id}`); setFiles((l) => l.filter((x) => x.id !== f.id)); toast('File deleted', 'success'); } catch (e) { toast(e.message, 'error'); }
  };
  const icons = { image: 'camera', pdf: 'file', sheet: 'chart', doc: 'list', other: 'paperclip' };
  return (
    <div className="page files-page" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={(e) => e.currentTarget === e.target && setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); upload([...e.dataTransfer.files]); }}>
      <div className="toolbar glass-soft">
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Project"><option value="">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.icon} {p.name}</option>)}</select>
        <div className="seg">{[['', 'All'], ['image', 'Images'], ['pdf', 'PDF'], ['doc', 'Docs'], ['sheet', 'Sheets']].map(([k, l]) => <button key={k} className={cx(kind === k && 'on')} onClick={() => setKind(k)}>{l}</button>)}</div>
        <span className="muted small">{files.length} files · {bytes(totalSize)}</span>
        <span className="grow" />
        <div className="seg">{[['grid', 'board'], ['list', 'list']].map(([k, ic]) => <button key={k} className={cx(view === k && 'on')} onClick={() => setView(k)} aria-label={k}><Icon name={ic} size={15} /></button>)}</div>
        <label className="btn primary"><Icon name="upload" size={16} /> Upload<input type="file" multiple hidden onChange={(e) => upload([...e.target.files])} /></label>
      </div>
      <label className={cx('drop-big glass-soft', over && 'over')}>
        <Icon name="upload" size={26} /><b>{busy ? `Uploading ${busy} file${busy > 1 ? 's' : ''}…` : 'Drop files anywhere on this page'}</b>
        <small>to {projects.find((p) => p.id === target)?.name || 'a project'} · images, PDF, Word, Excel, PowerPoint, text, CSV, ZIP · max 5 MB</small>
        <input type="file" multiple hidden onChange={(e) => upload([...e.target.files])} />
      </label>
      {!shown.length ? <Empty icon="file" title="No files here" text="Upload documents so the whole team can find them." /> : (
        <div className={cx('file-' + view)}>
          {shown.map((f, i) => {
            const p = projects.find((x) => x.id === f.projectId);
            const t = f.taskId && tasks.find((x) => x.id === f.taskId);
            const k = kindOf(f.mime);
            const canDelete = f.uploaderId === me.id || canManage(p);
            return (
              <div key={f.id} className="file-card glass" style={{ '--i': i, '--c': p?.color }}>
                <button className={`fc-thumb k-${k}`} onClick={() => (k === 'image' ? setPreview(f) : download(fileUrl(f.id), f.name))} title={k === 'image' ? 'Preview' : 'Download'}>
                  {k === 'image' ? <img src={fileUrl(f.id, true)} alt={f.name} loading="lazy" /> : <><Icon name={icons[k]} size={30} /><span className="ext">{f.name.split('.').pop().toUpperCase()}</span></>}
                </button>
                <div className="fc-info">
                  <b title={f.name}>{f.name}</b>
                  <small>{bytes(f.size)} · {timeAgo(f.createdAt)}</small>
                  <small className="fc-where"><i style={{ background: p?.color }} />{p?.name}{t ? ` · ${t.title}` : ''}</small>
                </div>
                <div className="fc-actions">
                  <Avatar user={userById(f.uploaderId)} size={22} />
                  <a className="icon-btn sm" href={fileUrl(f.id)} download title="Download"><Icon name="download" size={15} /></a>
                  {canDelete && <button className="icon-btn sm danger" onClick={() => remove(f)} title="Delete"><Icon name="trash" size={15} /></button>}
                </div>
              </div>
            );
          })}
        </div>
      )}
      {preview && <div className="overlay" onClick={() => setPreview(null)}><figure className="img-preview"><img src={fileUrl(preview.id, true)} alt={preview.name} /><figcaption>{preview.name}</figcaption></figure></div>}
    </div>
  );
}

// ---------------------------------------------------------------- Reports
export function ReportsPage() {
  const { projects, userById } = useApp();
  const [projectId, setProjectId] = useState('');
  const [r, setR] = useState(null);
  const [days, setDays] = useState(30);
  useEffect(() => { setR(null); api.get(`/api/reports${projectId ? `?projectId=${projectId}` : ''}`).then(setR).catch(() => {}); }, [projectId]);
  const trend = useMemo(() => (r ? r.trend.slice(-days) : []), [r, days]);
  if (!r) return <div className="page"><div className="skeleton-card" /></div>;
  const done = r.byStatus.done;
  const rate = r.total ? Math.round((done / r.total) * 100) : 0;
  const exportCsv = () => download(`/api/reports/export.csv?${projectId ? `projectId=${projectId}&` : ''}token=${encodeURIComponent(getToken())}`);
  return (
    <div className="page reports-page">
      <div className="toolbar glass-soft no-print">
        <select value={projectId} onChange={(e) => setProjectId(e.target.value)} aria-label="Project"><option value="">All projects</option>{projects.map((p) => <option key={p.id} value={p.id}>{p.icon} {p.name}</option>)}</select>
        <div className="seg">{[7, 14, 30].map((d) => <button key={d} className={cx(days === d && 'on')} onClick={() => setDays(d)}>{d} days</button>)}</div>
        <span className="grow" />
        <button className="btn ghost" onClick={exportCsv}><Icon name="download" size={16} /> Export CSV</button>
        <button className="btn primary" onClick={() => window.print()}><Icon name="printer" size={16} /> Export PDF</button>
      </div>
      <div className="print-title"><h2>TaskFlow report · {projectId ? projects.find((p) => p.id === projectId)?.name : 'All projects'}</h2><p>Generated {new Date(r.generatedAt).toLocaleString('en-IN')}</p></div>
      <section className="kpis">
        {[['Total tasks', r.total, 'layers'], ['Completed', done, 'checkCircle'], ['Completion rate', `${rate}%`, 'target'], ['Hours logged', r.hoursLogged, 'clock'], ['Overdue', r.projects.reduce((s, p) => s + p.overdue, 0), 'alert']].map(([l, v, ic], i) => (
          <div key={l} className="kpi glass" style={{ '--i': i }}><Icon name={ic} size={18} /><b>{v}</b><span>{l}</span></div>
        ))}
      </section>
      <section className="grid-2">
        <div className="card glass span-2x">
          <div className="card-head"><h3>Completed vs created</h3></div>
          <Area labels={trend.map((d) => parseKey(d.date).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }))} series={[{ name: 'Completed', color: '#c6ff3d', values: trend.map((d) => d.completed) }, { name: 'Created', color: '#8b7bff', values: trend.map((d) => d.created) }]} />
        </div>
        <div className="card glass">
          <div className="card-head"><h3>Tasks by status</h3></div>
          <Donut parts={STATUSES.map((s) => ({ label: STATUS[s].label, value: r.byStatus[s], color: STATUS[s].color }))} />
        </div>
      </section>
      <section className="grid-2">
        <div className="card glass span-2x">
          <div className="card-head"><h3>Employee performance</h3></div>
          <div className="table-wrap">
            <table className="perf">
              <thead><tr><th>Person</th><th>Assigned</th><th>Done</th><th>Open</th><th>Overdue</th><th>On time</th><th>Hours</th></tr></thead>
              <tbody>
                {r.people.sort((a, b) => b.done - a.done).map((p) => (
                  <tr key={p.userId}>
                    <td><span className="who"><Avatar user={userById(p.userId)} size={26} /> <span><b>{p.name}</b><small>{ROLE_LABEL[p.role]}</small></span></span></td>
                    <td>{p.assigned}</td><td><b>{p.done}</b></td><td>{p.open}</td><td className={cx(p.overdue && 'late')}>{p.overdue}</td>
                    <td>{p.onTimeRate === null ? '—' : <span className="mini-bar"><Bar value={p.onTimeRate} color={p.onTimeRate > 75 ? 'var(--lime)' : 'var(--amber)'} />{p.onTimeRate}%</span>}</td>
                    <td>{p.hours}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <div className="card glass">
          <div className="card-head"><h3>Open work by priority</h3></div>
          <Bars labels={['Urgent', 'High', 'Medium', 'Low']} series={[{ name: 'Open', color: 'var(--accent)', values: ['urgent', 'high', 'medium', 'low'].map((p) => r.byPriority[p]) }]} height={200} />
          <div className="prio-legend">{['urgent', 'high', 'medium', 'low'].map((p) => <span key={p}><i style={{ background: PRIORITY[p].color }} />{PRIORITY[p].label} {r.byPriority[p]}</span>)}</div>
        </div>
      </section>
      <section className="card glass">
        <div className="card-head"><h3>Project progress</h3></div>
        <ul className="proj-progress">
          {r.projects.map((p) => { const pr = p.total ? Math.round((p.done / p.total) * 100) : 0; const pp = projects.find((x) => x.id === p.id); return (
            <li key={p.id}><span className="pp-name"><i style={{ background: pp?.color }} />{pp?.icon} {p.name}<small className="cap">{p.status}</small></span><Bar value={pr} color={pp?.color} /><b>{pr}%</b><small>{p.done}/{p.total} done{p.overdue ? ` · ${p.overdue} late` : ''}</small></li>
          ); })}
        </ul>
      </section>
    </div>
  );
}

// ---------------------------------------------------------------- Notifications
const N_ICON = { assigned: 'user', comment: 'comment', mention: 'chat', deadline: 'clock', status: 'checkCircle', team: 'users' };
export function NotificationsPage() {
  const { setUnread, userById, subscribe } = useApp();
  const [list, setList] = useState(null);
  const [filter, setFilter] = useState('all');
  useEffect(() => {
    api.get('/api/notifications').then(setList).catch(() => setList([]));
    return subscribe((type, n) => type === 'notification' && setList((l) => [n, ...(l || [])]));
  }, [subscribe]);
  const mark = async (ids) => { const r = await api.post('/api/notifications/read', ids ? { ids } : {}); setUnread(r.unread); setList((l) => l.map((n) => (!ids || ids.includes(n.id) ? { ...n, read: true } : n))); };
  if (!list) return <div className="page"><div className="skeleton-card" /></div>;
  const shown = list.filter((n) => filter === 'all' || (filter === 'unread' ? !n.read : n.type === filter));
  const groups = {};
  shown.forEach((n) => {
    const d = new Date(n.createdAt);
    const k = d.toDateString() === new Date().toDateString() ? 'Today' : d.toDateString() === new Date(Date.now() - 86400000).toDateString() ? 'Yesterday' : 'Earlier';
    (groups[k] ||= []).push(n);
  });
  return (
    <div className="page notif-page">
      <div className="toolbar glass-soft">
        <div className="seg">{[['all', 'All'], ['unread', `Unread ${list.filter((n) => !n.read).length}`], ['assigned', 'Assigned'], ['mention', 'Mentions'], ['deadline', 'Deadlines'], ['comment', 'Comments']].map(([k, l]) => <button key={k} className={cx(filter === k && 'on')} onClick={() => setFilter(k)}>{l}</button>)}</div>
        <span className="grow" />
        <button className="btn ghost sm" onClick={() => mark()}><Icon name="check" size={15} /> Mark all read</button>
        <button className="btn ghost sm" onClick={async () => { await api.del('/api/notifications'); setList((l) => l.filter((n) => !n.read)); }}><Icon name="trash" size={15} /> Clear read</button>
      </div>
      {!shown.length && <Empty icon="bell" title="Nothing here" text="You'll be notified when tasks are assigned, deadlines come close or someone comments or mentions you." />}
      {['Today', 'Yesterday', 'Earlier'].filter((g) => groups[g]).map((g) => [g, groups[g]]).map(([g, items]) => (
        <section key={g} className="notif-group">
          <h4>{g}</h4>
          {items.map((n, i) => (
            <a key={n.id} href={n.link || '#/notifications'} className={cx('notif glass', !n.read && 'unread')} style={{ '--i': i }} onClick={() => !n.read && mark([n.id])}>
              <span className={`n-ic t-${n.type}`}><Icon name={N_ICON[n.type] || 'bell'} size={17} /></span>
              <span className="n-text"><b>{n.title}</b><small>{n.body}</small></span>
              {n.actorId && <Avatar user={userById(n.actorId)} size={26} />}
              <small className="n-time">{timeAgo(n.createdAt)}</small>
              {!n.read && <i className="unread-dot" />}
            </a>
          ))}
        </section>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------- Settings
const ACCENTS = [['lavender', '#8b7bff'], ['blue', '#4c8dff'], ['lime', '#b6f23a'], ['pink', '#ff6fae']];
const N_TYPES = [['assigned', 'A task is assigned to me'], ['comment', 'Comments on my tasks'], ['mention', 'Someone @mentions me'], ['deadline', 'Deadline reminders'], ['status', 'Status changes (done / review)'], ['team', 'Team & project changes']];
export function SettingsPage({ theme, setTheme, accent, setAccent }) {
  const { me, setMe, notifyPrefs, setNotifyPrefs, toast, logout, loginWith } = useApp();
  const [name, setName] = useState(me.name);
  const [title, setTitle] = useState(me.title || '');
  const [pw, setPw] = useState({ current: '', password: '', confirm: '' });
  const saveProfile = async (e) => {
    e.preventDefault();
    try { const r = await api.put('/api/auth/me', { name, title }); setMe(r.user); toast('Profile saved', 'success'); } catch (err) { toast(err.message, 'error'); }
  };
  const avatar = async (file) => {
    try { const r = await api.post('/api/auth/avatar', { image: await squareImage(file) }); setMe(r.user); toast('Profile picture updated', 'success'); } catch (err) { toast(err.message, 'error'); }
  };
  const changePw = async (e) => {
    e.preventDefault();
    if (pw.password !== pw.confirm) return toast('The new passwords do not match', 'error');
    try { const r = await api.put('/api/auth/password', { current: pw.current, password: pw.password }); await loginWith(r); setPw({ current: '', password: '', confirm: '' }); toast('Password changed. Other devices were logged out.', 'success'); } catch (err) { toast(err.message, 'error'); }
  };
  const togglePref = async (k) => {
    const next = { ...notifyPrefs, [k]: notifyPrefs[k] === false };
    setNotifyPrefs(next);
    try { await api.put('/api/auth/me', { notifyPrefs: next }); } catch (err) { toast(err.message, 'error'); }
  };
  const strength = [/.{8,}/, /[A-Z]/, /\d/, /[^A-Za-z0-9]/].filter((r) => r.test(pw.password)).length;
  return (
    <div className="page settings-page">
      <section className="card glass">
        <h3><Icon name="user" size={17} /> Profile</h3>
        <div className="profile-row">
          <label className="avatar-edit" title="Change picture">
            <Avatar user={me} size={92} />
            <span className="cam"><Icon name="camera" size={16} /></span>
            <input type="file" accept="image/*" hidden onChange={(e) => e.target.files[0] && avatar(e.target.files[0])} />
          </label>
          <form className="task-form grow" onSubmit={saveProfile}>
            <label className="field">Full name<input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} /></label>
            <label className="field">Job title<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Frontend Developer" maxLength={60} /></label>
            <label className="field">Email<input value={me.email} disabled /></label>
            <label className="field">Role<input value={ROLE_LABEL[me.role]} disabled /></label>
            <div className="span2 row-end">{me.avatar && <button type="button" className="btn ghost" onClick={async () => { const r = await api.del('/api/auth/avatar'); setMe(r.user); }}>Remove picture</button>}<button className="btn primary">Save profile</button></div>
          </form>
        </div>
      </section>
      <div className="grid-2c">
        <section className="card glass">
          <h3><Icon name="sun" size={17} /> Appearance</h3>
          <div className="theme-pick">
            {[['dark', 'Dark', 'moon'], ['light', 'Light', 'sun']].map(([k, l, ic]) => <button key={k} className={cx('theme-card', k, theme === k && 'on')} onClick={() => setTheme(k)}><span className="tc-preview"><i /><i /><i /></span><Icon name={ic} size={15} /> {l}</button>)}
          </div>
          <p className="muted small">Accent colour</p>
          <div className="color-pick">{ACCENTS.map(([k, c]) => <button key={k} className={cx(accent === k && 'on')} style={{ background: c }} onClick={() => setAccent(k)} aria-label={k} title={k} />)}</div>
        </section>
        <section className="card glass">
          <h3><Icon name="lock" size={17} /> Security</h3>
          <form className="pw-form" onSubmit={changePw}>
            <label className="field">Current password<input type="password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} autoComplete="current-password" /></label>
            <label className="field">New password<input type="password" value={pw.password} onChange={(e) => setPw({ ...pw, password: e.target.value })} autoComplete="new-password" /></label>
            <div className="pw-meter"><span className={`s${strength}`}><i /><i /><i /><i /></span><small>{['Too short', 'Weak', 'Okay', 'Good', 'Strong'][strength]}</small></div>
            <label className="field">Confirm new password<input type="password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} autoComplete="new-password" /></label>
            <button className="btn primary" disabled={!pw.current || pw.password.length < 8}>Change password</button>
          </form>
          <p className="muted small">Passwords are stored as salted scrypt hashes. Changing it logs out your other devices.</p>
        </section>
      </div>
      <section className="card glass">
        <h3><Icon name="bell" size={17} /> Notifications</h3>
        <div className="pref-list">
          {N_TYPES.map(([k, l]) => <label key={k} className="switch row"><input type="checkbox" checked={notifyPrefs[k] !== false} onChange={() => togglePref(k)} /><i /> {l}</label>)}
        </div>
      </section>
      <section className="card glass danger-zone">
        <h3><Icon name="logout" size={17} /> Session</h3>
        <p className="muted">Logged in as <b>{me.email}</b>.</p>
        <button className="btn danger" onClick={logout}><Icon name="logout" size={16} /> Log out</button>
      </section>
    </div>
  );
}
