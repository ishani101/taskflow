// Login, sign-up (with invite links), forgot password and reset password.
import { useEffect, useState } from 'react';
import Icon from '../components/Icon.jsx';
import { useApp } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { ROLE_LABEL, cx } from '../lib/utils.js';

const DEMO = [['isha@taskflow.dev', 'Admin'], ['rohan@taskflow.dev', 'Project Manager'], ['priya@taskflow.dev', 'Employee']];

function Shell({ children, title, sub }) {
  return (
    <div className="auth">
      <div className="auth-bg"><i /><i /><i /><span className="auth-grid" /></div>
      <section className="auth-art">
        <div className="brand big"><span className="brand-mark"><svg viewBox="0 0 32 32" width="26" height="26"><path d="M6 9h20M6 16h13M6 23h7" stroke="currentColor" strokeWidth="3.4" strokeLinecap="round" /><circle cx="24" cy="23" r="4" fill="var(--lime)" /></svg></span><b>TaskFlow</b></div>
        <h2>Plan it. Move it. <em>Ship it.</em></h2>
        <p>Projects, a drag-and-drop board, calendar, timeline, team chat and reports — all updating live for the whole team.</p>
        <div className="float-cards" aria-hidden="true">
          <div className="fc fc1 glass"><span className="badge prio" style={{ '--c': '#ff5d7a' }}><i />Urgent</span><b>Fix checkout bug</b><span className="pbar"><i style={{ width: '70%' }} /></span></div>
          <div className="fc fc2 glass"><span className="badge status" style={{ '--c': '#b6f23a' }}>Done</span><b>Homepage hero ✨</b><small>Priya · 2 min ago</small></div>
          <div className="fc fc3 glass"><Icon name="chart" size={18} /><b>87%</b><small>on time this week</small></div>
        </div>
      </section>
      <section className="auth-card glass">
        <h1>{title}</h1>
        {sub && <p className="muted">{sub}</p>}
        {children}
      </section>
    </div>
  );
}

function PasswordInput({ value, onChange, placeholder = 'Password', autoComplete = 'current-password' }) {
  const [show, setShow] = useState(false);
  return (
    <div className="pw-input">
      <Icon name="lock" size={16} />
      <input type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} autoComplete={autoComplete} required />
      <button type="button" className="icon-btn sm" onClick={() => setShow(!show)} aria-label={show ? 'Hide password' : 'Show password'}><Icon name="eye" size={16} /></button>
    </div>
  );
}

export function Login() {
  const { loginWith } = useApp();
  const [email, setEmail] = useState('isha@taskflow.dev');
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try { await loginWith(await api.public('/api/auth/login', { email, password })); location.hash = '#/overview'; } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  return (
    <Shell title="Welcome back" sub="Log in to your workspace">
      <form className={cx('auth-form', err && 'shake')} onSubmit={submit}>
        <label className="icon-input"><Icon name="mail" size={16} /><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" autoComplete="email" required /></label>
        <PasswordInput value={password} onChange={setPassword} />
        <div className="row-between"><span /><a href="#/forgot" className="link">Forgot password?</a></div>
        {err && <p className="form-error">{err}</p>}
        <button className="btn primary block" disabled={busy}>{busy ? 'Logging in…' : 'Log in'} <Icon name="right" size={16} /></button>
      </form>
      <div className="demo-box">
        <p><Icon name="sparkle" size={14} /> Demo accounts · password <code>taskflow123</code></p>
        <div className="demo-list">{DEMO.map(([e, r]) => <button key={e} type="button" onClick={() => { setEmail(e); setPassword('taskflow123'); }}><b>{e.split('@')[0]}</b><small>{r}</small></button>)}</div>
      </div>
      <p className="muted center">New here? <a href="#/register" className="link">Create an account</a></p>
    </Shell>
  );
}

export function Register({ params }) {
  const { loginWith } = useApp();
  const invite = params.invite || '';
  const [info, setInfo] = useState(null);
  const [f, setF] = useState({ name: '', email: '', password: '' });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!invite) return;
    api.public(`/api/invites/${encodeURIComponent(invite)}`).then((i) => { setInfo(i); if (i.email) setF((x) => ({ ...x, email: i.email })); }).catch((e) => setErr(e.message));
  }, [invite]);
  const submit = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try { await loginWith(await api.public('/api/auth/register', { ...f, invite: invite || undefined })); location.hash = '#/overview'; } catch (ex) { setErr(ex.message); } finally { setBusy(false); }
  };
  return (
    <Shell title={info ? 'Join your team' : 'Create your account'} sub={info ? `${info.invitedBy} invited you${info.project ? ` to ${info.project.name}` : ''} as ${ROLE_LABEL[info.role]}.` : 'The first account becomes the workspace admin. Others join with an invite link.'}>
      <form className={cx('auth-form', err && 'shake')} onSubmit={submit}>
        <label className="icon-input"><Icon name="user" size={16} /><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Full name" autoComplete="name" required /></label>
        <label className="icon-input"><Icon name="mail" size={16} /><input type="email" value={f.email} readOnly={!!info?.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="Work email" autoComplete="email" required /></label>
        <PasswordInput value={f.password} onChange={(v) => setF({ ...f, password: v })} placeholder="Password (8+ chars, a letter and a number)" autoComplete="new-password" />
        {err && <p className="form-error">{err}</p>}
        <button className="btn primary block" disabled={busy}>{busy ? 'Creating…' : 'Create account'} <Icon name="right" size={16} /></button>
      </form>
      <p className="muted center">Already have an account? <a href="#/login" className="link">Log in</a></p>
    </Shell>
  );
}

export function Forgot() {
  const [email, setEmail] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    try { const r = await api.public('/api/auth/forgot', { email }); setMsg(r.message); } catch (ex) { setErr(ex.message); }
  };
  return (
    <Shell title="Forgot password?" sub="Enter your email and we'll create a reset link.">
      {msg ? <div className="ok-box"><Icon name="checkCircle" size={22} /><p>{msg}</p></div> : (
        <form className="auth-form" onSubmit={submit}>
          <label className="icon-input"><Icon name="mail" size={16} /><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Email" required /></label>
          {err && <p className="form-error">{err}</p>}
          <button className="btn primary block">Send reset link</button>
        </form>
      )}
      <p className="muted center"><a href="#/login" className="link">← Back to log in</a></p>
    </Shell>
  );
}

export function Reset({ params }) {
  const { loginWith } = useApp();
  const [password, setPassword] = useState('');
  const [err, setErr] = useState('');
  const submit = async (e) => {
    e.preventDefault();
    try { await loginWith(await api.public('/api/auth/reset', { token: params.token, password })); location.hash = '#/overview'; } catch (ex) { setErr(ex.message); }
  };
  return (
    <Shell title="Choose a new password" sub="After this, you'll be logged in and other devices will be logged out.">
      <form className="auth-form" onSubmit={submit}>
        <PasswordInput value={password} onChange={setPassword} placeholder="New password" autoComplete="new-password" />
        {err && <p className="form-error">{err}</p>}
        <button className="btn primary block" disabled={!params.token}>Save &amp; log in</button>
      </form>
    </Shell>
  );
}
