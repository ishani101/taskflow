// A small JSON-file database. Every collection is an array of plain objects.
// Writes are batched and done atomically (write temp file, then rename) so the file never ends up half-written.
import fs from 'node:fs';
import crypto from 'node:crypto';
import { config } from './config.js';

export const COLLECTIONS = ['users', 'projects', 'tasks', 'comments', 'notifications', 'activities', 'timelogs', 'messages', 'files', 'invites', 'resets'];

let data = Object.fromEntries(COLLECTIONS.map((c) => [c, []]));

export function load() {
  try {
    const parsed = JSON.parse(fs.readFileSync(config.dbFile, 'utf8'));
    for (const c of COLLECTIONS) data[c] = Array.isArray(parsed[c]) ? parsed[c] : [];
    return true;
  } catch {
    return false; // first start
  }
}

let timer = null;
export function save() {
  clearTimeout(timer);
  timer = setTimeout(flush, 150);
}
export function flush() {
  clearTimeout(timer);
  const tmp = `${config.dbFile}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, config.dbFile);
}

export const id = (prefix = '') => prefix + crypto.randomBytes(6).toString('base64url');
export const now = () => new Date().toISOString();

export const all = (c) => data[c];
export const find = (c, fn) => data[c].find(fn);
export const filter = (c, fn) => data[c].filter(fn);
export const get = (c, itemId) => data[c].find((x) => x.id === itemId);

export function insert(c, doc) {
  const row = { createdAt: now(), ...doc };
  if (!row.id) row.id = id();
  data[c].push(row);
  save();
  return row;
}
export function update(c, itemId, patch) {
  const row = get(c, itemId);
  if (!row) return null;
  Object.assign(row, patch, { updatedAt: now() });
  save();
  return row;
}
export function remove(c, fn) {
  const before = data[c].length;
  data[c] = data[c].filter((x) => !fn(x));
  if (data[c].length !== before) save();
  return before - data[c].length;
}
export function replaceAll(next) {
  data = Object.fromEntries(COLLECTIONS.map((c) => [c, next[c] || []]));
  flush();
}
