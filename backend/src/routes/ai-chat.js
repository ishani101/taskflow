// AI chat: ask questions about your projects, tasks and team in plain language.
// With ANTHROPIC_API_KEY set, Claude answers from a snapshot of the data the user is allowed to see.
// Without a key, a built-in assistant answers common questions (overdue, this week, workload, project status…).
import * as db from '../db.js';
import { config } from '../config.js';
import { requireAuth } from '../auth.js';
import { STATUS_LABEL, addDays, fail, str, today, visibleProjects } from '../services.js';

const PRIO_RANK = { urgent: 0, high: 1, medium: 2, low: 3 };
const hits = new Map(); // userId -> timestamps (simple rate limit for the paid API)

export default function aiChatRoutes(app, wrap) {
  app.post('/api/ai/chat', requireAuth, wrap(async (req, res) => {
    const message = str(req.body.message, 1000);
    if (!message) fail(400, 'Type a question first');
    const history = (Array.isArray(req.body.history) ? req.body.history : [])
      .filter((m) => m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content.slice(0, 2000) }));
    const data = snapshot(req.user);
    const builtIn = answerBuiltIn(message, data, req.user);

    if (config.anthropicKey && allow(req.user.id)) {
      try {
        const text = await askClaude(message, history, data, req.user);
        const ids = data.tasks.filter((t) => text.includes(t.title)).map((t) => t.id).slice(0, 8);
        return res.json({ text, tasks: ids, source: 'claude' });
      } catch (e) {
        console.warn('AI chat failed, using the built-in assistant:', e.message);
      }
    }
    res.json({ ...builtIn, source: 'built-in' });
  }));
}

function allow(userId) {
  const now = Date.now();
  const list = (hits.get(userId) || []).filter((t) => now - t < 60000);
  if (list.length >= 15) return false;
  list.push(now);
  hits.set(userId, list);
  return true;
}

// ---------------------------------------------------------------- data the user can see
function snapshot(user) {
  const t0 = today();
  const projects = visibleProjects(user);
  const pids = new Set(projects.map((p) => p.id));
  const users = db.all('users').filter((u) => !u.disabled);
  const name = (id) => users.find((u) => u.id === id)?.name || 'Unassigned';
  const pname = (id) => projects.find((p) => p.id === id)?.name || '';
  const tasks = db.filter('tasks', (t) => pids.has(t.projectId)).map((t) => ({
    ...t,
    project: pname(t.projectId),
    assignee: name(t.assigneeId),
    overdue: !!(t.dueDate && t.dueDate < t0 && t.status !== 'done'),
    blockedBy: (t.dependsOn || []).map((id) => db.get('tasks', id)).filter((d) => d && d.status !== 'done').map((d) => d.title)
  }));
  const logs = db.filter('timelogs', (l) => l.end && pids.has(db.get('tasks', l.taskId)?.projectId));
  return { t0, projects, tasks, users, logs, name };
}

// ---------------------------------------------------------------- Claude
async function askClaude(message, history, data, user) {
  const { t0, projects, tasks, users, logs, name } = data;
  const context = {
    today: t0,
    askedBy: { name: user.name, role: user.role },
    projects: projects.map((p) => {
      const pt = tasks.filter((t) => t.projectId === p.id);
      return {
        name: p.name, status: p.status, description: p.description, start: p.startDate, deadline: p.deadline,
        budget: p.budget, manager: name(p.managerId), members: p.memberIds.map(name),
        tasksDone: pt.filter((t) => t.status === 'done').length, tasksTotal: pt.length,
        milestones: (p.milestones || []).map((m) => ({ title: m.title, status: m.status, due: m.due }))
      };
    }),
    tasks: tasks.slice(0, 250).map((t) => ({
      title: t.title, project: t.project, status: STATUS_LABEL[t.status], priority: t.priority, assignee: t.assignee,
      start: t.startDate, due: t.dueDate, overdue: t.overdue || undefined, tags: t.tags?.length ? t.tags : undefined,
      checklist: t.subtasks?.length ? `${t.subtasks.filter((s) => s.done).length}/${t.subtasks.length}` : undefined,
      waitingFor: t.blockedBy.length ? t.blockedBy : undefined, recurring: t.recurring || undefined
    })),
    team: users.map((u) => ({
      name: u.name, role: u.role, title: u.title,
      openTasks: tasks.filter((t) => t.assigneeId === u.id && t.status !== 'done').length,
      hoursLogged: Math.round((logs.filter((l) => l.userId === u.id).reduce((s, l) => s + l.duration, 0) / 3600) * 10) / 10
    }))
  };
  const system = `You are TaskFlow AI, the assistant inside a project-management app. Answer questions about the user's projects, tasks, deadlines and team using ONLY the JSON data below; if the data doesn't contain the answer, say so. Be concise and practical: short paragraphs or "- " bullet lists, **bold** for key numbers and names, quote task titles exactly. Reply in the same language and script the user writes in (English, Gujarati, Hindi, or Gujarati/Hindi written in English letters). Today is ${t0}.\n\nDATA:\n${JSON.stringify(context)}`;
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': config.anthropicKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: config.aiModel, max_tokens: 900, system, messages: [...history, { role: 'user', content: message }] }),
    signal: AbortSignal.timeout(30000)
  });
  if (!r.ok) throw new Error(`AI API ${r.status}`);
  const out = await r.json();
  const text = (out.content || []).map((c) => c.text || '').join('').trim();
  if (!text) throw new Error('empty answer');
  return text;
}

// ---------------------------------------------------------------- built-in assistant (no key needed)
// short words must match whole words ("hi" ≠ "high"); longer ones also match as a start ("block" → "blocked")
const has = (q, words) => words.some((w) => (w.includes(' ') ? q.includes(w) : new RegExp(w.length >= 5 ? `\\b${w}` : `\\b${w}\\b`).test(q)));
const fmt = (k) => (k ? new Date(`${k}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' }) : 'no date');
const STOP = new Set(['the', 'and', 'app', 'for', 'new', 'project', 'platform', 'setup', 'v2']);

function answerBuiltIn(message, data, user) {
  const q = ` ${message.toLowerCase().replace(/[?!.,]/g, ' ')} `;
  const { t0, projects, tasks, users, logs } = data;
  const open = (list) => list.filter((t) => t.status !== 'done');
  const sortT = (list) => [...list].sort((a, b) => (a.dueDate || '9999') < (b.dueDate || '9999') ? -1 : (a.dueDate || '9999') > (b.dueDate || '9999') ? 1 : PRIO_RANK[a.priority] - PRIO_RANK[b.priority]);
  const line = (t) => `- **${t.title}** · ${t.project} · ${t.assignee} · ${t.status === 'done' ? 'done' : `due ${fmt(t.dueDate)}`}${t.priority === 'urgent' || t.priority === 'high' ? ` · ${t.priority}` : ''}`;
  const reply = (head, list, empty) => {
    const l = sortT(list);
    if (!l.length) return { text: empty, tasks: [] };
    const more = l.length > 8 ? `\n…and ${l.length - 8} more.` : '';
    return { text: `${head}\n${l.slice(0, 8).map(line).join('\n')}${more}`, tasks: l.slice(0, 8).map((t) => t.id) };
  };

  // who / which project is the question about?
  let person = users.find((u) => new RegExp(`\\b${u.name.split(' ')[0].toLowerCase()}\\b`).test(q));
  const mine = has(q, ['my', 'mine', 'mara', 'mari', 'maru', 'mera', 'meri']);
  if (!person && mine) person = user;
  let project = null;
  let best = 0;
  for (const p of projects) {
    const words = p.name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w));
    const score = q.includes(p.name.toLowerCase()) ? 10 : words.filter((w) => new RegExp(`\\b${w}`).test(q)).length;
    if (score > best) { best = score; project = p; }
  }
  let scope = tasks;
  if (project) scope = scope.filter((t) => t.projectId === project.id);
  if (person) scope = scope.filter((t) => t.assigneeId === person.id);
  const whose = `${person ? (person.id === user.id ? 'your' : `${person.name.split(' ')[0]}'s`) : ''}${project ? `${person ? ' ' : ''}${project.name}` : ''}`.trim();
  const of = whose ? ` (${whose})` : '';

  if (has(q, ['help', 'hi', 'hello', 'hey', 'what can', 'kem cho', 'shu kari', 'su kari', 'kya kar'])) {
    return { text: `Hi ${user.name.split(' ')[0]}! I can answer questions about your projects. Try:\n- What is overdue?\n- What is due this week?\n- How is ${projects[0]?.name || 'the project'} going?\n- What is ${users.find((u) => u.id !== user.id)?.name.split(' ')[0] || 'Rohan'} working on?\n- Who has the most work?\n- Which tasks are blocked?\n- Show urgent tasks`, tasks: [] };
  }
  if (has(q, ['overdue', 'late', 'delay', 'missed', 'modu', 'pachhal', 'pachal'])) {
    return reply(`**${open(scope).filter((t) => t.overdue).length} overdue tasks**${of}:`, open(scope).filter((t) => t.overdue), `Nothing is overdue${of}. 🎉`);
  }
  if (has(q, ['today', 'aaje', 'aje', 'aaj'])) {
    return reply(`Due **today**${of}:`, open(scope).filter((t) => t.dueDate === t0), `Nothing is due today${of}.`);
  }
  if (has(q, ['tomorrow', 'kal'])) {
    return reply(`Due **tomorrow**${of}:`, open(scope).filter((t) => t.dueDate === addDays(t0, 1)), `Nothing is due tomorrow${of}.`);
  }
  if (has(q, ['week', 'athvad', 'hafte', '7 days', 'next few days', 'upcoming'])) {
    const end = addDays(t0, 7);
    return reply(`Due in the **next 7 days**${of}:`, open(scope).filter((t) => t.dueDate && t.dueDate >= t0 && t.dueDate <= end), `Nothing is due in the next 7 days${of}.`);
  }
  if (has(q, ['blocked', 'block', 'waiting', 'depend', 'atak'])) {
    const l = open(scope).filter((t) => t.blockedBy.length);
    if (!l.length) return { text: `No task is waiting on another task${of}.`, tasks: [] };
    return { text: `**${l.length} tasks are waiting** for other work${of}:\n${l.slice(0, 8).map((t) => `- **${t.title}** waits for: ${t.blockedBy.join(', ')}`).join('\n')}`, tasks: l.slice(0, 8).map((t) => t.id) };
  }
  if (has(q, ['urgent', 'high priority', 'important', 'critical', 'jaruri', 'agatya'])) {
    return reply(`Urgent and high-priority open work${of}:`, open(scope).filter((t) => t.priority === 'urgent' || t.priority === 'high'), `No urgent or high-priority open tasks${of}.`);
  }
  if (has(q, ['review'])) {
    return reply(`Waiting **in review**${of}:`, scope.filter((t) => t.status === 'review'), `Nothing is waiting in review${of}.`);
  }
  if (has(q, ['completed', 'finished', 'done', 'puru', 'pura', 'complete'])) {
    const done = scope.filter((t) => t.status === 'done');
    const week = done.filter((t) => t.completedAt && t.completedAt.slice(0, 10) >= addDays(t0, -7));
    return reply(`**${done.length} tasks done**${of}, ${week.length} of them in the last 7 days. Latest:`, done.sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || '')).slice(0, 8), `No finished tasks yet${of}.`);
  }
  if (has(q, ['hour', 'hours', 'time logged', 'time spent', 'kalak', 'ghanta'])) {
    const per = users.map((u) => ({ u, s: logs.filter((l) => l.userId === u.id && (!project || db.get('tasks', l.taskId)?.projectId === project.id)).reduce((s, l) => s + l.duration, 0) })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
    if (!per.length) return { text: 'No time has been logged yet. Start the timer in a task to track hours.', tasks: [] };
    const total = per.reduce((s, x) => s + x.s, 0) / 3600;
    return { text: `**${total.toFixed(1)} hours** logged${project ? ` on ${project.name}` : ''}:\n${per.map((x) => `- ${x.u.name}: ${(x.s / 3600).toFixed(1)} h`).join('\n')}`, tasks: [] };
  }
  if (has(q, ['workload', 'busy', 'most', 'free', 'least', 'overloaded', 'kon pase', 'kaun', 'who has', 'team'])) {
    const rows = users.map((u) => {
      const mineOpen = open(tasks.filter((t) => t.assigneeId === u.id && (!project || t.projectId === project.id)));
      return { u, n: mineOpen.length, late: mineOpen.filter((t) => t.overdue).length };
    }).sort((a, b) => b.n - a.n);
    const top = rows[0];
    const free = rows.filter((r) => r.n === Math.min(...rows.map((x) => x.n))).map((r) => r.u.name.split(' ')[0]);
    return { text: `Open tasks per person${project ? ` in ${project.name}` : ''}:\n${rows.map((r) => `- ${r.u.name}: **${r.n}** open${r.late ? ` (${r.late} overdue)` : ''}`).join('\n')}\n\n**${top.u.name}** has the most work. Most free: ${free.join(', ')}.`, tasks: [] };
  }
  if (person && !has(q, ['progress', 'status', 'summary', 'how is', 'kevu', 'kaisa'])) {
    const o = open(scope);
    const done = scope.filter((t) => t.status === 'done').length;
    const head = `${person.id === user.id ? 'You have' : `**${person.name}** has`} **${o.length} open task${o.length === 1 ? '' : 's'}**${project ? ` in ${project.name}` : ''} (${o.filter((t) => t.status === 'progress').length} in progress, ${o.filter((t) => t.overdue).length} overdue) and finished ${done}.`;
    return reply(o.length ? `${head}\nNext up:` : head, o, head);
  }
  if (project) {
    const pt = tasks.filter((t) => t.projectId === project.id);
    const done = pt.filter((t) => t.status === 'done').length;
    const pct = pt.length ? Math.round((done / pt.length) * 100) : 0;
    const late = open(pt).filter((t) => t.overdue);
    const left = project.deadline ? Math.round((new Date(`${project.deadline}T00:00:00`) - new Date(`${t0}T00:00:00`)) / 86400000) : null;
    const next = (project.milestones || []).find((m) => m.status !== 'completed');
    const lines = [
      `**${project.name}** is **${pct}% done** (${done} of ${pt.length} tasks) · status: ${project.status}.`,
      `- In progress: ${pt.filter((t) => t.status === 'progress').length} · in review: ${pt.filter((t) => t.status === 'review').length} · to do: ${pt.filter((t) => t.status === 'todo' || t.status === 'backlog').length}`,
      project.deadline ? `- Deadline: ${fmt(project.deadline)} (${left >= 0 ? `${left} days left` : `${-left} days ago`})` : '- No deadline set',
      next ? `- Next milestone: ${next.title}${next.due ? ` (${fmt(next.due)})` : ''}` : '',
      late.length ? `- ⚠ ${late.length} overdue: ${late.slice(0, 3).map((t) => t.title).join(', ')}` : '- Nothing overdue',
      `- Manager: ${data.name(project.managerId)} · team of ${project.memberIds.length + 1}`
    ].filter(Boolean);
    return { text: lines.join('\n'), tasks: late.slice(0, 3).map((t) => t.id) };
  }
  if (has(q, ['deadline', 'due', 'end date'])) {
    const l = projects.filter((p) => p.deadline && p.status !== 'completed').sort((a, b) => a.deadline.localeCompare(b.deadline));
    return { text: l.length ? `Project deadlines:\n${l.map((p) => `- **${p.name}**: ${fmt(p.deadline)}`).join('\n')}` : 'No active project has a deadline.', tasks: [] };
  }
  if (has(q, ['progress', 'status', 'summary', 'overview', 'report', 'how are', 'how is', 'kevu', 'kaisa', 'update', 'all project', 'projects'])) {
    const active = projects.filter((p) => p.status !== 'completed');
    const late = open(tasks).filter((t) => t.overdue);
    const lines = active.map((p) => {
      const pt = tasks.filter((t) => t.projectId === p.id);
      const pct = pt.length ? Math.round((pt.filter((t) => t.status === 'done').length / pt.length) * 100) : 0;
      const pl = open(pt).filter((t) => t.overdue).length;
      return `- **${p.name}**: ${pct}% done${p.deadline ? ` · deadline ${fmt(p.deadline)}` : ''}${pl ? ` · ⚠ ${pl} overdue` : ''}`;
    });
    return { text: `**${active.length} active projects**, ${open(tasks).length} open tasks, ${late.length} overdue.\n${lines.join('\n')}`, tasks: [] };
  }
  // last try: tasks whose title matches words of the question
  const words = q.split(/\s+/).filter((w) => w.length >= 4);
  const found = tasks.filter((t) => words.some((w) => t.title.toLowerCase().includes(w) || (t.tags || []).some((g) => g.includes(w))));
  if (found.length) {
    return reply(`I found ${found.length} matching task${found.length > 1 ? 's' : ''}:`, found, '');
  }
  return {
    text: `I couldn't understand that one. I can answer questions like: "what is overdue?", "what is due this week?", "how is ${projects[0]?.name || 'a project'} going?", "what is Priya working on?", "who has the most work?", "blocked tasks", "hours logged".\n\nAdd an ANTHROPIC_API_KEY in backend/.env to let Claude answer any question in your own words.`,
    tasks: []
  };
}

