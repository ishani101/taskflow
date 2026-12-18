// Small shared UI pieces: avatars, badges, modal, empty state, confetti, toasts, confirm.
import { useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { useApp } from '../lib/store.jsx';
import { PRIORITY, STATUS, cx, initials } from '../lib/utils.js';

export function Avatar({ user, size = 30, ring = false, showOnline = false }) {
  const { online } = useApp();
  if (!user) return <span className="avatar empty" style={{ width: size, height: size }} title="Unassigned"><Icon name="user" size={size * 0.5} /></span>;
  return (
    <span className={cx('avatar', ring && 'ring')} style={{ width: size, height: size, '--c': user.color, fontSize: size * 0.38 }} title={`${user.name}${user.title ? ` · ${user.title}` : ''}`}>
      {user.avatar ? <img src={user.avatar} alt="" /> : initials(user.name)}
      {showOnline && online.has(user.id) && <i className="online-dot" />}
    </span>
  );
}

export function AvatarStack({ ids, max = 4, size = 26 }) {
  const { userById } = useApp();
  const list = ids.map(userById).filter(Boolean);
  return (
    <span className="avatar-stack">
      {list.slice(0, max).map((u) => <Avatar key={u.id} user={u} size={size} ring />)}
      {list.length > max && <span className="avatar more" style={{ width: size, height: size }}>+{list.length - max}</span>}
    </span>
  );
}

export const PriorityBadge = ({ p }) => <span className="badge prio" style={{ '--c': PRIORITY[p]?.color }}><i />{PRIORITY[p]?.label}</span>;
export const StatusBadge = ({ s }) => <span className="badge status" style={{ '--c': STATUS[s]?.color }}>{STATUS[s]?.label}</span>;
export const Tag = ({ t }) => <span className="tag">#{t}</span>;

export function Ring({ value, size = 120, stroke = 12, label, sub, color = 'var(--accent)' }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="ring-chart" style={{ width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`}>
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-track" strokeWidth={stroke} />
        <circle cx={size / 2} cy={size / 2} r={r} className="ring-bar" strokeWidth={stroke} stroke={color} strokeDasharray={c} strokeDashoffset={c * (1 - Math.min(100, value) / 100)} />
      </svg>
      <div className="ring-text"><b>{label ?? `${value}%`}</b>{sub && <small>{sub}</small>}</div>
    </div>
  );
}

export function Modal({ title, onClose, children, wide = false, footer }) {
  const ref = useRef(null);
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    ref.current?.querySelector('input, textarea, select, button')?.focus();
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={cx('modal glass', wide && 'wide')} role="dialog" aria-modal="true" aria-label={title} ref={ref}>
        <header className="modal-head">
          <h2>{title}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close"><Icon name="x" /></button>
        </header>
        <div className="modal-body">{children}</div>
        {footer && <footer className="modal-foot">{footer}</footer>}
      </div>
    </div>
  );
}

export function Empty({ icon = 'sparkle', title, text, children }) {
  return (
    <div className="empty">
      <div className="empty-icon"><Icon name={icon} size={30} /></div>
      <h3>{title}</h3>
      {text && <p>{text}</p>}
      {children}
    </div>
  );
}

export function Toasts() {
  const { toasts } = useApp();
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={cx('toast', t.kind)}>
          <Icon name={t.kind === 'error' ? 'alert' : t.kind === 'success' ? 'checkCircle' : 'bell'} size={16} />
          <span>{t.text}</span>
        </div>
      ))}
    </div>
  );
}

/** burst of confetti whenever a task is completed */
export function Confetti() {
  const { celebrate } = useApp();
  const ref = useRef(null);
  useEffect(() => {
    if (!celebrate || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const c = ref.current;
    const g = c.getContext('2d');
    const W = (c.width = innerWidth);
    const H = (c.height = innerHeight);
    const colors = ['#c6ff3d', '#8b7bff', '#4cc9f0', '#ff7aa2', '#ffffff'];
    const bits = Array.from({ length: 120 }, () => ({ x: W * 0.5 + (Math.random() - 0.5) * 240, y: H * 0.55, vx: (Math.random() - 0.5) * 16, vy: -Math.random() * 15 - 5, s: 5 + Math.random() * 6, r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.3, c: colors[(Math.random() * colors.length) | 0] }));
    let f = 0;
    let raf;
    const frame = () => {
      g.clearRect(0, 0, W, H);
      bits.forEach((b) => { b.vy += 0.42; b.vx *= 0.99; b.x += b.vx; b.y += b.vy; b.r += b.vr; g.save(); g.translate(b.x, b.y); g.rotate(b.r); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 4, b.s, b.s / 2); g.restore(); });
      if (++f < 130) raf = requestAnimationFrame(frame); else g.clearRect(0, 0, W, H);
    };
    frame();
    return () => cancelAnimationFrame(raf);
  }, [celebrate]);
  return <canvas ref={ref} className="confetti" aria-hidden="true" />;
}

/** simple confirm dialog: const ask = useConfirm(); if (await ask('Delete?')) … */
let confirmSetter = null;
export function ConfirmHost() {
  const [state, setState] = useState(null);
  confirmSetter = setState;
  if (!state) return null;
  const close = (v) => { state.resolve(v); setState(null); };
  return (
    <Modal title={state.title} onClose={() => close(false)} footer={<>
      <button className="btn ghost" onClick={() => close(false)}>Cancel</button>
      <button className={cx('btn', state.danger ? 'danger' : 'primary')} onClick={() => close(true)}>{state.ok}</button>
    </>}>
      <p className="muted">{state.text}</p>
    </Modal>
  );
}
export const confirmBox = (title, text, ok = 'Confirm', danger = true) => new Promise((resolve) => confirmSetter?.({ title, text, ok, danger, resolve }));

/** progress bar */
export const Bar = ({ value, color }) => <span className="pbar"><i style={{ width: `${Math.max(0, Math.min(100, value))}%`, background: color }} /></span>;
