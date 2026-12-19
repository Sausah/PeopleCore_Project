import { spawn } from 'child_process';
import path from 'path';
import { startLocalPostgres } from './local-db.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const children = [];

function spawnService(label, cmd, args, cwd, extraEnv = {}) {
  const child = spawn(cmd, args, {
    cwd,
    env: { ...process.env, ...extraEnv },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  child.stdout.on('data', (d) => process.stdout.write(`[${label}] ${d}`));
  child.stderr.on('data', (d) => process.stderr.write(`[${label}] ${d}`));
  child.on('exit', (code) => {
    if (code !== 0 && code !== null) {
      console.error(`[${label}] exited with code ${code}`);
    }
  });
  children.push(child);
  return child;
}

function runOnce(label, cmd, args, cwd, extraEnv = {}) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, {
      cwd,
      env: { ...process.env, ...extraEnv },
      stdio: 'inherit',
      shell: true,
    });
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`${label} failed (${code})`))));
  });
}

async function waitForUrl(url, retries = 40) {
  for (let i = 0; i < retries; i++) {
    try {
      const r = await fetch(url);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function main() {
  const { server } = await startLocalPostgres();

  const dbEnv = {
    DATABASE_URL:
      'postgresql://peoplecore:peoplecore_dev_password_change_me@127.0.0.1:5432/peoplecore_db?schema=public&pgbouncer=true&connection_limit=1',
    ENABLE_DEMO_SEED: 'true',
  };

  console.log('[dev-stack] Seeding demo accounts and sample HRMS data...');
  await runOnce('seed', 'npx', ['tsx', 'prisma/seed.ts'], ROOT, dbEnv);

  spawnService('payroll', 'python', ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8001'], path.join(ROOT, 'services', 'payroll'));
  spawnService('analytics', 'python', ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8002'], path.join(ROOT, 'services', 'analytics'), dbEnv);
  spawnService('ai', 'python', ['-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8003'], path.join(ROOT, 'services', 'ai'), { ...dbEnv, AI_PROVIDER: 'mock', AI_ENABLED: 'true' });

  await waitForUrl('http://127.0.0.1:8001/health');
  await waitForUrl('http://127.0.0.1:8002/health');
  await waitForUrl('http://127.0.0.1:8003/health');

  spawnService('api', 'node', ['apps/api/dist/server.js'], ROOT, dbEnv);
  await waitForUrl('http://127.0.0.1:4000/api/v1/health');

  spawnService(
    'web',
    'node',
    ['../../node_modules/next/dist/bin/next', 'start', '-p', '3000'],
    path.join(ROOT, 'apps', 'web'),
    {
      NEXT_PUBLIC_API_URL: 'http://localhost:4000/api/v1',
      NEXT_PUBLIC_SHOW_DEMO_CREDENTIALS: 'true',
      NEXT_PUBLIC_AI_ENABLED: 'true',
    }
  );
  await waitForUrl('http://127.0.0.1:3000/api/health');

  console.log('PEOPLECORE_STACK_READY http://localhost:3000');

  const shutdown = async () => {
    for (const c of children) {
      c.kill('SIGTERM');
    }
    await server.stop().catch(() => {});
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[dev-stack] Fatal error:', err);
  process.exit(1);
});
