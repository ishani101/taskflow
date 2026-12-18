// `npm start` from the project root:
// 1. starts the backend (http://localhost:5100)
// 2. waits until it answers
// 3. starts the frontend dev server, which opens the app in Google Chrome
import { spawn } from 'node:child_process';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backendDir = path.join(root, 'backend');
const frontendDir = path.join(root, 'frontend');
const children = [];

// Install missing packages automatically, so "npm start" works from the
// project root or from the frontend folder.
const npmCli = process.env.npm_execpath;
function installIn(dir) {
  return new Promise((resolve) => {
    console.log(`\n▶ Installing packages in ${path.basename(dir)}/ (first run only)…`);
    const child = spawn(process.execPath, [npmCli, 'install'], { cwd: dir, stdio: 'inherit', env: process.env });
    child.on('exit', (code) => resolve(code === 0));
  });
}
for (const dir of [backendDir, frontendDir]) {
  if (fs.existsSync(path.join(dir, 'node_modules'))) continue;
  if (!npmCli || !(await installIn(dir))) {
    console.error(`\n✖ Packages missing in ${path.basename(dir)}/. Run "npm install" in the project root first.\n`);
    process.exit(1);
  }
}

// Everything runs through Node itself (no shell), so paths with spaces such as
// "C:\Program Files\nodejs\node.exe" work on Windows too.
function run(name, args, cwd) {
  const child = spawn(process.execPath, args, { cwd, stdio: 'inherit', env: process.env });
  child.on('exit', (code) => {
    if (code !== 0 && code !== null) console.error(`\n✖ ${name} stopped (exit code ${code})`);
    shutdown();
  });
  children.push(child);
  return child;
}

async function waitForBackend(url, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return true;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 400));
  }
  return false;
}

let stopping = false;
function shutdown() {
  if (stopping) return;
  stopping = true;
  for (const child of children) if (!child.killed) child.kill('SIGINT');
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

console.log('\n▶ Starting TaskFlow API…');
run('Backend', ['--watch', 'src/server.js'], backendDir);

const ok = await waitForBackend('http://localhost:5100/api/health');
if (!ok) console.warn('⚠ Backend is slow to start; opening the app anyway.');

console.log('▶ Starting the dashboard and opening Chrome…\n');
const viteBin = path.join(frontendDir, 'node_modules', 'vite', 'bin', 'vite.js');
run('Frontend', [viteBin, '--open'], frontendDir);
