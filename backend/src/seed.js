// Demo data so the app looks alive on first start. Dates are relative to today.
// Turn it off with SEED_DEMO=false in backend/.env.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { config } from './config.js';
import * as db from './db.js';
import { hashPassword } from './auth.js';

const day = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const at = (n, h = 10, m = 0) => { const d = new Date(); d.setDate(d.getDate() + n); d.setHours(h, m, 0, 0); return d.toISOString(); };
const sid = () => db.id('s_');

/** makes a small PNG (gradient + "wireframe" boxes) so the Files page has a real image */
function demoPng(w, h) {
  const rows = [];
  for (let y = 0; y < h; y++) {
    const row = Buffer.alloc(1 + w * 3);
    for (let x = 0; x < w; x++) {
      const inBox = (y > 20 && y < 50 && x > 20 && x < w - 20) || (y > 70 && y < h - 20 && ((x > 20 && x < w / 2 - 10) || (x > w / 2 + 10 && x < w - 20)));
      const edge = inBox && (y === 21 || y === 49 || y === 71 || y === h - 21);
      const base = [20 + (x / w) * 40, 18 + (y / h) * 30, 60 + (x / w) * 90];
      const c = edge ? [198, 255, 61] : inBox ? [139, 123, 255] : base;
      row.set(c.map((v) => Math.round(v)), 1 + x * 3);
    }
    rows.push(row);
  }
  const crcTable = [...Array(256)].map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(Buffer.concat(rows))), chunk('IEND', Buffer.alloc(0))]);
}

export function seed() {
  const pass = hashPassword(config.demoPassword); // same demo password for everyone (a different salt is not needed for demo users)
  const people = [
    ['Isha Patel', 'isha@taskflow.dev', 'admin', 'Full-stack Developer', '#8b7bff'],
    ['Rohan Mehta', 'rohan@taskflow.dev', 'manager', 'Project Manager', '#4cc9f0'],
    ['Priya Shah', 'priya@taskflow.dev', 'employee', 'UI/UX Designer', '#ff7aa2'],
    ['Arjun Verma', 'arjun@taskflow.dev', 'employee', 'Frontend Developer', '#c6ff3d'],
    ['Sara Khan', 'sara@taskflow.dev', 'employee', 'Backend Developer', '#ffb347'],
    ['Dev Joshi', 'dev@taskflow.dev', 'employee', 'QA Engineer', '#5eead4'],
    ['Neha Iyer', 'neha@taskflow.dev', 'manager', 'Marketing Lead', '#f472b6']
  ];
  const U = {};
  const users = people.map(([name, email, role, title, color], i) => {
    const u = { id: `u_${name.split(' ')[0].toLowerCase()}`, name, email, role, title, color, avatar: '', passHash: pass, tokenVersion: 0, notifyPrefs: {}, createdAt: at(-60 + i) };
    U[name.split(' ')[0].toLowerCase()] = u.id;
    return u;
  });

  const projects = [
    { id: 'p_web', key: 'WEB', name: 'Website Redesign', icon: '🎨', color: '#8b7bff', status: 'active', managerId: U.rohan, memberIds: [U.isha, U.priya, U.arjun, U.sara, U.dev],
      description: 'A complete redesign of the company website: new brand look, faster pages, a blog and a better contact flow.', startDate: day(-24), deadline: day(26), budget: 450000,
      milestones: [
        { id: 'm1', title: 'UI/UX Design', status: 'completed', due: day(-8) },
        { id: 'm2', title: 'Frontend Development', status: 'progress', due: day(8) },
        { id: 'm3', title: 'Backend Development', status: 'progress', due: day(14) },
        { id: 'm4', title: 'Testing', status: 'pending', due: day(20) },
        { id: 'm5', title: 'Deployment', status: 'pending', due: day(26) }
      ] },
    { id: 'p_app', key: 'APP', name: 'Mobile App v2', icon: '📱', color: '#4cc9f0', status: 'active', managerId: U.rohan, memberIds: [U.arjun, U.sara, U.dev, U.priya],
      description: 'Version 2 of the customer app with dark mode, offline support and push notifications.', startDate: day(-12), deadline: day(48), budget: 620000,
      milestones: [{ id: 'm1', title: 'Specs & prototypes', status: 'completed', due: day(-2) }, { id: 'm2', title: 'Core features', status: 'progress', due: day(25) }, { id: 'm3', title: 'Beta release', status: 'pending', due: day(40) }] },
    { id: 'p_mkt', key: 'MKT', name: 'Diwali Campaign', icon: '📣', color: '#ff7aa2', status: 'active', managerId: U.neha, memberIds: [U.priya, U.isha],
      description: 'Festive social media and email campaign with a landing page and offers.', startDate: day(-6), deadline: day(12), budget: 180000,
      milestones: [{ id: 'm1', title: 'Creative concepts', status: 'completed', due: day(-1) }, { id: 'm2', title: 'Content production', status: 'progress', due: day(6) }, { id: 'm3', title: 'Launch', status: 'pending', due: day(12) }] },
    { id: 'p_api', key: 'API', name: 'Public API Platform', icon: '⚙️', color: '#c6ff3d', status: 'active', managerId: U.isha, memberIds: [U.sara, U.dev, U.arjun],
      description: 'Versioned REST API with API keys, rate limits and developer docs for partners.', startDate: day(-30), deadline: day(34), budget: 380000,
      milestones: [{ id: 'm1', title: 'Auth & keys', status: 'completed', due: day(-10) }, { id: 'm2', title: 'Endpoints v1', status: 'progress', due: day(10) }, { id: 'm3', title: 'Docs portal', status: 'pending', due: day(30) }] },
    { id: 'p_ops', key: 'OPS', name: 'Office Setup', icon: '📦', color: '#ffb347', status: 'completed', managerId: U.rohan, memberIds: [U.isha, U.dev],
      description: 'Laptops, Wi-Fi and accounts for the new office.', startDate: day(-45), deadline: day(-15), budget: 90000,
      milestones: [{ id: 'm1', title: 'Hardware', status: 'completed', due: day(-30) }, { id: 'm2', title: 'Accounts & access', status: 'completed', due: day(-16) }] }
  ];

  // [project, title, status, priority, assignee, start, due, tags, subtasks[[t,done]], completedDaysAgo, description]
  const T = [
    ['p_web', 'Design system & style guide', 'done', 'high', 'priya', -24, -16, ['design'], [['Colors & type', 1], ['Buttons & forms', 1], ['Icon set', 1]], 15, 'Tokens, components and usage rules for the new brand.'],
    ['p_web', 'Homepage wireframes', 'done', 'high', 'priya', -20, -12, ['design', 'ux'], [['Desktop', 1], ['Mobile', 1]], 12, ''],
    ['p_web', 'High-fidelity homepage', 'done', 'medium', 'priya', -12, -6, ['design'], [['Hero section', 1], ['Feature grid', 1], ['Footer', 1]], 6, ''],
    ['p_web', 'Set up React + Vite project', 'done', 'medium', 'arjun', -14, -11, ['development'], [['Routing', 1], ['Lint & format', 1]], 10, ''],
    ['p_web', 'Build navigation & header', 'done', 'medium', 'arjun', -9, -5, ['development', 'frontend'], [['Mega menu', 1], ['Mobile drawer', 1]], 4, ''],
    ['p_web', 'Homepage hero animation', 'review', 'medium', 'arjun', -4, 2, ['frontend', 'animation'], [['Scroll effect', 1], ['Reduced-motion fallback', 0]], null, 'Smooth parallax hero that respects prefers-reduced-motion.'],
    ['p_web', 'Blog listing & article pages', 'progress', 'high', 'arjun', -2, 6, ['frontend'], [['Listing grid', 1], ['Article layout', 0], ['Pagination', 0], ['SEO tags', 0]], null, ''],
    ['p_web', 'Contact form with validation', 'todo', 'medium', 'arjun', 3, 9, ['frontend', 'forms'], [['Field checks', 0], ['Success state', 0]], null, ''],
    ['p_web', 'CMS API for blog posts', 'progress', 'high', 'sara', -5, 4, ['backend', 'api'], [['Post model', 1], ['CRUD routes', 1], ['Image upload', 0]], null, 'REST endpoints the blog pages use.'],
    ['p_web', 'Contact form email service', 'todo', 'medium', 'sara', 4, 11, ['backend'], [], null, ''],
    ['p_web', 'Fix broken links on old pages', 'todo', 'low', 'sara', 2, -1, ['bug'], [['Crawl site', 0], ['Add redirects', 0]], null, 'Several old URLs return 404 after the menu change.'],
    ['p_web', 'Cross-browser testing', 'backlog', 'medium', 'dev', 14, 19, ['testing', 'qa'], [['Chrome', 0], ['Safari', 0], ['Firefox', 0], ['Mobile', 0]], null, ''],
    ['p_web', 'Performance audit (Lighthouse 90+)', 'backlog', 'high', 'dev', 15, 20, ['testing', 'performance'], [], null, ''],
    ['p_web', 'Deploy to production', 'backlog', 'urgent', 'isha', 22, 26, ['devops'], [['DNS', 0], ['SSL', 0], ['Monitoring', 0]], null, ''],
    ['p_web', 'Weekly progress update', 'todo', 'low', 'rohan', 0, 1, ['meeting'], [], null, 'Short status update for the client every Friday.'],
    ['p_app', 'Dark mode for all screens', 'progress', 'high', 'arjun', -6, 5, ['mobile', 'ui'], [['Theme tokens', 1], ['Settings toggle', 1], ['Charts', 0]], null, ''],
    ['p_app', 'Offline sync engine', 'progress', 'urgent', 'sara', -8, 3, ['mobile', 'backend'], [['Local DB', 1], ['Conflict handling', 0], ['Retry queue', 0]], null, 'Queue changes while offline and sync them safely later.'],
    ['p_app', 'Push notification service', 'todo', 'high', 'sara', 3, 12, ['backend'], [], null, ''],
    ['p_app', 'Onboarding screens', 'done', 'medium', 'priya', -10, -4, ['design', 'mobile'], [['3 slides', 1], ['Illustrations', 1]], 3, ''],
    ['p_app', 'Login with OTP', 'review', 'high', 'arjun', -5, 0, ['mobile', 'auth'], [['UI', 1], ['API', 1], ['Rate limit', 1]], null, ''],
    ['p_app', 'Crash on Android 12 settings page', 'todo', 'urgent', 'dev', -1, -2, ['bug'], [['Reproduce', 1], ['Find cause', 0]], null, 'App closes when opening Settings on some Android 12 phones.'],
    ['p_app', 'Beta test plan', 'backlog', 'medium', 'dev', 20, 30, ['testing'], [], null, ''],
    ['p_mkt', 'Festive banner designs', 'done', 'high', 'priya', -6, -2, ['design'], [['Instagram', 1], ['Facebook', 1], ['Website', 1]], 2, ''],
    ['p_mkt', 'Campaign landing page', 'progress', 'high', 'isha', -2, 5, ['frontend'], [['Layout', 1], ['Offer timer', 0], ['Tracking', 0]], null, ''],
    ['p_mkt', 'Email newsletter copy', 'todo', 'medium', 'neha', 1, 4, ['content'], [], null, ''],
    ['p_mkt', 'Influencer shortlist', 'review', 'low', 'neha', -3, 1, ['marketing'], [], null, ''],
    ['p_mkt', 'Daily social post', 'todo', 'medium', 'priya', 0, 0, ['social'], [], null, 'Recurring: one festive post every day of the campaign.'],
    ['p_api', 'API key management', 'done', 'high', 'sara', -28, -18, ['backend', 'security'], [['Create/rotate keys', 1], ['Hash stored keys', 1]], 9, ''],
    ['p_api', 'Rate limiting middleware', 'done', 'high', 'sara', -16, -9, ['backend'], [], 7, ''],
    ['p_api', 'Orders endpoints v1', 'progress', 'high', 'sara', -6, 7, ['backend', 'api'], [['List', 1], ['Create', 1], ['Refunds', 0]], null, ''],
    ['p_api', 'Webhook delivery & retries', 'todo', 'medium', 'isha', 5, 15, ['backend'], [], null, ''],
    ['p_api', 'API integration tests', 'todo', 'medium', 'dev', 6, 16, ['testing'], [], null, ''],
    ['p_api', 'Developer docs portal', 'backlog', 'medium', 'arjun', 16, 30, ['docs', 'frontend'], [], null, ''],
    ['p_ops', 'Order laptops', 'done', 'high', 'isha', -45, -38, ['hardware'], [], 38, ''],
    ['p_ops', 'Office Wi-Fi setup', 'done', 'medium', 'dev', -40, -30, ['network'], [], 30, ''],
    ['p_ops', 'Create team accounts', 'done', 'medium', 'isha', -30, -16, ['access'], [], 16, '']
  ];
  const tasks = T.map(([projectId, title, status, priority, who, s, d, tags, subs, doneAgo, description], i) => ({
    id: `t_${i + 1}`, projectId, title, description, status, priority, assigneeId: U[who], reporterId: projects.find((p) => p.id === projectId).managerId,
    startDate: day(s), dueDate: day(d), tags, subtasks: subs.map(([t, done]) => ({ id: sid(), title: t, done: !!done })), dependsOn: [],
    recurring: 'none', reminder: false, estimateHours: [2, 4, 6, 8, 12][i % 5], order: i,
    createdAt: at(Math.min(s, -1) - 2, 9 + (i % 7), (i * 13) % 60), updatedAt: at(-1), completedAt: doneAgo !== null ? at(-doneAgo, 11 + (i % 6), (i * 7) % 60) : null
  }));
  const byTitle = (t) => tasks.find((x) => x.title === t).id;
  // dependencies, recurring, reminders
  tasks.find((t) => t.title === 'Deploy to production').dependsOn = [byTitle('Cross-browser testing'), byTitle('Performance audit (Lighthouse 90+)')];
  tasks.find((t) => t.title === 'Contact form with validation').dependsOn = [byTitle('Build navigation & header')];
  tasks.find((t) => t.title === 'Contact form email service').dependsOn = [byTitle('Contact form with validation')];
  tasks.find((t) => t.title === 'Push notification service').dependsOn = [byTitle('Offline sync engine')];
  Object.assign(tasks.find((t) => t.title === 'Weekly progress update'), { recurring: 'weekly', reminder: true });
  Object.assign(tasks.find((t) => t.title === 'Daily social post'), { recurring: 'daily', reminder: true });
  // a few extra "done" tasks this week so the productivity chart has data
  [['p_web', 'Favicon & social preview images', 'priya', 1], ['p_api', 'Error response format', 'sara', 0], ['p_app', 'App icon refresh', 'priya', 5], ['p_web', 'Footer links', 'arjun', 1], ['p_api', 'Pagination helper', 'sara', 4], ['p_app', 'Fix login keyboard overlap', 'dev', 2], ['p_web', 'SEO meta tags', 'arjun', 3]].forEach(([p, title, who, ago], k) => {
    tasks.push({ id: `t_x${k}`, projectId: p, title, description: '', status: 'done', priority: ['low', 'medium'][k % 2], assigneeId: U[who], reporterId: U.rohan, startDate: day(-ago - 2), dueDate: day(-ago + 1), tags: ['quick-win'], subtasks: [], dependsOn: [], recurring: 'none', reminder: false, estimateHours: 2, order: 100 + k, createdAt: at(-ago - 3), updatedAt: at(-ago), completedAt: at(-ago, 15, 10 + k) });
  });

  const comments = [
    ['Homepage hero animation', 'rohan', 'Looks great! Can we slow the parallax a little on mobile?', -1, 11],
    ['Homepage hero animation', 'arjun', 'Sure, I will reduce it to 40% on small screens and add the reduced-motion fallback.', -1, 12],
    ['Blog listing & article pages', 'priya', 'Article layout spec is in Files → blog-article-spec.txt 👍', -2, 15],
    ['CMS API for blog posts', 'sara', '@Arjun the /posts endpoint is live on staging now.', 0, 9],
    ['Offline sync engine', 'rohan', 'This is blocking push notifications, please keep me posted.', -1, 17],
    ['Crash on Android 12 settings page', 'dev', 'Reproduced on Pixel 4a. Stack trace points to the theme picker.', 0, 10],
    ['Campaign landing page', 'neha', 'Offer ends on the 12th, please make the countdown match.', -1, 14],
    ['Login with OTP', 'dev', 'Tested on 6 devices, works fine. Ready for your review @Rohan.', 0, 11]
  ].map(([title, who, text, d, h], i) => ({ id: `c_${i}`, taskId: byTitle(title), userId: U[who], text, createdAt: at(d, h, i * 5) }));

  const activities = [];
  tasks.forEach((t) => {
    activities.push({ id: db.id(), userId: t.reporterId, action: 'created', text: `created "${t.title}"`, projectId: t.projectId, taskId: t.id, createdAt: t.createdAt });
    if (t.completedAt) activities.push({ id: db.id(), userId: t.assigneeId, action: 'completed', text: `completed "${t.title}"`, projectId: t.projectId, taskId: t.id, createdAt: t.completedAt });
    if (['progress', 'review'].includes(t.status)) activities.push({ id: db.id(), userId: t.assigneeId, action: 'moved', text: `moved "${t.title}" to ${t.status === 'review' ? 'In Review' : 'In Progress'}`, projectId: t.projectId, taskId: t.id, createdAt: at(-1, 10 + (t.order % 8), 20) });
  });
  comments.forEach((c) => { const t = tasks.find((x) => x.id === c.taskId); activities.push({ id: db.id(), userId: c.userId, action: 'commented', text: `commented on "${t.title}"`, projectId: t.projectId, taskId: t.id, createdAt: c.createdAt }); });
  activities.sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1));

  const timelogs = [];
  tasks.filter((t) => t.status !== 'backlog' && t.status !== 'todo').forEach((t, i) => {
    const sessions = 1 + (i % 3);
    for (let k = 0; k < sessions; k++) {
      const start = at(-(k + 1 + (i % 5)), 9 + k * 2, 0);
      const duration = (45 + ((i * 37 + k * 23) % 150)) * 60;
      timelogs.push({ id: db.id(), taskId: t.id, userId: t.assigneeId, start, end: new Date(Date.parse(start) + duration * 1000).toISOString(), duration, createdAt: start });
    }
  });

  const messages = [
    ['general', 'rohan', 'Good morning team! ☀️ Sprint review is on Friday at 4 PM.', -1, 9],
    ['general', 'priya', 'New festive banners are in the Diwali Campaign files 🎉', -1, 11],
    ['general', 'isha', 'Welcome to TaskFlow everyone. Use #channels per project for focused chat.', -1, 12],
    ['general', 'dev', 'QA environment will be down for 15 min at 6 PM for an update.', 0, 10],
    ['p_web', 'rohan', 'Client loved the homepage design! Next: blog pages.', -2, 16],
    ['p_web', 'arjun', 'Blog listing is half done, article page tomorrow.', -1, 18],
    ['p_web', 'sara', '@Arjun CMS endpoints are on staging, docs in the task.', 0, 9],
    ['p_app', 'sara', 'Offline sync: conflict handling is tricky, pairing with @Dev today.', 0, 11],
    ['p_mkt', 'neha', 'Campaign goes live on the 12th. Let’s make it shine ✨', -1, 13],
    ['p_api', 'isha', 'Orders v1 is almost done. Refunds next.', 0, 12]
  ].map(([channel, who, text, d, h], i) => ({ id: `msg_${i}`, channel, userId: U[who], text, createdAt: at(d, h, i * 3) }));

  const notifications = [
    ['assigned', 'New task: Campaign landing page', 'Neha assigned it to you in Diwali Campaign', '#/task/' + byTitle('Campaign landing page'), -1, 'neha', false],
    ['comment', 'New comment on Campaign landing page', 'Offer ends on the 12th, please make the countdown match.', '#/task/' + byTitle('Campaign landing page'), -1, 'neha', false],
    ['status', 'Review needed: Homepage hero animation', 'Arjun moved it to In Review', '#/task/' + byTitle('Homepage hero animation'), -1, 'arjun', false],
    ['deadline', 'Due tomorrow: Webhook delivery & retries', 'Deadline coming up', '#/task/' + byTitle('Webhook delivery & retries'), 0, null, true],
    ['team', 'Sara joined Public API Platform', 'Your invite was accepted', '#/projects/p_api', -5, 'sara', true],
    ['mention', 'Rohan mentioned you in chat', 'Welcome to TaskFlow everyone…', '#/messages', -2, 'rohan', true]
  ].map(([type, title, body, link, d, actor, read], i) => ({ id: `n_${i}`, userId: U.isha, type, title, body, link, read, actorId: actor ? U[actor] : null, createdAt: at(d, 9 + i) }));

  // demo files
  const files = [];
  const addFile = (projectId, taskId, name, mime, buf, who, d) => {
    const ext = name.split('.').pop();
    const diskName = `${crypto.randomBytes(6).toString('base64url')}.${ext}`;
    fs.writeFileSync(path.join(config.filesDir, diskName), buf);
    files.push({ id: db.id('f_'), projectId, taskId, name, size: buf.length, mime, diskName, uploaderId: U[who], createdAt: at(d, 14) });
  };
  addFile('p_web', byTitle('Homepage wireframes'), 'homepage-wireframe.png', 'image/png', demoPng(480, 300), 'priya', -12);
  addFile('p_web', byTitle('Blog listing & article pages'), 'blog-article-spec.txt', 'text/plain', Buffer.from('Blog article page\n- Max width 720px\n- Title 40px, body 18px\n- Reading time under the title\n- Related posts at the end\n'), 'priya', -3);
  addFile('p_web', null, 'sprint-plan.csv', 'text/csv', Buffer.from('Week,Goal\n1,Design sign-off\n2,Header + homepage\n3,Blog + CMS\n4,Testing\n5,Launch\n'), 'rohan', -20);
  addFile('p_mkt', byTitle('Festive banner designs'), 'diwali-banner.png', 'image/png', demoPng(400, 240), 'priya', -2);
  addFile('p_api', null, 'api-guidelines.txt', 'text/plain', Buffer.from('API guidelines\n- Use plural nouns: /orders\n- Return ISO dates\n- Errors: { "error": "message" }\n- Rate limit headers on every response\n'), 'sara', -15);

  db.replaceAll({ users, projects: projects.map((p) => ({ ...p, createdAt: at(-30) })), tasks, comments, activities, timelogs, messages, notifications, files, invites: [], resets: [] });
  console.log(`✔ Demo data created: ${users.length} people, ${projects.length} projects, ${tasks.length} tasks`);
}
