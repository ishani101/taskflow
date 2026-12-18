// Floating "Ask TaskFlow AI" chat: questions about projects, tasks, deadlines and the team.
import { Fragment, useEffect, useRef, useState } from 'react';
import Icon from './Icon.jsx';
import { useApp } from '../lib/store.jsx';
import { api } from '../lib/api.js';
import { STATUS, cx } from '../lib/utils.js';

const SUGGESTIONS = ['What is overdue?', 'What is due this week?', 'Who has the most work?', 'Which tasks are blocked?', 'My tasks', 'Summary of all projects'];

/** tiny formatter: **bold** and "- " bullet lines, nothing else (no HTML from the answer is ever rendered) */
function Rich({ text }) {
  const bold = (s) => s.split(/(\*\*[^*]+\*\*)/g).map((part, i) => (part.startsWith('**') && part.endsWith('**') ? <b key={i}>{part.slice(2, -2)}</b> : <Fragment key={i}>{part}</Fragment>));
  const blocks = [];
  text.split('\n').forEach((raw) => {
    const line = raw.trimEnd();
    const bullet = line.match(/^\s*(?:[-*•]|\d+\.)\s+(.*)/);
    if (bullet) {
      const last = blocks[blocks.length - 1];
      if (last?.type === 'ul') last.items.push(bullet[1]);
      else blocks.push({ type: 'ul', items: [bullet[1]] });
    } else if (line.replace(/^#+\s*/, '')) blocks.push({ type: 'p', text: line.replace(/^#+\s*/, '') });
  });
  return blocks.map((b, i) => (b.type === 'ul' ? <ul key={i}>{b.items.map((it, j) => <li key={j}>{bold(it)}</li>)}</ul> : <p key={i}>{bold(b.text)}</p>));
}

export default function AiChat() {
  const { me, tasks, projects, openTask } = useApp();
  const key = `tf.ai.${me.id}`;
  const [open, setOpen] = useState(false);
  const [msgs, setMsgs] = useState(() => { try { return JSON.parse(localStorage.getItem(key)) || []; } catch { return []; } });
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const listRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(msgs.slice(-40))); } catch { /* ignore */ } }, [msgs, key]);
  useEffect(() => { if (open) { listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' }); setTimeout(() => inputRef.current?.focus(), 150); } }, [open, msgs.length, busy]);
  useEffect(() => {
    const on = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'j') { e.preventDefault(); setOpen((o) => !o); }
      if (e.key === 'Escape') setOpen(false);
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);

  const ask = async (question) => {
    const q = question.trim();
    if (!q || busy) return;
    setText('');
    const history = msgs.slice(-10).map((m) => ({ role: m.role, content: m.text }));
    setMsgs((m) => [...m, { role: 'user', text: q, at: Date.now() }]);
    setBusy(true);
    try {
      const r = await api.post('/api/ai/chat', { message: q, history });
      setMsgs((m) => [...m, { role: 'assistant', text: r.text, tasks: r.tasks || [], source: r.source, at: Date.now() }]);
    } catch (e) {
      setMsgs((m) => [...m, { role: 'assistant', text: `Sorry, something went wrong: ${e.message}`, error: true, at: Date.now() }]);
    } finally { setBusy(false); }
  };
  const lastSource = [...msgs].reverse().find((m) => m.source)?.source;

  return (
    <>
      <button className={cx('ai-fab', open && 'open')} onClick={() => setOpen(!open)} aria-label="Ask TaskFlow AI" title="Ask TaskFlow AI (Ctrl + J)">
        <Icon name={open ? 'x' : 'sparkle'} size={24} />
        {!open && <span className="ai-fab-label">Ask AI</span>}
      </button>
      {open && (
        <section className="ai-panel glass" role="dialog" aria-label="TaskFlow AI chat">
          <header className="ai-head">
            <span className="ai-orb"><Icon name="sparkle" size={18} /></span>
            <div>
              <h3>TaskFlow AI</h3>
              <small>{lastSource === 'claude' ? 'Powered by Claude · ' : ''}knows your {projects.length} projects &amp; {tasks.length} tasks</small>
            </div>
            <span className="grow" />
            {msgs.length > 0 && <button className="icon-btn sm" onClick={() => setMsgs([])} title="Clear chat" aria-label="Clear chat"><Icon name="trash" size={15} /></button>}
            <button className="icon-btn sm" onClick={() => setOpen(false)} aria-label="Close"><Icon name="x" size={16} /></button>
          </header>
          <div className="ai-list" ref={listRef}>
            {!msgs.length && (
              <div className="ai-welcome">
                <div className="ai-orb big"><Icon name="sparkle" size={30} /></div>
                <h4>Hi {me.name.split(' ')[0]} 👋</h4>
                <p>Ask me anything about your projects, tasks, deadlines or team.</p>
              </div>
            )}
            {msgs.map((m, i) => (
              <div key={i} className={cx('ai-msg', m.role, m.error && 'err')}>
                {m.role === 'assistant' && <span className="ai-orb sm"><Icon name="sparkle" size={13} /></span>}
                <div className="ai-bubble">
                  {m.role === 'assistant' ? <Rich text={m.text} /> : <p>{m.text}</p>}
                  {m.tasks?.length > 0 && (
                    <div className="ai-tasks">
                      {m.tasks.map((id) => { const t = tasks.find((x) => x.id === id); return t && (
                        <button key={id} className="ai-task" onClick={() => openTask(id)} style={{ '--c': STATUS[t.status].color }}><i />{t.title}</button>
                      ); })}
                    </div>
                  )}
                </div>
              </div>
            ))}
            {busy && <div className="ai-msg assistant"><span className="ai-orb sm"><Icon name="sparkle" size={13} /></span><div className="ai-bubble typing-dots"><i /><i /><i /></div></div>}
          </div>
          {msgs.length < 2 && !busy && <div className="ai-suggest">{SUGGESTIONS.map((s) => <button key={s} onClick={() => ask(s)}>{s}</button>)}</div>}
          <form className="ai-input" onSubmit={(e) => { e.preventDefault(); ask(text); }}>
            <input ref={inputRef} value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask about a project, a person, deadlines…" maxLength={1000} />
            <button className="btn primary" disabled={!text.trim() || busy} aria-label="Send"><Icon name="send" size={17} /></button>
          </form>
        </section>
      )}
    </>
  );
}
