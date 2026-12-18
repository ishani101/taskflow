// Projects, tasks, comments, time tracking.
import fs from 'node:fs';
import path from 'node:path';
import * as db from '../db.js';
import { config } from '../config.js';
import { requireAuth } from '../auth.js';
import { broadcast } from '../realtime.js';
import {
  PRIORITIES, STATUSES, STATUS_LABEL, addDays, canEditTask, canManageProject, canSeeProject, dateOrNull, fail, getProjectOr404, getTaskOr404,
  logActivity, notify, str, today, visibleProjectIds, visibleProjects
} from '../services.js';

const MILESTONE_STATUS = ['pending', 'progress', 'completed'];
const PROJECT_STATUS = ['active', 'on-hold', 'completed'];

function cleanMilestones(list) {
  return (Array.isArray(list) ? list : []).slice(0, 30).map((m) => ({
    id: str(m.id, 20) || db.id('m_'), title: str(m.title, 80) || 'Milestone',
    status: MILESTONE_STATUS.includes(m.status) ? m.status : 'pending', due: dateOrNull(m.due)
  }));
}

function projectFields(body, partial) {
  const out = {};
  const has = (k) => body[k] !== undefined;
  if (!partial || has('name')) { out.name = str(body.name, 80); if (out.name.length < 2) fail(400, 'Project name is required'); }
  if (!partial || has('description')) out.description = str(body.description, 2000);
  if (!partial || has('color')) out.color = /^#[0-9a-f]{6}$/i.test(body.color) ? body.color : '#8b7bff';
  if (!partial || has('icon')) out.icon = str(body.icon, 4) || '🚀';
  if (!partial || has('startDate')) out.startDate = dateOrNull(body.startDate) || today();
  if (!partial || has('deadline')) out.deadline = dateOrNull(body.deadline);
  if (!partial || has('budget')) out.budget = Math.max(0, Math.round(Number(body.budget) || 0));
  if (!partial || has('status')) out.status = PROJECT_STATUS.includes(body.status) ? body.status : 'active';
  if (has('milestones')) out.milestones = cleanMilestones(body.milestones);
  if (has('memberIds')) out.memberIds = [...new Set((Array.isArray(body.memberIds) ? body.memberIds : []).filter((x) => db.get('users', x)))];
  if (has('managerId') && db.get('users', body.managerId)) out.managerId = body.managerId;
  if (out.deadline && out.startDate && out.deadline < out.startDate) fail(400, 'The deadline cannot be before the start date');
  return out;
}

function taskFields(body, partial, project) {
  const out = {};
  const has = (k) => body[k] !== undefined;
  if (!partial || has('title')) { out.title = str(body.title, 140); if (!out.title) fail(400, 'Task title is required'); }
  if (!partial || has('description')) out.description = str(body.description, 5000);
  if (!partial || has('status')) out.status = STATUSES.includes(body.status) ? body.status : 'todo';
  if (!partial || has('priority')) out.priority = PRIORITIES.includes(body.priority) ? body.priority : 'medium';
  if (!partial || has('assigneeId')) {
    const a = body.assigneeId || null;
    if (a && ![project.managerId, ...project.memberIds].includes(a) && db.get('users', a)?.role !== 'admin') fail(400, 'That person is not in this project');
    out.assigneeId = a;
  }
  if (!partial || has('startDate')) out.startDate = dateOrNull(body.startDate);
  if (!partial || has('dueDate')) out.dueDate = dateOrNull(body.dueDate);
  if (out.startDate && out.dueDate && out.dueDate < out.startDate) fail(400, 'The due date cannot be before the start date');
  if (!partial || has('tags')) out.tags = [...new Set((Array.isArray(body.tags) ? body.tags : []).map((t) => str(t, 24).toLowerCase()).filter(Boolean))].slice(0, 8);
  if (!partial || has('subtasks')) out.subtasks = (Array.isArray(body.subtasks) ? body.subtasks : []).slice(0, 40).map((s) => ({ id: str(s.id, 20) || db.id('s_'), title: str(s.title, 140), done: !!s.done })).filter((s) => s.title);
  if (!partial || has('dependsOn')) out.dependsOn = [...new Set((Array.isArray(body.dependsOn) ? body.dependsOn : []).filter((x) => db.get('tasks', x)?.projectId === project.id))];
  if (!partial || has('recurring')) out.recurring = ['none', 'daily', 'weekly', 'monthly'].includes(body.recurring) ? body.recurring : 'none';
  if (!partial || has('reminder')) out.reminder = !!body.reminder;
  if (!partial || has('estimateHours')) out.estimateHours = Math.max(0, Math.min(999, Number(body.estimateHours) || 0));
  return out;
}

/** counts used on cards: comments, files, logged time */
export function decorate(t) {
  return {
    ...t,
    commentCount: db.filter('comments', (c) => c.taskId === t.id).length,
    fileCount: db.filter('files', (f) => f.taskId === t.id).length,
    loggedSeconds: db.filter('timelogs', (l) => l.taskId === t.id && l.end).reduce((s, l) => s + l.duration, 0),
    runningTimer: db.find('timelogs', (l) => l.taskId === t.id && !l.end) || null
  };
}
const pushTask = (t) => broadcast('task', decorate(t), { projectId: t.projectId });

/** what's still blocking a task (dependencies not done) */
function blockers(t) {
  return (t.dependsOn || []).map((d) => db.get('tasks', d)).filter((d) => d && d.status !== 'done');
}

/** after a recurring task is finished, create the next one */
function spawnNextOccurrence(t, user) {
  if (!t.recurring || t.recurring === 'none') return;
  const step = { daily: 1, weekly: 7, monthly: 30 }[t.recurring];
  const base = t.dueDate || today();
  const next = db.insert('tasks', {
    ...t, id: undefined, remindedKey: undefined, status: 'todo', completedAt: null, createdAt: db.now(), updatedAt: db.now(),
    startDate: t.startDate ? addDays(t.startDate, step) : null, dueDate: addDays(base, step),
    subtasks: (t.subtasks || []).map((s) => ({ ...s, done: false })), order: Date.now(), reporterId: user.id
  });
  pushTask(next);
  logActivity(user, 'recurring', `scheduled the next "${next.title}" for ${next.dueDate}`, { projectId: t.projectId, taskId: next.id });
}

function applyStatusChange(user, t, newStatus) {
  if (t.status === newStatus) return;
  const b = blockers(t);
  if (newStatus === 'done' && b.length) fail(409, `Finish "${b[0].title}" first: this task depends on it`);
  const from = t.status;
  t.status = newStatus;
  t.completedAt = newStatus === 'done' ? db.now() : null;
  logActivity(user, newStatus === 'done' ? 'completed' : 'moved', newStatus === 'done' ? `completed "${t.title}"` : `moved "${t.title}" from ${STATUS_LABEL[from]} to ${STATUS_LABEL[newStatus]}`, { projectId: t.projectId, taskId: t.id });
  const p = db.get('projects', t.projectId);
  if (newStatus === 'done') {
    notify(t.reporterId, { type: 'status', title: `"${t.title}" is done ✅`, body: `${user.name} completed it`, link: `#/task/${t.id}` }, user);
    if (p.managerId !== t.reporterId) notify(p.managerId, { type: 'status', title: `"${t.title}" is done ✅`, body: `${user.name} completed it in ${p.name}`, link: `#/task/${t.id}` }, user);
    spawnNextOccurrence(t, user);
  } else if (newStatus === 'review') {
    notify(p.managerId, { type: 'status', title: `Review needed: ${t.title}`, body: `${user.name} moved it to In Review`, link: `#/task/${t.id}` }, user);
  }
}

export default function workRoutes(app, wrap) {
  // ---------- one call that loads everything the app needs after login ----------
  app.get('/api/bootstrap', requireAuth, (req, res) => {
    const ids = visibleProjectIds(req.user);
    res.json({
      projects: visibleProjects(req.user),
      tasks: db.filter('tasks', (t) => ids.has(t.projectId)).map(decorate),
      unread: db.filter('notifications', (n) => n.userId === req.user.id && !n.read).length
    });
  });

  // ---------- projects ----------
  app.get('/api/projects', requireAuth, (req, res) => res.json(visibleProjects(req.user)));

  app.post('/api/projects', requireAuth, wrap((req, res) => {
    if (req.user.role === 'employee') fail(403, 'Only admins and project managers can create projects');
    const f = projectFields(req.body, false);
    const managerId = req.user.role === 'admin' && f.managerId ? f.managerId : req.user.id;
    const p = db.insert('projects', {
      key: f.name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'PRJ', milestones: [], memberIds: [], ...f, managerId,
      memberIds: [...new Set([...(f.memberIds || []), req.user.id])]
    });
    broadcast('project', p, { projectId: p.id });
    logActivity(req.user, 'created-project', `created the project ${p.name}`, { projectId: p.id });
    p.memberIds.forEach((m) => notify(m, { type: 'team', title: `You were added to ${p.name}`, body: `by ${req.user.name}`, link: `#/projects/${p.id}` }, req.user));
    res.status(201).json(p);
  }));

  app.put('/api/projects/:id', requireAuth, wrap((req, res) => {
    const p = getProjectOr404(req.user, req.params.id);
    if (!canManageProject(req.user, p)) fail(403, 'Only the project manager or an admin can change this project');
    const before = new Set(p.memberIds);
    const f = projectFields(req.body, true);
    if (f.managerId && req.user.role !== 'admin') delete f.managerId;
    const next = db.update('projects', p.id, f);
    if (f.memberIds) {
      f.memberIds.filter((m) => !before.has(m)).forEach((m) => notify(m, { type: 'team', title: `You were added to ${next.name}`, body: `by ${req.user.name}`, link: `#/projects/${next.id}` }, req.user));
      // people removed from the project lose it from their screen
      [...before].filter((m) => !f.memberIds.includes(m)).forEach((m) => broadcast('project-removed', { id: p.id }, { userIds: [m] }));
    }
    if (f.status && f.status !== 'active') logActivity(req.user, 'project-status', `marked ${next.name} as ${f.status}`, { projectId: p.id });
    broadcast('project', next, { projectId: p.id });
    res.json(next);
  }));

  app.delete('/api/projects/:id', requireAuth, wrap((req, res) => {
    const p = getProjectOr404(req.user, req.params.id);
    if (!canManageProject(req.user, p)) fail(403, 'Only the project manager or an admin can delete this project');
    const audience = [p.managerId, ...p.memberIds, ...db.filter('users', (u) => u.role === 'admin').map((u) => u.id)];
    const taskIds = new Set(db.filter('tasks', (t) => t.projectId === p.id).map((t) => t.id));
    db.remove('tasks', (t) => t.projectId === p.id);
    db.remove('comments', (c) => taskIds.has(c.taskId));
    db.remove('timelogs', (l) => taskIds.has(l.taskId));
    // uploaded files and the project's chat channel go too, so nothing is left behind on disk
    db.filter('files', (f) => f.projectId === p.id).forEach((f) => fs.rm(path.join(config.filesDir, f.diskName), { force: true }, () => {}));
    db.remove('files', (f) => f.projectId === p.id);
    db.remove('messages', (m) => m.channel === p.id);
    db.remove('projects', (x) => x.id === p.id);
    logActivity(req.user, 'deleted-project', `deleted the project ${p.name}`);
    broadcast('project-removed', { id: p.id }, { userIds: audience });
    res.json({ ok: true });
  }));

  // ---------- tasks ----------
  app.get('/api/tasks', requireAuth, (req, res) => {
    const ids = visibleProjectIds(req.user);
    let list = db.filter('tasks', (t) => ids.has(t.projectId));
    if (req.query.projectId) list = list.filter((t) => t.projectId === req.query.projectId);
    if (req.query.mine) list = list.filter((t) => t.assigneeId === req.user.id);
    res.json(list.map(decorate));
  });

  app.post('/api/tasks', requireAuth, wrap((req, res) => {
    const p = getProjectOr404(req.user, req.body.projectId);
    const f = taskFields(req.body, false, p);
    const t = db.insert('tasks', { projectId: p.id, reporterId: req.user.id, order: Date.now(), completedAt: f.status === 'done' ? db.now() : null, ...f });
    pushTask(t);
    logActivity(req.user, 'created', `created "${t.title}"`, { projectId: p.id, taskId: t.id });
    if (t.assigneeId) notify(t.assigneeId, { type: 'assigned', title: `New task: ${t.title}`, body: `${req.user.name} assigned it to you in ${p.name}${t.dueDate ? ` · due ${t.dueDate}` : ''}`, link: `#/task/${t.id}` }, req.user);
    res.status(201).json(decorate(t));
  }));

  app.put('/api/tasks/:id', requireAuth, wrap((req, res) => {
    const t = getTaskOr404(req.user, req.params.id);
    if (!canEditTask(req.user, t)) fail(403, 'You can only edit tasks assigned to you or created by you');
    const p = db.get('projects', t.projectId);
    const f = taskFields(req.body, true, p);
    if (f.dependsOn?.includes(t.id)) fail(400, 'A task cannot depend on itself');
    if (f.status) { applyStatusChange(req.user, t, f.status); delete f.status; }
    if (f.assigneeId !== undefined && f.assigneeId !== t.assigneeId && f.assigneeId) {
      notify(f.assigneeId, { type: 'assigned', title: `Assigned to you: ${t.title}`, body: `by ${req.user.name} in ${p.name}`, link: `#/task/${t.id}` }, req.user);
      logActivity(req.user, 'assigned', `assigned "${t.title}" to ${db.get('users', f.assigneeId)?.name}`, { projectId: p.id, taskId: t.id });
    } else if (Object.keys(f).length) {
      const what = Object.keys(f).filter((k) => k !== 'subtasks').join(', ');
      if (what) logActivity(req.user, 'edited', `updated ${what} of "${t.title}"`, { projectId: p.id, taskId: t.id });
    }
    if (f.subtasks) {
      const newlyDone = f.subtasks.filter((s) => s.done && !(t.subtasks || []).find((o) => o.id === s.id)?.done);
      if (newlyDone.length) logActivity(req.user, 'subtask', `checked off "${newlyDone[0].title}"`, { projectId: p.id, taskId: t.id });
    }
    const next = db.update('tasks', t.id, { ...f, status: t.status, completedAt: t.completedAt });
    pushTask(next);
    res.json(decorate(next));
  }));

  // drag & drop on the board: new column + position
  app.post('/api/tasks/:id/move', requireAuth, wrap((req, res) => {
    const t = getTaskOr404(req.user, req.params.id);
    if (!canEditTask(req.user, t)) fail(403, 'You can only move tasks assigned to you or created by you');
    const status = STATUSES.includes(req.body.status) ? req.body.status : t.status;
    applyStatusChange(req.user, t, status);
    const next = db.update('tasks', t.id, { status: t.status, completedAt: t.completedAt, order: Number(req.body.order) || Date.now() });
    pushTask(next);
    res.json(decorate(next));
  }));

  app.delete('/api/tasks/:id', requireAuth, wrap((req, res) => {
    const t = getTaskOr404(req.user, req.params.id);
    const p = db.get('projects', t.projectId);
    if (!(canManageProject(req.user, p) || t.reporterId === req.user.id)) fail(403, 'Only the creator, the project manager or an admin can delete this task');
    db.remove('tasks', (x) => x.id === t.id);
    db.remove('comments', (c) => c.taskId === t.id);
    db.remove('timelogs', (l) => l.taskId === t.id);
    db.all('tasks').forEach((x) => { if (x.dependsOn?.includes(t.id)) x.dependsOn = x.dependsOn.filter((d) => d !== t.id); });
    db.save();
    logActivity(req.user, 'deleted', `deleted "${t.title}"`, { projectId: p.id });
    broadcast('task-removed', { id: t.id, projectId: p.id }, { projectId: p.id });
    res.json({ ok: true });
  }));

  // ---------- comments ----------
  app.get('/api/tasks/:id/comments', requireAuth, wrap((req, res) => {
    const t = getTaskOr404(req.user, req.params.id);
    res.json(db.filter('comments', (c) => c.taskId === t.id));
  }));
  app.post('/api/tasks/:id/comments', requireAuth, wrap((req, res) => {
    const t = getTaskOr404(req.user, req.params.id);
    const text = str(req.body.text, 2000);
    if (!text) fail(400, 'Write a comment first');
    const c = db.insert('comments', { taskId: t.id, userId: req.user.id, text });
    broadcast('comment', c, { projectId: t.projectId });
    pushTask(db.get('tasks', t.id));
    logActivity(req.user, 'commented', `commented on "${t.title}"`, { projectId: t.projectId, taskId: t.id });
    // notify assignee, creator and anyone @mentioned
    // only people who can see this project can be @mentioned (otherwise the comment text would leak to outsiders)
    const p = db.get('projects', t.projectId);
    const users = db.filter('users', (u) => canSeeProject(u, p));
    const mentioned = users.filter((u) => text.toLowerCase().includes(`@${u.name.split(' ')[0].toLowerCase()}`)).map((u) => u.id);
    new Set([t.assigneeId, t.reporterId, ...mentioned]).forEach((uid) => notify(uid, {
      type: mentioned.includes(uid) ? 'mention' : 'comment',
      title: mentioned.includes(uid) ? `${req.user.name} mentioned you` : `New comment on ${t.title}`,
      body: text.slice(0, 120), link: `#/task/${t.id}`
    }, req.user));
    res.status(201).json(c);
  }));
  app.delete('/api/comments/:id', requireAuth, wrap((req, res) => {
    const c = db.get('comments', req.params.id);
    if (!c) fail(404, 'Comment not found');
    const t = getTaskOr404(req.user, c.taskId);
    if (c.userId !== req.user.id && req.user.role !== 'admin') fail(403, 'You can only delete your own comments');
    db.remove('comments', (x) => x.id === c.id);
    broadcast('comment-removed', { id: c.id, taskId: t.id }, { projectId: t.projectId });
    pushTask(t);
    res.json({ ok: true });
  }));

  // ---------- activity history ----------
  app.get('/api/activity', requireAuth, (req, res) => {
    const ids = visibleProjectIds(req.user);
    let list = db.filter('activities', (a) => !a.projectId || ids.has(a.projectId));
    if (req.query.projectId) list = list.filter((a) => a.projectId === req.query.projectId);
    if (req.query.taskId) list = list.filter((a) => a.taskId === req.query.taskId);
    res.json(list.slice(-Math.min(200, Number(req.query.limit) || 60)).reverse());
  });

  // ---------- time tracking ----------
  app.post('/api/tasks/:id/timer', requireAuth, wrap((req, res) => {
    const t = getTaskOr404(req.user, req.params.id);
    const running = db.find('timelogs', (l) => l.userId === req.user.id && !l.end);
    let result;
    if (req.body.action === 'stop') {
      if (!running) fail(400, 'No timer is running');
      const end = Date.now();
      result = db.update('timelogs', running.id, { end: new Date(end).toISOString(), duration: Math.round((end - Date.parse(running.start)) / 1000) });
      const rt = db.get('tasks', running.taskId);
      if (rt) { pushTask(rt); logActivity(req.user, 'time', `logged ${Math.max(1, Math.round(result.duration / 60))} min on "${rt.title}"`, { projectId: rt.projectId, taskId: rt.id }); }
    } else {
      // starting a timer stops any other timer this person has running
      if (running) {
        const end = Date.now();
        db.update('timelogs', running.id, { end: new Date(end).toISOString(), duration: Math.round((end - Date.parse(running.start)) / 1000) });
        const rt = db.get('tasks', running.taskId);
        if (rt) pushTask(rt);
      }
      result = db.insert('timelogs', { taskId: t.id, userId: req.user.id, start: db.now(), end: null, duration: 0 });
      if (t.status === 'todo' || t.status === 'backlog') { applyStatusChange(req.user, t, 'progress'); db.update('tasks', t.id, { status: t.status }); }
    }
    pushTask(db.get('tasks', t.id));
    res.json(result);
  }));
  app.get('/api/timelogs', requireAuth, (req, res) => {
    const ids = visibleProjectIds(req.user);
    let list = db.filter('timelogs', (l) => ids.has(db.get('tasks', l.taskId)?.projectId));
    if (req.query.taskId) list = list.filter((l) => l.taskId === req.query.taskId);
    res.json(list.slice(-500));
  });
}

// ---------- background job: reminders for tasks due within 24 hours / overdue ----------
export function startReminderJob() {
  const run = () => {
    const t0 = today();
    const tomorrow = addDays(t0, 1);
    for (const t of db.all('tasks')) {
      if (t.status === 'done' || !t.dueDate || !t.assigneeId) continue;
      const key = t.dueDate < t0 ? `overdue:${t.dueDate}` : t.dueDate <= tomorrow ? `soon:${t.dueDate}` : null;
      if (!key || t.remindedKey === key) continue;
      t.remindedKey = key;
      const overdue = key.startsWith('overdue');
      notify(t.assigneeId, {
        type: 'deadline',
        title: overdue ? `Overdue: ${t.title}` : `Due ${t.dueDate === t0 ? 'today' : 'tomorrow'}: ${t.title}`,
        body: overdue ? `It was due on ${t.dueDate}` : t.reminder ? '⏰ Reminder you asked for' : 'Deadline coming up',
        link: `#/task/${t.id}`
      });
    }
    db.save();
  };
  setTimeout(run, 4000);
  return setInterval(run, 10 * 60_000);
}
