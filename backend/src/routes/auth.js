import fs from 'node:fs';
import path from 'node:path';
import * as db from '../db.js';
import { config } from '../config.js';
import { checkPassword, clearFailures, hashPassword, hashToken, publicUser, randomToken, recordFailure, requireAuth, signToken, tooManyAttempts } from '../auth.js';
import { broadcast } from '../realtime.js';
import { fail, logActivity, notify, str } from '../services.js';

const COLORS = ['#8b7bff', '#4cc9f0', '#c6ff3d', '#ff7aa2', '#ffb347', '#5eead4', '#a78bfa', '#f472b6'];
const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
function checkNewPassword(p) {
  if (String(p || '').length < 8) fail(400, 'Password must be at least 8 characters');
  if (!/[A-Za-z]/.test(p) || !/\d/.test(p)) fail(400, 'Password needs at least one letter and one number');
}
const session = (u) => ({ token: signToken(u), user: publicUser(u) });

export default function authRoutes(app, wrap) {
  // Public info about an invite link (shown on the sign-up page)
  app.get('/api/invites/:token', wrap((req, res) => {
    const inv = db.find('invites', (i) => i.tokenHash === hashToken(req.params.token) && !i.usedAt);
    if (!inv || Date.parse(inv.expiresAt) < Date.now()) fail(404, 'This invite link is not valid any more');
    const p = inv.projectId ? db.get('projects', inv.projectId) : null;
    const by = db.get('users', inv.createdBy);
    res.json({ email: inv.email, role: inv.role, project: p ? { id: p.id, name: p.name } : null, invitedBy: by?.name || '' });
  }));

  app.post('/api/auth/register', wrap((req, res) => {
    const name = str(req.body.name, 60);
    const email = str(req.body.email, 120).toLowerCase();
    const password = String(req.body.password || '');
    if (name.length < 2) fail(400, 'Please enter your name');
    if (!isEmail(email)) fail(400, 'Please enter a valid email');
    checkNewPassword(password);
    if (db.find('users', (u) => u.email === email)) fail(409, 'An account with this email already exists');

    // invite link → role + project from the invite; no invite → employee (first user ever becomes admin)
    let invite = null;
    if (req.body.invite) {
      invite = db.find('invites', (i) => i.tokenHash === hashToken(req.body.invite) && !i.usedAt);
      if (!invite || Date.parse(invite.expiresAt) < Date.now()) fail(400, 'This invite link is not valid any more');
      if (invite.email && invite.email !== email) fail(400, `This invite is for ${invite.email}`);
    }
    const role = db.all('users').length === 0 ? 'admin' : invite?.role || 'employee';
    const user = db.insert('users', {
      name, email, role, title: '', avatar: '', passHash: hashPassword(password), tokenVersion: 0,
      color: COLORS[db.all('users').length % COLORS.length], notifyPrefs: {}
    });
    if (invite) {
      db.update('invites', invite.id, { usedAt: db.now(), usedBy: user.id });
      if (invite.projectId) {
        const p = db.get('projects', invite.projectId);
        if (p && !p.memberIds.includes(user.id)) {
          db.update('projects', p.id, { memberIds: [...p.memberIds, user.id] });
          broadcast('project', db.get('projects', p.id), { projectId: p.id });
          logActivity(user, 'joined', `joined ${p.name}`, { projectId: p.id });
          notify(invite.createdBy, { type: 'team', title: `${name} joined ${p.name}`, body: 'Your invite was accepted', link: `#/projects/${p.id}` }, user);
        }
      }
    }
    broadcast('user', publicUser(user));
    res.status(201).json(session(user));
  }));

  app.post('/api/auth/login', wrap((req, res) => {
    const email = str(req.body.email, 120).toLowerCase();
    const key = `${req.ip}|${email}`;
    if (tooManyAttempts(key)) fail(429, 'Too many attempts. Please wait 10 minutes.');
    const user = db.find('users', (u) => u.email === email);
    // always run the password check, so the response time doesn't reveal which emails exist
    const ok = checkPassword(req.body.password, user?.passHash || 'scrypt$AAAA$AAAA');
    if (!user || !ok || user.disabled) {
      recordFailure(key);
      fail(401, 'Wrong email or password');
    }
    clearFailures(key);
    db.update('users', user.id, { lastLogin: db.now() });
    res.json(session(user));
  }));

  // Forgot password: makes a one-hour reset link. There is no email server in this project,
  // so the link is printed in the backend terminal (connect an email service for production).
  app.post('/api/auth/forgot', wrap((req, res) => {
    const email = str(req.body.email, 120).toLowerCase();
    const user = db.find('users', (u) => u.email === email);
    if (user) {
      const token = randomToken();
      db.remove('resets', (r) => r.userId === user.id);
      db.insert('resets', { userId: user.id, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + 3600_000).toISOString() });
      console.log(`\n🔑 Password reset link for ${email} (valid 1 hour):\n   ${config.appUrl}/#/reset?token=${token}\n`);
    }
    // same answer either way, so nobody can find out which emails have accounts
    res.json({ ok: true, message: 'If that email has an account, a reset link was created. (Demo: the link is printed in the backend terminal.)' });
  }));

  app.post('/api/auth/reset', wrap((req, res) => {
    const r = db.find('resets', (x) => x.tokenHash === hashToken(req.body.token));
    if (!r || Date.parse(r.expiresAt) < Date.now()) fail(400, 'This reset link has expired. Please ask for a new one.');
    checkNewPassword(req.body.password);
    const user = db.get('users', r.userId);
    db.update('users', user.id, { passHash: hashPassword(req.body.password), tokenVersion: (user.tokenVersion || 0) + 1 });
    db.remove('resets', (x) => x.userId === user.id);
    res.json(session(db.get('users', user.id)));
  }));

  app.get('/api/auth/me', requireAuth, (req, res) => res.json({ user: publicUser(req.user), notifyPrefs: req.user.notifyPrefs || {} }));

  app.put('/api/auth/me', requireAuth, wrap((req, res) => {
    const patch = {};
    if (req.body.name !== undefined) { patch.name = str(req.body.name, 60); if (patch.name.length < 2) fail(400, 'Name is too short'); }
    if (req.body.title !== undefined) patch.title = str(req.body.title, 60);
    if (req.body.notifyPrefs && typeof req.body.notifyPrefs === 'object') {
      patch.notifyPrefs = Object.fromEntries(Object.entries(req.body.notifyPrefs).map(([k, v]) => [str(k, 30), !!v]));
    }
    const u = db.update('users', req.user.id, patch);
    broadcast('user', publicUser(u));
    res.json({ user: publicUser(u), notifyPrefs: u.notifyPrefs || {} });
  }));

  app.put('/api/auth/password', requireAuth, wrap((req, res) => {
    if (!checkPassword(req.body.current, req.user.passHash)) fail(400, 'Your current password is not correct');
    checkNewPassword(req.body.password);
    const u = db.update('users', req.user.id, { passHash: hashPassword(req.body.password), tokenVersion: (req.user.tokenVersion || 0) + 1 });
    res.json(session(u)); // other devices are logged out, this one gets a fresh token
  }));

  // Profile picture: a small image sent as a data URL (the browser crops it to 256×256 first)
  app.post('/api/auth/avatar', requireAuth, wrap((req, res) => {
    const m = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/.exec(String(req.body.image || ''));
    if (!m) fail(400, 'Please choose a PNG, JPG or WebP image');
    const buf = Buffer.from(m[2], 'base64');
    if (buf.length > 600 * 1024) fail(400, 'Image is too large');
    const name = `${req.user.id}-${Date.now()}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`;
    fs.writeFileSync(path.join(config.avatarsDir, name), buf);
    if (req.user.avatar?.startsWith('/avatars/')) fs.rm(path.join(config.avatarsDir, path.basename(req.user.avatar)), { force: true }, () => {});
    const u = db.update('users', req.user.id, { avatar: `/avatars/${name}` });
    broadcast('user', publicUser(u));
    res.json({ user: publicUser(u) });
  }));
  app.delete('/api/auth/avatar', requireAuth, wrap((req, res) => {
    if (req.user.avatar?.startsWith('/avatars/')) fs.rm(path.join(config.avatarsDir, path.basename(req.user.avatar)), { force: true }, () => {});
    const u = db.update('users', req.user.id, { avatar: '' });
    broadcast('user', publicUser(u));
    res.json({ user: publicUser(u) });
  }));
}
