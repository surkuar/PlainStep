// Packs PlainStep the way npm would publish it, installs the tarball into a
// fresh project and checks it from the outside: contents, CLI and one real
// flow run in Chromium.
//
//   npm run test:package
//
// Set PLAINSTEP_SKIP_BROWSER=1 to skip the browser run, or
// PLAINSTEP_CHROMIUM=/path/to/chrome to use an installed Chromium.
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const repo = process.cwd();
const npm = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const npx = process.platform === 'win32' ? 'npx.cmd' : 'npx';
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const shell = process.platform === 'win32';

function run(cmd, args, cwd, { expectFail = false } = {}) {
  const r = spawnSync(cmd, args, {
    cwd,
    encoding: 'utf8',
    shell,
    // npm 12 prints notices around npx output, which the checks below read.
    env: { ...process.env, npm_config_loglevel: 'warn' },
  });
  const out = `${r.stdout}${r.stderr}`;
  if (expectFail ? r.status === 0 : r.status !== 0) {
    throw new Error(`${cmd} ${args.join(' ')} ${expectFail ? 'should have failed' : `failed (${r.status})`}:\n${out}`);
  }
  return out;
}
function check(ok, what) {
  if (!ok) throw new Error(`FAILED: ${what}`);
  console.log(`ok - ${what}`);
}

// 1. Pack and check what goes into the package.
// npm 11 prints a list here, npm 12 an object keyed by package name.
const [packed] = Object.values(JSON.parse(execFileSync(npm, ['pack', '--json', '--silent'], { cwd: repo, encoding: 'utf8', shell })));
const files = packed.files.map((f) => f.path);
check(files.includes('dist/index.js') && files.includes('dist/cli.js'), 'package has the compiled runner and CLI');
check(files.includes('dist/flow.schema.json'), 'package has flow.schema.json');
check(files.includes('LICENSE') && files.includes('README.md'), 'package has LICENSE and README');
const leaked = files.filter((f) => /^(web|mobile|reporting|\.github)\//.test(f) || f.endsWith('.ts') && !f.endsWith('.d.ts'));
check(leaked.length === 0, `package has no source, demo or CI files${leaked.length ? `: ${leaked.join(', ')}` : ''}`);
const tarball = path.join(repo, packed.filename);

// 2. Install it in a fresh project.
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'plainstep-pkg-'));
fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ name: 'try-plainstep', private: true }));
// The same Playwright version as this repo, so CI's cached browser fits.
const pw = JSON.parse(fs.readFileSync('node_modules/@playwright/test/package.json', 'utf8')).version;
run(npm, ['install', '--no-audit', '--no-fund', tarball, `@playwright/test@${pw}`], dir);
check(true, `installed ${packed.filename} with @playwright/test@${pw}`);

// 3. The CLI.
check(run(npx, ['plainstep', '--version'], dir).trim() === pkg.version, 'plainstep --version');
run(npx, ['plainstep', 'init'], dir);
check(fs.existsSync(path.join(dir, 'flows', '01_example.yaml')), 'plainstep init adds a sample flow');
check(fs.existsSync(path.join(dir, 'tests', 'plainstep.spec.ts')), 'plainstep init adds a spec file');
const configFile = path.join(dir, 'playwright.config.ts');
check(fs.readFileSync(configFile, 'utf8').includes('actionTimeout'), 'plainstep init adds a Playwright config with an actionTimeout');
fs.renameSync(configFile, path.join(dir, 'playwright.config.mjs'));
run(npx, ['plainstep', 'init'], dir);
check(!fs.existsSync(configFile), 'plainstep init keeps an existing Playwright config');
fs.rmSync(path.join(dir, 'playwright.config.mjs'));
check(run(npx, ['plainstep', 'lint'], dir).includes('1 of 1 file(s) OK'), 'plainstep lint passes the sample flow');
fs.writeFileSync(path.join(dir, 'flows', '02_typo.yaml'), 'name: Typo\nsteps:\n  - tapp: Login\n');
const bad = run(npx, ['plainstep', 'lint'], dir, { expectFail: true });
check(bad.includes('02_typo.yaml') && bad.includes('did you mean "tap"'), 'plainstep lint reports a typo and fails');
fs.rmSync(path.join(dir, 'flows', '02_typo.yaml'));
check(fs.existsSync(run(npx, ['plainstep', 'schema'], dir).trim()), 'plainstep schema prints a real path');

// 4. Run flows in a browser, from a local page (no network needed).
if (process.env.PLAINSTEP_SKIP_BROWSER) {
  console.log('skip - browser run (PLAINSTEP_SKIP_BROWSER is set)');
} else {
  const page = encodeURIComponent('<label>Name <input></label><button onclick="document.body.append(\'Hello \' + document.querySelector(\'input\').value)">Greet</button>');
  fs.mkdirSync(path.join(dir, 'local', 'common'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'local', 'common', 'open.yaml'), `name: Open the page\nsteps:\n  - open: "data:text/html,${page}"\n`);
  fs.writeFileSync(
    path.join(dir, 'local', '01_greet.yaml'),
    'name: Visitor is greeted\ntags: [smoke]\nenv:\n  WHO: Ada\nsteps:\n  - runFlow: common/open.yaml\n  - fill: { field: Name, value: "${WHO}" }\n  - tap: Greet\n  - see: { text: Hello Ada, exact: false }\n',
  );
  fs.writeFileSync(
    path.join(dir, 'tests', 'plainstep.spec.ts'),
    "import { defineFlowTests } from 'plainstep';\ndefineFlowTests({ dir: 'local' });\n",
  );
  const exe = process.env.PLAINSTEP_CHROMIUM;
  fs.writeFileSync(
    path.join(dir, 'playwright.config.ts'),
    `import { defineConfig } from '@playwright/test';\nexport default defineConfig({ testDir: 'tests', use: { launchOptions: ${exe ? `{ executablePath: ${JSON.stringify(exe)} }` : '{}'} } });\n`,
  );
  if (!exe) run(npx, ['playwright', 'install', 'chromium'], dir);
  const out = run(npx, ['playwright', 'test', '--reporter=list'], dir);
  check(out.includes('Visitor is greeted') && out.includes('1 passed'), 'a flow from the installed package runs in Chromium');

  // No actionTimeout in this config: the step must still fail with its own error, not the test timeout.
  const blocked = encodeURIComponent('<button>Save</button><div style="position:fixed;inset:0">Loading</div>');
  fs.writeFileSync(
    path.join(dir, 'local', '02_blocked.yaml'),
    `name: Blocked\nsteps:\n  - open: "data:text/html,${blocked}"\n  - tap: Save\n`,
  );
  const report = run(npx, ['playwright', 'test', '--reporter=json', '--timeout=8000', '-g', 'Blocked'], dir, { expectFail: true });
  const { results } = JSON.parse(report).suites[0].specs[0].tests[0];
  const failed = results[0].steps?.find((s) => s.error);
  check(failed?.title === 'tap: Save' && failed.error.message.includes('intercepts pointer events'), 'a blocked step fails with its name and the reason');
}

// 5. A secret must not end up in the report, whether the flow passes or fails.
if (!process.env.PLAINSTEP_SKIP_BROWSER) {
  const secret = 'pkg-Secret-4711';
  const form = encodeURIComponent('<label>Password <input type="password"></label>');
  const flow = (name, last) =>
    `name: ${name}\nsteps:\n  - open: "data:text/html,${form}"\n  - fill: { field: Password, value: "\${PASSWORD}" }\n  - see: ${last}\n`;
  fs.writeFileSync(path.join(dir, 'local', '02_passes.yaml'), flow('Secret passes', 'Password'));
  fs.writeFileSync(path.join(dir, 'local', '03_fails.yaml'), flow('Secret fails', 'Not on the page'));
  process.env.E2E_PASSWORD = secret;
  // Prints every step, also the ones Playwright adds itself, which is what the HTML report shows.
  fs.writeFileSync(
    path.join(dir, 'steps-reporter.cjs'),
    "module.exports = class { onStepEnd(t, r, s) { console.log('step:', s.title, s.error?.message ?? ''); } };\n",
  );
  const output = run(npx, ['playwright', 'test', '--grep', 'Secret', '--reporter=list,./steps-reporter.cjs'], dir, { expectFail: true });
  check(output.includes('1 passed') && output.includes('1 failed'), 'one secret flow passes and one fails, as planned');
  check(output.includes('step: fill: {"field":"Password","value":"${PASSWORD}"}'), 'the step title shows the variable name');
  const saved = fs
    .readdirSync(path.join(dir, 'test-results'), { recursive: true, encoding: 'utf8' })
    .filter((f) => f.endsWith('.md'))
    .map((f) => fs.readFileSync(path.join(dir, 'test-results', f), 'utf8'));
  check(saved.length > 0, "the failed flow saved the page's content");
  check(![output, ...saved].some((text) => text.includes(secret)), 'the secret is not in the output, the steps or the saved page');
}

fs.rmSync(tarball);
fs.rmSync(dir, { recursive: true, force: true });
console.log('\nPackage checks passed.');
