// One command for the real-app web flows: starts the pinned Gitea image in
// Docker, creates the e2e admin user, runs `test:real-apps`, and removes the
// container again. Works on Windows, macOS and Linux (needs Docker running).
//
//   npm run test:real-apps:local                 start Gitea, run all real-app flows, stop
//   npm run test:real-apps:local -- --grep @gitea   extra arguments go to Playwright
//   node scripts/real-apps.mjs start | stop      only start or remove Gitea (CI uses start)
//
// Settings (environment variables): GITEA_PORT (default 3000) and
// E2E_GITEA_PASSWORD (default: the throwaway CI password below).
import { spawnSync } from 'node:child_process';

export const GITEA_IMAGE = 'gitea/gitea:28.4.0';
const CONTAINER = 'plainstep-gitea';
const PORT = process.env.GITEA_PORT ?? '3000';
const URL = `http://localhost:${PORT}`;
// A throwaway password for a container that only lives during the test run.
const PASSWORD = process.env.E2E_GITEA_PASSWORD ?? 'e2e-Passw0rd!';
const shell = process.platform === 'win32';

function run(cmd, args, { check = true, quiet = false, env } = {}) {
  const r = spawnSync(cmd, args, { stdio: quiet ? 'pipe' : 'inherit', shell, env: env ?? process.env, encoding: 'utf8' });
  if (r.error) throw r.error;
  if (check && r.status !== 0) throw new Error(`${cmd} ${args[0]} failed (exit ${r.status})${quiet ? `:\n${r.stderr}` : ''}`);
  return r;
}

function dockerAvailable() {
  const r = spawnSync('docker', ['info'], { stdio: 'pipe', shell });
  return !r.error && r.status === 0;
}

async function waitForGitea() {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(`${URL}/api/healthz`)).ok) return;
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 2000));
  }
  throw new Error(`Gitea did not answer on ${URL} within 2 minutes`);
}

export async function start() {
  if (!dockerAvailable()) {
    throw new Error('Docker is not running. Start Docker Desktop (Windows/macOS) or the Docker service, then try again.');
  }
  stop({ quiet: true });
  console.log(`Starting ${GITEA_IMAGE} on ${URL} ...`);
  run('docker', [
    'run', '-d', '--name', CONTAINER, '-p', `${PORT}:3000`,
    '-e', 'GITEA__security__INSTALL_LOCK=true',
    '-e', 'GITEA__database__DB_TYPE=sqlite3',
    '-e', `GITEA__server__ROOT_URL=${URL}/`,
    '-e', 'GITEA__service__DISABLE_REGISTRATION=true',
    GITEA_IMAGE,
  ], { quiet: true });
  await waitForGitea();
  // The command line holds the password, so its output is never printed.
  const created = spawnSync('docker', [
    'exec', '-u', 'git', CONTAINER, 'gitea', 'admin', 'user', 'create', '--admin',
    '--username', 'e2e', '--password', PASSWORD, '--email', 'e2e@example.com', '--must-change-password=false',
  ], { stdio: 'ignore', shell });
  if (created.error || created.status !== 0) {
    throw new Error(`Could not create the e2e user in Gitea (exit ${created.status}). See: docker logs ${CONTAINER}`);
  }
  console.log('Gitea is ready (user e2e).');
}

export function stop({ quiet = false } = {}) {
  const r = run('docker', ['rm', '-f', CONTAINER], { check: false, quiet: true });
  if (!quiet && r.status === 0) console.log('Removed the Gitea container.');
}

async function main(argv) {
  const [command, ...rest] = argv;
  if (command === 'start') return start();
  if (command === 'stop') return stop();
  const playwrightArgs = command === 'test' ? rest : argv;
  await start();
  try {
    const env = { ...process.env, GITEA_URL: URL, E2E_GITEA_PASSWORD: PASSWORD };
    const r = run('npx', ['playwright', 'test', '--project=real-apps', ...playwrightArgs], { check: false, env });
    process.exitCode = r.status ?? 1;
  } finally {
    stop();
  }
}

main(process.argv.slice(2)).catch((err) => {
  console.error(err.message ?? err);
  stop({ quiet: true });
  process.exitCode = 1;
});
