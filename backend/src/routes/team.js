// Team, invites, notifications, messages, files, reports, AI assistant.
import fs from 'node:fs';
import path from 'node:path';
import * as db from '../db.js';
import { config } from '../config.js';
import { hashToken, publicUser, randomToken, requireAuth, requireRole } from '../auth.js';
import { broadcast, onlineIds } from '../realtime.js';
import { decorate } from './work.js';
import { ROLES, STATUSES, STATUS_LABEL, canManageProject, canSeeProject, dayOf, fail, getProjectOr404, getTaskOr404, localKey, logActivity, notify, str, today, visibleProjectIds } from '../services.js';

const SAFE_TYPES = {
  'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'application/pdf': 'pdf', 'text/plain': 'txt', 'text/csv': 'csv',
  'application/zip': 'zip', 'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx',
  'application/vnd.ms-excel': 'xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx',
  'application/vnd.ms-powerpoint': 'ppt', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx', 'application/json': 'json'
};

export default function teamRoutes(app, wrap) {
  // ---------- team ----------
  app.get('/api/users', requireAuth, (req, res) => {
    const online = new Set(onlineIds());
    res.json(db.all('users').filter((u) => !u.disabled).map((u) => ({ ...publicUser(u), online: online.has(u.id) })));
  });
  app.put('/api/users/:id', requireAuth, requireRole('admin'), wrap((req, res) => {
    const u = db.get('users', req.params.id);
    if (!u) fail(404, 'User not found');
    const patch = {};
    if (req.body.role !== undefined) {
      if (!ROLES.includes(req.body.role)) fail(400, 'Unknown role');
      if (u.id === req.user.id && req.body.role !== 'admin') fail(400, 'You cannot remove your own admin role');
      patch.role = req.body.role;
    }
    if (req.body.title !== undefined) patch.title = str(req.body.title, 60);
    const next = db.update('users', u.id, patch);
    broadcast('user', publicUser(next));
    if (patch.role) notify(u.id, { type: 'team', title: `Your role is now ${patch.role}`, body: `changed by ${req.user.name}`, link: '#/team' }, req.user);
    res.json(publicUser(next));
  }));

  // ---------- invites (admin + managers) ----------
  app.get('/api/invites', requireAuth, requireRole('admin', 'manager'), (req, res) => {
    res.json(db.filter('invites', (i) => !i.usedAt && (req.user.role === 'admin' || i.createdBy === req.user.id) && Date.parse(i.expiresAt) > Date.now())
      .map(({ tokenHash, ...i }) => i));
  });
  app.post('/api/invites', requireAuth, requireRole('admin', 'manager'), wrap((req, res) => {
    const email = str(req.body.email, 120).toLowerCase();
    if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) fail(400, 'Please enter a valid email (or leave it empty)');
    const role = req.user.role === 'admin' && ROLES.includes(req.body.role) ? req.body.role : 'employee';
    let projectId = null;
    if (req.body.projectId) {
      const p = getProjectOr404(req.user, req.body.projectId);
      if (!canManageProject(req.user, p)) fail(403, 'You can only invite people to projects you manage');
      projectId = p.id;
    }
    // existing user → just add them to the project
    const existing = email && db.find('users', (u) => u.email === email);
    if (existing && projectId) {
      const p = db.get('projects', projectId);
      if (!p.memberIds.includes(existing.id)) db.update('projects', p.id, { memberIds: [...p.memberIds, existing.id] });
      broadcast('project', db.get('projects', p.id), { projectId: p.id });
      notify(existing.id, { type: 'team', title: `You were added to ${p.name}`, body: `by ${req.user.name}`, link: `#/projects/${p.id}` }, req.user);
      return res.json({ added: true, user: publicUser(existing) });
    }
    const token = randomToken();
    const inv = db.insert('invites', { tokenHash: hashToken(token), email, role, projectId, createdBy: req.user.id, expiresAt: new Date(Date.now() + 7 * 86400_000).toISOString(), usedAt: null });
    const { tokenHash, ...safe } = inv;
    res.status(201).json({ ...safe, link: `${config.appUrl}/#/register?invite=${token}` });
  }));
  app.delete('/api/invites/:id', requireAuth, requireRole('admin', 'manager'), wrap((req, res) => {
    db.remove('invites', (i) => i.id === req.params.id && (req.user.role === 'admin' || i.createdBy === req.user.id));
    res.json({ ok: true });
  }));

  // ---------- notifications ----------
  app.get('/api/notifications', requireAuth, (req, res) => {
    res.json(db.filter('notifications', (n) => n.userId === req.user.id).slice(-100).reverse());
  });
  app.post('/api/notifications/read', requireAuth, (req, res) => {
    const ids = Array.isArray(req.body.ids) ? new Set(req.body.ids) : null;
    db.all('notifications').forEach((n) => { if (n.userId === req.user.id && (!ids || ids.has(n.id))) n.read = true; });
    db.save();
    res.json({ unread: db.filter('notifications', (n) => n.userId === req.user.id && !n.read).length });
  });
  app.delete('/api/notifications', requireAuth, (req, res) => {
    db.remove('notifications', (n) => n.userId === req.user.id && n.read);
    res.json({ ok: true });
  });

  // ---------- messages: #general + one channel per project ----------
  const canUseChannel = (user, ch) => ch === 'general' || canSeeProject(user, db.get('projects', ch));
  app.get('/api/messages', requireAuth, wrap((req, res) => {
    const ch = str(req.query.channel, 40) || 'general';
    if (!canUseChannel(req.user, ch)) fail(404, 'Channel not found');
    res.json(db.filter('messages', (m) => m.channel === ch).slice(-150));
  }));
  app.post('/api/messages', requireAuth, wrap((req, res) => {
    const ch = str(req.body.channel, 40) || 'general';
    if (!canUseChannel(req.user, ch)) fail(404, 'Channel not found');
    const text = str(req.body.text, 2000);
    if (!text) fail(400, 'Message is empty');
    const m = db.insert('messages', { channel: ch, userId: req.user.id, text });
    broadcast('message', m, ch === 'general' ? undefined : { projectId: ch });
    db.all('users').forEach((u) => {
      if (u.id !== req.user.id && text.toLowerCase().includes(`@${u.name.split(' ')[0].toLowerCase()}`) && canUseChannel(u, ch)) {
        notify(u.id, { type: 'mention', title: `${req.user.name} mentioned you in chat`, body: text.slice(0, 120), link: `#/messages?c=${ch}` }, req.user);
      }
    });
    res.status(201).json(m);
  }));
  app.post('/api/typing', requireAuth, (req, res) => {
    const ch = str(req.body.channel, 40) || 'general';
    if (canUseChannel(req.user, ch)) broadcast('typing', { channel: ch, userId: req.user.id }, ch === 'general' ? undefined : { projectId: ch });
    res.json({ ok: true });
  });

  // ---------- files (sent as base64 JSON, stored on disk) ----------
  app.get('/api/files', requireAuth, (req, res) => {
    const ids = visibleProjectIds(req.user);
    let list = db.filter('files', (f) => ids.has(f.projectId));
    if (req.query.projectId) list = list.filter((f) => f.projectId === req.query.projectId);
    if (req.query.taskId) list = list.filter((f) => f.taskId === req.query.taskId);
    res.json(list.map(({ diskName, ...f }) => f).reverse());
  });
  app.post('/api/files', requireAuth, wrap((req, res) => {
    const p = getProjectOr404(req.user, req.body.projectId);
    let taskId = null;
    if (req.body.taskId) taskId = getTaskOr404(req.user, req.body.taskId).id;
    const m = /^data:([\w./+-]+);base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body.data || ''));
    if (!m) fail(400, 'Could not read this file');
    const ext = SAFE_TYPES[m[1]];
    if (!ext) fail(400, 'This file type is not allowed (images, PDF, Office, text, CSV, ZIP)');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > config.maxFileBytes) fail(400, `File is larger than ${config.maxFileBytes / 1024 / 1024} MB`);
    const name = str(req.body.name, 120).replace(/[\\/:*?"<>|]/g, '_') || `file.${ext}`;
    const diskName = `${db.id()}.${ext}`;
    fs.writeFileSync(path.join(config.filesDir, diskName), buf);
    const f = db.insert('files', { projectId: p.id, taskId, name, size: buf.length, mime: m[1], diskName, uploaderId: req.user.id });
    const { diskName: _d, ...safe } = f;
    broadcast('file', safe, { projectId: p.id });
    if (taskId) broadcast('task', decorate(db.get('tasks', taskId)), { projectId: p.id });
    logActivity(req.user, 'uploaded', `uploaded ${name}`, { projectId: p.id, taskId });
    res.status(201).json(safe);
  }));
  app.get('/files/:id', requireAuth, wrap((req, res) => {
    const f = db.get('files', req.params.id);
    if (!f || !canSeeProject(req.user, db.get('projects', f.projectId))) fail(404, 'File not found');
    const inline = req.query.inline === '1' && f.mime.startsWith('image/');
    res.set({
      'Content-Type': f.mime, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; img-src 'self'; style-src 'unsafe-inline'",
      // plain ASCII name for old browsers + the real (UTF-8) name, so "My file.pdf" doesn't download as "My%20file.pdf"
      'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename="${f.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_')}"; filename*=UTF-8''${encodeURIComponent(f.name)}`, 'Cache-Control': 'private, max-age=3600'
    });
    res.sendFile(path.join(config.filesDir, f.diskName));
  }));
  app.delete('/api/files/:id', requireAuth, wrap((req, res) => {
    const f = db.get('files', req.params.id);
    const p = f && db.get('projects', f.projectId);
    if (!f || !canSeeProject(req.user, p)) fail(404, 'File not found');
    if (f.uploaderId !== req.user.id && !canManageProject(req.user, p)) fail(403, 'Only the uploader or the project manager can delete this file');
    fs.rm(path.join(config.filesDir, f.diskName), { force: true }, () => {});
    db.remove('files', (x) => x.id === f.id);
    broadcast('file-removed', { id: f.id, projectId: f.projectId, taskId: f.taskId }, { projectId: f.projectId });
    if (f.taskId && db.get('tasks', f.taskId)) broadcast('task', decorate(db.get('tasks', f.taskId)), { projectId: f.projectId });
    res.json({ ok: true });
  }));

  // ---------- reports ----------
  function reportData(user, projectId) {
    const ids = visibleProjectIds(user);
    const tasks = db.filter('tasks', (t) => ids.has(t.projectId) && (!projectId || t.projectId === projectId));
    const t0 = today();
    const byStatus = Object.fromEntries(STATUSES.map((s) => [s, tasks.filter((t) => t.status === s).length]));
    const byPriority = Object.fromEntries(['urgent', 'high', 'medium', 'low'].map((p) => [p, tasks.filter((t) => t.priority === p && t.status !== 'done').length]));
    const days = [...Array(30)].map((_, i) => { const d = new Date(); d.setDate(d.getDate() - (29 - i)); return localKey(d); });
    const trend = days.map((d) => ({
      date: d,
      completed: tasks.filter((t) => dayOf(t.completedAt) === d).length,
      created: tasks.filter((t) => dayOf(t.createdAt) === d).length
    }));
    const logs = db.filter('timelogs', (l) => l.end && tasks.some((t) => t.id === l.taskId));
    const people = db.all('users').filter((u) => !u.disabled).map((u) => {
      const mine = tasks.filter((t) => t.assigneeId === u.id);
      const done = mine.filter((t) => t.status === 'done');
      const onTime = done.filter((t) => !t.dueDate || dayOf(t.completedAt) <= t.dueDate).length;
      return {
        userId: u.id, name: u.name, role: u.role,
        assigned: mine.length, done: done.length, open: mine.length - done.length,
        overdue: mine.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < t0).length,
        onTimeRate: done.length ? Math.round((onTime / done.length) * 100) : null,
        hours: Math.round((logs.filter((l) => l.userId === u.id).reduce((s, l) => s + l.duration, 0) / 3600) * 10) / 10
      };
    }).filter((p) => p.assigned > 0 || p.hours > 0);
    const projects = db.filter('projects', (p) => ids.has(p.id) && (!projectId || p.id === projectId)).map((p) => {
      const pt = tasks.filter((t) => t.projectId === p.id);
      return { id: p.id, name: p.name, status: p.status, deadline: p.deadline, total: pt.length, done: pt.filter((t) => t.status === 'done').length, overdue: pt.filter((t) => t.status !== 'done' && t.dueDate && t.dueDate < t0).length };
    });
    return { generatedAt: db.now(), total: tasks.length, byStatus, byPriority, trend, people, projects, hoursLogged: Math.round((logs.reduce((s, l) => s + l.duration, 0) / 3600) * 10) / 10 };
  }
  app.get('/api/reports', requireAuth, (req, res) => res.json(reportData(req.user, req.query.projectId || null)));
  app.get('/api/reports/export.csv', requireAuth, (req, res) => {
    const ids = visibleProjectIds(req.user);
    const users = Object.fromEntries(db.all('users').map((u) => [u.id, u.name]));
    const projects = Object.fromEntries(db.all('projects').map((p) => [p.id, p.name]));
    const tasks = db.filter('tasks', (t) => ids.has(t.projectId) && (!req.query.projectId || t.projectId === req.query.projectId));
    const cell = (v) => {
      let s = String(v ?? '');
      if (/^[=+\-@]/.test(s)) s = `'${s}`; // stop spreadsheet formula injection
      return `"${s.replace(/"/g, '""')}"`;
    };
    const rows = [['Project', 'Task', 'Status', 'Priority', 'Assignee', 'Start', 'Due', 'Completed', 'Subtasks done', 'Hours logged', 'Tags']];
    tasks.forEach((t) => {
      const secs = db.filter('timelogs', (l) => l.taskId === t.id && l.end).reduce((s, l) => s + l.duration, 0);
      const st = t.subtasks || [];
      rows.push([projects[t.projectId], t.title, STATUS_LABEL[t.status], t.priority, users[t.assigneeId] || '', t.startDate || '', t.dueDate || '', dayOf(t.completedAt) || '', `${st.filter((s) => s.done).length}/${st.length}`, (secs / 3600).toFixed(1), (t.tags || []).join(' ')]);
    });
    res.set({ 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="taskflow-report-${today()}.csv"` });
    res.end('﻿' + rows.map((r) => r.map(cell).join(',')).join('\r\n'));
  });

  // ---------- AI project assistant ----------
  app.post('/api/ai/assist', requireAuth, wrap(async (req, res) => {
    const mode = ['describe', 'subtasks', 'summary'].includes(req.body.mode) ? req.body.mode : 'describe';
    const title = str(req.body.title, 140);
    const description = str(req.body.description, 3000);
    let project = null;
    if (req.body.projectId) project = getProjectOr404(req.user, req.body.projectId);
    if (mode !== 'summary' && !title) fail(400, 'Write a task title first');
    const context = mode === 'summary' ? projectContext(project, req.user) : '';
    if (config.anthropicKey) {
      try {
        const out = await askClaude(mode, title, description, project, context);
        return res.json({ ...out, source: 'claude' });
      } catch (e) {
        console.warn('AI request failed, using the built-in assistant:', e.message);
      }
    }
    res.json({ ...builtInAssistant(mode, title, description, project, req.user), source: 'built-in' });
  }));

  // ---------- presence ----------
  app.get('/api/online', requireAuth, (req, res) => res.json(onlineIds()));
}

function projectContext(p, user) {
  const ids = visibleProjectIds(user);
  const tasks = db.filter('tasks', (t) => (p ? t.projectId === p.id : ids.has(t.projectId)));
  const t0 = today();
  const name = (id) => db.get('users', id)?.name || 'Unassigned';
  return JSON.stringify({
    project: p ? { name: p.name, description: p.description, deadline: p.deadline, milestones: p.milestones } : 'All projects',
    tasks: tasks.slice(0, 80).map((t) => ({ title: t.title, status: STATUS_LABEL[t.status], priority: t.priority, assignee: name(t.assigneeId), due: t.dueDate, overdue: !!(t.dueDate && t.dueDate < t0 && t.status !== 'done') }))
  });
}

async function askClaude(mode, title, description, project, context) {
  const prompts = {
    describe: `Write a clear task description (3-5 short sentences, then a short "Acceptance criteria" list) for this task in a project-management tool. Task: "${title}". Project: "${project?.name || ''}". Existing notes: "${description}". Reply with plain text only.`,
    subtasks: `Split this task into 4-7 small, concrete subtasks. Task: "${title}". Details: "${description}". Reply ONLY with a JSON array of strings.`,
    summary: `You are a project assistant. Give a short status summary (max 120 words) of this project data: progress, risks (overdue/blocked/urgent work) and 3 recommended next actions as a list. Data: ${context}. Plain text.`
  };
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': config.anthropicKey, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: config.aiModel, max_tokens: 600, messages: [{ role: 'user', content: prompts[mode] }] }),
    signal: AbortSignal.timeout(20000)
  });
  if (!r.ok) throw new Error(`AI API ${r.status}`);
  const data = await r.json();
  const text = (data.content || []).map((c) => c.text || '').join('').trim();
  if (mode === 'subtasks') {
    const arr = JSON.parse(text.slice(text.indexOf('['), text.lastIndexOf(']') + 1));
    return { subtasks: arr.map((s) => String(s).slice(0, 140)).slice(0, 10) };
  }
  return { text };
}

/** Works without any API key: templates + simple keyword rules. */
function builtInAssistant(mode, title, description, project, user) {
  const t = title.toLowerCase();
  const kinds = [
    { k: /bug|fix|error|crash|issue/, steps: ['Reproduce the problem and note the exact steps', 'Find the root cause in the code', 'Write the fix', 'Add a test so it does not come back', 'Verify on staging', 'Close the issue with a short note'] },
    { k: /design|ui|ux|mockup|wireframe|logo/, steps: ['Collect references and requirements', 'Sketch low-fidelity wireframes', 'Create the high-fidelity design', 'Review with the team', 'Apply feedback', 'Hand off assets to developers'] },
    { k: /api|backend|server|database|endpoint/, steps: ['Define the data model and endpoints', 'Implement the routes and validation', 'Add authentication / permissions', 'Write API tests', 'Document the endpoints', 'Deploy and monitor'] },
    { k: /test|qa|review/, steps: ['List the scenarios to test', 'Prepare test data', 'Run the tests', 'Log bugs with screenshots', 'Re-test the fixes', 'Sign off'] },
    { k: /deploy|release|launch/, steps: ['Freeze the release scope', 'Run the full test suite', 'Prepare release notes', 'Deploy to production', 'Smoke-test the live app', 'Announce the release'] },
    { k: /page|frontend|component|screen|feature/, steps: ['Break the feature into components', 'Build the layout', 'Connect it to the API', 'Handle loading and error states', 'Make it responsive', 'Test and open a pull request'] }
  ];
  const match = kinds.find((x) => x.k.test(t)) || { steps: ['Clarify the goal and the definition of done', 'Research and plan the approach', 'Do the main work', 'Review the result with a teammate', 'Apply feedback', 'Mark it done and share the update'] };
  if (mode === 'subtasks') return { subtasks: match.steps };
  if (mode === 'describe') {
    return {
      text: `Goal: ${title}${project ? ` for the ${project.name} project` : ''}.\n${description ? `${description}\n` : ''}\nThis task covers planning, doing and checking the work so the team can rely on the result.\n\nAcceptance criteria:\n${match.steps.slice(-3).map((s) => `• ${s}`).join('\n')}`
    };
  }
  // summary
  const ids = visibleProjectIds(user);
  const tasks = db.filter('tasks', (x) => (project ? x.projectId === project.id : ids.has(x.projectId)));
  const t0 = today();
  const done = tasks.filter((x) => x.status === 'done').length;
  const overdue = tasks.filter((x) => x.status !== 'done' && x.dueDate && x.dueDate < t0);
  const urgent = tasks.filter((x) => x.status !== 'done' && (x.priority === 'urgent' || x.priority === 'high'));
  const review = tasks.filter((x) => x.status === 'review');
  const pct = tasks.length ? Math.round((done / tasks.length) * 100) : 0;
  const lines = [
    `${project ? project.name : 'All projects'}: ${done} of ${tasks.length} tasks done (${pct}%).`,
    overdue.length ? `⚠ ${overdue.length} overdue: ${overdue.slice(0, 3).map((x) => `"${x.title}"`).join(', ')}.` : '✅ Nothing is overdue.',
    `${urgent.length} high/urgent tasks are still open; ${review.length} waiting for review.`,
    '',
    'Next actions:',
    overdue.length ? `• Re-plan or re-assign "${overdue[0].title}"` : '• Keep the current pace and pull the next task from To Do',
    review.length ? `• Review "${review[0].title}" so it can be closed` : '• Move finished work to In Review early',
    urgent.length ? `• Focus the team on "${urgent[0].title}"` : '• Groom the Backlog for the next week'
  ];
  return { text: lines.join('\n') };
}
