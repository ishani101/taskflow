// Team members (roles, workload, invites) and Messages (live team chat).
import { useEffect, useRef, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { Avatar, Bar, Empty, Modal } from '../components/ui.jsx';
import { useApp } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { ROLE_LABEL, cx, isOverdue, timeAgo } from '../lib/utils.js';

function InviteModal({ onClose }) {
  const { projects, me, canManage, toast } = useApp();
  const mine = projects.filter((p) => canManage(p) && p.status !== 'completed');
  const [f, setF] = useState({ email: '', role: 'employee', projectId: mine[0]?.id || '' });
  const [result, setResult] = useState(null);
  const send = async () => {
    try {
      const r = await api.post('/api/invites', f);
      if (r.added) { toast(`${r.user.name} was added to the project`, 'success'); onClose(); return; }
      setResult(r);
    } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <Modal title="Invite to the team" onClose={onClose} footer={!result && <><button className="btn ghost" onClick={onClose}>Cancel</button><button className="btn primary" onClick={send}><Icon name="link" size={16} /> Create invite link</button></>}>
      {result ? (
        <div className="invite-result">
          <p>Send this link to {result.email || 'your teammate'}. It works once and expires in 7 days.</p>
          <div className="copy-row"><input readOnly value={result.link} onFocus={(e) => e.target.select()} /><button className="btn primary" onClick={() => { navigator.clipboard?.writeText(result.link); toast('Invite link copied', 'success'); }}><Icon name="link" size={15} /> Copy</button></div>
          <p className="muted small">When they sign up with it they join {projects.find((p) => p.id === result.projectId)?.name || 'TaskFlow'} as {ROLE_LABEL[result.role]}.</p>
        </div>
      ) : (
        <div className="task-form">
          <label className="field span2">Email (optional)<input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="teammate@company.com" /></label>
          <label className="field">Project<select value={f.projectId} onChange={(e) => setF({ ...f, projectId: e.target.value })}><option value="">No project</option>{mine.map((p) => <option key={p.id} value={p.id}>{p.icon} {p.name}</option>)}</select></label>
          <label className="field">Role<select value={f.role} disabled={me.role !== 'admin'} onChange={(e) => setF({ ...f, role: e.target.value })}><option value="employee">Employee</option><option value="manager">Project Manager</option><option value="admin">Admin</option></select></label>
          <p className="muted small span2">If the email already has an account, they are added to the project right away.</p>
        </div>
      )}
    </Modal>
  );
}

export function TeamPage() {
  const { users, tasks, projects, me, online, toast, refreshUsers } = useApp();
  const [invite, setInvite] = useState(false);
  const [q, setQ] = useState('');
  const [role, setRole] = useState('');
  const list = users.filter((u) => (!role || u.role === role) && (!q || `${u.name} ${u.title} ${u.email}`.toLowerCase().includes(q.toLowerCase())));
  const load = (u) => tasks.filter((t) => t.assigneeId === u.id && t.status !== 'done');
  const maxLoad = Math.max(1, ...users.map((u) => load(u).length));
  const changeRole = async (u, r) => {
    try { await api.put(`/api/users/${u.id}`, { role: r }); await refreshUsers(); toast(`${u.name} is now ${ROLE_LABEL[r]}`, 'success'); } catch (e) { toast(e.message, 'error'); }
  };
  return (
    <div className="page">
      <div className="toolbar glass-soft">
        <label className="mini-search"><Icon name="search" size={15} /><input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find people" /></label>
        <div className="seg">{[['', 'All'], ['admin', 'Admins'], ['manager', 'Managers'], ['employee', 'Employees']].map(([k, l]) => <button key={k} className={cx(role === k && 'on')} onClick={() => setRole(k)}>{l}</button>)}</div>
        <span className="grow" />
        <span className="muted small"><i className="dot-online" /> {online.size} online now</span>
        {me.role !== 'employee' && <button className="btn primary" onClick={() => setInvite(true)}><Icon name="plus" size={16} /> Invite</button>}
      </div>
      <div className="team-grid">
        {list.map((u, i) => {
          const open = load(u);
          const done = tasks.filter((t) => t.assigneeId === u.id && t.status === 'done').length;
          const late = open.filter(isOverdue).length;
          const pct = (open.length / maxLoad) * 100;
          const level = pct > 80 ? 'Overloaded' : pct > 50 ? 'Busy' : open.length ? 'Balanced' : 'Free';
          return (
            <div key={u.id} className="member glass" style={{ '--c': u.color, '--i': i }}>
              <div className="m-cover" />
              <Avatar user={u} size={68} showOnline />
              <h3>{u.name}{u.id === me.id && <small> (you)</small>}</h3>
              <p className="muted">{u.title || '—'}</p>
              <span className={`role-badge r-${u.role}`}><Icon name={u.role === 'admin' ? 'shield' : u.role === 'manager' ? 'flag' : 'user'} size={13} /> {ROLE_LABEL[u.role]}</span>
              <div className="m-stats"><span><b>{open.length}</b>open</span><span><b>{done}</b>done</span><span className={cx(late && 'late')}><b>{late}</b>late</span></div>
              <div className="m-load"><span>Workload <b className={`lv-${level.toLowerCase()}`}>{level}</b></span><Bar value={pct} color={pct > 80 ? 'var(--danger)' : pct > 50 ? 'var(--amber)' : 'var(--lime)'} /></div>
              <p className="m-projects">{projects.filter((p) => p.managerId === u.id || p.memberIds.includes(u.id)).map((p) => <span key={p.id} title={p.name}>{p.icon}</span>)}</p>
              <p className="muted small">{online.has(u.id) ? '🟢 Online' : u.lastSeen ? `Last seen ${timeAgo(u.lastSeen)}` : 'Not active yet'}</p>
              {me.role === 'admin' && u.id !== me.id && (
                <select className="role-select" value={u.role} onChange={(e) => changeRole(u, e.target.value)} aria-label={`Role of ${u.name}`}>
                  <option value="employee">Employee</option><option value="manager">Project Manager</option><option value="admin">Admin</option>
                </select>
              )}
              <a className="m-mail" href={`mailto:${u.email}`}><Icon name="mail" size={14} /> {u.email}</a>
            </div>
          );
        })}
      </div>
      <div className="card glass roles-card">
        <h3>Roles &amp; permissions</h3>
        <div className="roles-table">
          <div><b><Icon name="shield" size={15} /> Admin</b><span>Manages everything: all projects, people and roles</span></div>
          <div><b><Icon name="flag" size={15} /> Project Manager</b><span>Creates projects, invites the team, manages every task in their projects</span></div>
          <div><b><Icon name="user" size={15} /> Employee</b><span>Works on assigned tasks: moves them, comments, uploads files, tracks time</span></div>
        </div>
      </div>
      {invite && <InviteModal onClose={() => setInvite(false)} />}
    </div>
  );
}

export function MessagesPage({ params }) {
  const { projects, me, userById, subscribe, toast, online } = useApp();
  const channels = [{ id: 'general', name: 'general', icon: '#', color: 'var(--accent)' }, ...projects.map((p) => ({ id: p.id, name: p.name, icon: p.icon, color: p.color }))];
  const [ch, setCh] = useState(params.c || 'general');
  const [msgs, setMsgs] = useState([]);
  const [text, setText] = useState('');
  const [typing, setTyping] = useState({});
  const [unread, setUnread] = useState({});
  const listRef = useRef(null);
  const lastTyping = useRef(0);
  useEffect(() => { if (params.c) setCh(params.c); }, [params.c]);
  useEffect(() => {
    setMsgs([]);
    api.get(`/api/messages?channel=${ch}`).then(setMsgs).catch((e) => toast(e.message, 'error'));
    setUnread((u) => ({ ...u, [ch]: 0 }));
  }, [ch, toast]);
  useEffect(() => subscribe((type, d) => {
    if (type === 'message') {
      if (d.channel === ch) setMsgs((m) => (m.some((x) => x.id === d.id) ? m : [...m, d]));
      else setUnread((u) => ({ ...u, [d.channel]: (u[d.channel] || 0) + 1 }));
      setTyping((t) => ({ ...t, [d.userId]: 0 }));
    }
    if (type === 'typing' && d.channel === ch && d.userId !== me.id) setTyping((t) => ({ ...t, [d.userId]: Date.now() }));
  }), [subscribe, ch, me.id]);
  useEffect(() => { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' }); }, [msgs.length, ch]);
  const [, force] = useState(0);
  useEffect(() => { const i = setInterval(() => force((x) => x + 1), 1500); return () => clearInterval(i); }, []);
  const typers = Object.entries(typing).filter(([, at]) => Date.now() - at < 3000).map(([id]) => userById(id)?.name.split(' ')[0]).filter(Boolean);

  const send = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    const body = text;
    setText('');
    try {
      const m = await api.post('/api/messages', { channel: ch, text: body });
      setMsgs((l) => (l.some((x) => x.id === m.id) ? l : [...l, m]));
    } catch (err) { toast(err.message, 'error'); setText(body); }
  };
  const onType = (v) => {
    setText(v);
    if (Date.now() - lastTyping.current > 2000) { lastTyping.current = Date.now(); api.post('/api/typing', { channel: ch }).catch(() => {}); }
  };
  const current = channels.find((c) => c.id === ch) || channels[0];
  const members = ch === 'general' ? null : projects.find((p) => p.id === ch);

  return (
    <div className="page chat-page">
      <aside className="chat-channels glass">
        <p className="side-title">Channels</p>
        {channels.map((c) => (
          <button key={c.id} className={cx('chan', ch === c.id && 'on')} onClick={() => setCh(c.id)}>
            <span className="chan-ic" style={{ '--c': c.color }}>{c.icon}</span><span className="chan-name">{c.name}</span>
            {unread[c.id] > 0 && <span className="nav-badge">{unread[c.id]}</span>}
          </button>
        ))}
        <p className="side-title">Online</p>
        <div className="online-list">{[...online].map((id) => userById(id)).filter(Boolean).map((u) => <Avatar key={u.id} user={u} size={30} showOnline />)}</div>
      </aside>
      <section className="chat-main glass">
        <header className="chat-head">
          <span className="chan-ic big" style={{ '--c': current.color }}>{current.icon}</span>
          <div><h3>{current.name}</h3><small className="muted">{members ? `${members.memberIds.length + 1} members · project channel` : 'Everyone in the company'}</small></div>
        </header>
        <div className="chat-list" ref={listRef}>
          {!msgs.length && <Empty icon="chat" title="No messages yet" text="Say hi 👋 Messages appear for everyone instantly." />}
          {msgs.map((m, i) => {
            const u = userById(m.userId);
            const prev = msgs[i - 1];
            const grouped = prev && prev.userId === m.userId && Date.parse(m.createdAt) - Date.parse(prev.createdAt) < 5 * 60000;
            const mine = m.userId === me.id;
            return (
              <div key={m.id} className={cx('msg', mine && 'mine', grouped && 'grouped')}>
                {!grouped ? <Avatar user={u} size={34} /> : <span className="msg-gap" />}
                <div className="bubble-wrap">
                  {!grouped && <p className="msg-meta"><b>{mine ? 'You' : u?.name}</b> <small>{timeAgo(m.createdAt)}</small></p>}
                  <p className="bubble">{m.text.split(/(@\w+)/g).map((part, k) => (part.startsWith('@') ? <mark key={k}>{part}</mark> : part))}</p>
                </div>
              </div>
            );
          })}
        </div>
        <p className="typing">{typers.length ? `${typers.join(', ')} ${typers.length > 1 ? 'are' : 'is'} typing…` : ''}</p>
        <form className="chat-input" onSubmit={send}>
          <input value={text} onChange={(e) => onType(e.target.value)} placeholder={`Message ${ch === 'general' ? '#general' : current.name}… (@name to mention)`} maxLength={2000} />
          <button className="btn primary" aria-label="Send"><Icon name="send" size={17} /></button>
        </form>
      </section>
    </div>
  );
}
