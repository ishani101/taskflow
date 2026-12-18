// TaskFlow API server.
import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cors from 'cors';
import { config } from './config.js';
import * as db from './db.js';
import { requireAuth } from './auth.js';
import { connect } from './realtime.js';
import { HttpError } from './services.js';
import authRoutes from './routes/auth.js';
import workRoutes, { startReminderJob } from './routes/work.js';
import teamRoutes from './routes/team.js';
import aiChatRoutes from './routes/ai-chat.js';
import { seed } from './seed.js';

if (!db.load()) {
  if (config.seedDemo) seed();
  else db.flush();
}

const app = express();
app.use(cors({ origin: config.corsOrigin }));
app.use(express.json({ limit: '9mb' })); // room for one 5 MB file sent as base64

// small security headers for every response
app.use((req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  res.set('Referrer-Policy', 'same-origin');
  next();
});

/** lets route handlers throw HttpError (or return a promise) and still answer with clean JSON */
const wrap = (fn) => (req, res, next) => {
  try {
    const r = fn(req, res, next);
    if (r && typeof r.catch === 'function') r.catch(next);
  } catch (e) {
    next(e);
  }
};

app.get('/api/health', (req, res) => res.json({ ok: true, users: db.all('users').length, projects: db.all('projects').length }));
app.get('/api/events', requireAuth, connect);
app.use('/avatars', express.static(config.avatarsDir, { maxAge: '7d', setHeaders: (res) => res.set('Content-Security-Policy', "default-src 'none'") }));

authRoutes(app, wrap);
workRoutes(app, wrap);
teamRoutes(app, wrap);
aiChatRoutes(app, wrap);

app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// production (`npm run prod`): this server also serves the built website
if (fs.existsSync(config.distDir)) {
  app.use(express.static(config.distDir));
  app.get(/^\/(?!api|files|avatars).*/, (req, res) => res.sendFile(path.join(config.distDir, 'index.html')));
} else {
  app.get('/', (req, res) => {
    res.set('Content-Type', 'text/plain; charset=utf-8');
    res.end('TaskFlow API is running. Open the app at http://localhost:5173 (run "npm start" in the project folder).');
  });
}

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof HttpError) return res.status(err.status).json({ error: err.message });
  if (err?.type === 'entity.too.large') return res.status(413).json({ error: 'That upload is too large' });
  console.error(err);
  res.status(500).json({ error: 'Something went wrong on the server' });
});

startReminderJob();
const server = app.listen(config.port, () => {
  console.log(`✔ TaskFlow API on http://localhost:${config.port}`);
  if (config.seedDemo) console.log(`  Demo login: isha@taskflow.dev / ${config.demoPassword}  (admin)`);
});
server?.on?.('error', (err) => {
  if (err.code === 'EADDRINUSE') console.error(`✖ Port ${config.port} is already in use. Another TaskFlow server is probably running: close that terminal (Ctrl + C) and try again.`);
  else console.error(err);
  process.exit(1);
});

// save the database before the process stops
for (const sig of ['SIGINT', 'SIGTERM']) process.on(sig, () => { db.flush(); process.exit(0); });
