import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Tiny .env loader (no extra package). Real environment variables always win.
const here = path.dirname(fileURLToPath(import.meta.url));
try {
  const text = fs.readFileSync(path.join(here, '..', '.env'), 'utf8');
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (!m || m[1] in process.env) continue;
    process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, '$2');
  }
} catch {
  /* no .env file: defaults below are used */
}

const int = (v, d) => (Number.isFinite(Number.parseInt(v, 10)) ? Number.parseInt(v, 10) : d);
const DATA_DIR = path.resolve(here, '..', process.env.DATA_DIR || 'data');

export const config = {
  port: int(process.env.PORT, 5100),
  dataDir: DATA_DIR,
  dbFile: path.join(DATA_DIR, 'taskflow-db.json'),
  filesDir: path.join(DATA_DIR, 'files'),
  avatarsDir: path.join(DATA_DIR, 'avatars'),
  distDir: path.resolve(here, '..', '..', 'frontend', 'dist'),
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  appUrl: process.env.APP_URL || 'http://localhost:5173',
  authSecret: process.env.AUTH_SECRET || '',
  sessionHours: Math.max(1, int(process.env.SESSION_HOURS, 24 * 7)),
  seedDemo: (process.env.SEED_DEMO ?? 'true') !== 'false',
  demoPassword: process.env.DEMO_PASSWORD || 'taskflow123',
  maxFileBytes: int(process.env.MAX_FILE_MB, 5) * 1024 * 1024,
  // Optional: real AI for the Project Assistant. Without a key a built-in helper is used.
  anthropicKey: process.env.ANTHROPIC_API_KEY || '',
  aiModel: process.env.AI_MODEL || 'claude-haiku-5-5'
};

for (const dir of [config.dataDir, config.filesDir, config.avatarsDir]) fs.mkdirSync(dir, { recursive: true });
