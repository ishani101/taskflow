// Passwords: scrypt (built into Node, memory-hard like bcrypt) with a random salt per user.
// Sessions: signed tokens (HMAC-SHA256) holding the user id and an expiry time.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { config } from './config.js';
import * as db from './db.js';

// AUTH_SECRET from .env, otherwise a random one saved in data/.secret (kept across restarts, never committed)
function loadSecret() {
  if (config.authSecret) return config.authSecret;
  const file = path.join(config.dataDir, '.secret');
  try { return fs.readFileSync(file, 'utf8').trim(); } catch { /* first run */ }
  const s = crypto.randomBytes(32).toString('hex');
  fs.writeFileSync(file, s, { mode: 0o600 });
  return s;
}
const secret = loadSecret();

export function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}
export function checkPassword(password, stored) {
  try {
    const [, salt, hash] = String(stored).split('$');
    const expected = Buffer.from(hash, 'base64');
    const actual = crypto.scryptSync(String(password), Buffer.from(salt, 'base64'), expected.length, { N: 16384, r: 8, p: 1 });
    return crypto.timingSafeEqual(actual, expected);
  } catch {
    return false;
  }
}

const sign = (data) => crypto.createHmac('sha256', secret).update(data).digest('base64url');
export function signToken(user) {
  // `v` lets us log a user out everywhere by bumping their tokenVersion (e.g. after a password change)
  const payload = Buffer.from(JSON.stringify({ sub: user.id, v: user.tokenVersion || 0, exp: Date.now() + config.sessionHours * 3600_000 })).toString('base64url');
  return `${payload}.${sign(payload)}`;
}
export function verifyToken(token) {
  if (typeof token !== 'string' || !token.includes('.')) return null;
  const [payload, sig] = token.split('.');
  const good = Buffer.from(sign(payload));
  const given = Buffer.from(String(sig));
  if (good.length !== given.length || !crypto.timingSafeEqual(good, given)) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (data.exp < Date.now()) return null;
    const user = db.get('users', data.sub);
    if (!user || user.disabled || (user.tokenVersion || 0) !== data.v) return null;
    return user;
  } catch {
    return null;
  }
}

/** random token for invites and password resets; only its hash is stored */
export const randomToken = () => crypto.randomBytes(24).toString('base64url');
export const hashToken = (t) => crypto.createHash('sha256').update(String(t)).digest('hex');

// ---------- brute-force protection: 8 failed logins per IP+email in 10 minutes ----------
const attempts = new Map();
export function tooManyAttempts(key) {
  const e = attempts.get(key);
  return !!e && Date.now() - e.first < 10 * 60_000 && e.count >= 8;
}
export function recordFailure(key) {
  const e = attempts.get(key);
  if (!e || Date.now() - e.first > 10 * 60_000) attempts.set(key, { first: Date.now(), count: 1 });
  else e.count++;
}
export const clearFailures = (key) => attempts.delete(key);

// ---------- middleware ----------
export function requireAuth(req, res, next) {
  const h = req.headers.authorization || '';
  const token = h.startsWith('Bearer ') ? h.slice(7) : req.query.token; // EventSource / downloads can't send headers
  const user = verifyToken(token);
  if (!user) return res.status(401).json({ error: 'Please log in again' });
  req.user = user;
  next();
}
export const requireRole = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'You do not have permission to do this' });

/** the safe, public part of a user (never the password hash) */
export const publicUser = (u) => u && ({ id: u.id, name: u.name, email: u.email, role: u.role, title: u.title || '', avatar: u.avatar || '', color: u.color, lastSeen: u.lastSeen || null, createdAt: u.createdAt });
