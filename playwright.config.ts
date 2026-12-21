import { defineConfig, devices } from '@playwright/test';

/**
 * Projects in this config:
 *  - "web":      developer-written TypeScript tests (web/tests)
 *  - "codeless": plain-YAML flows written by QA / PMs (web/codeless/flows)
 *  - "real-apps": the same YAML flows against real open-source apps
 *                 (web/codeless/apps/<app>), each with its own base URL.
 *                 Runs in real-apps.yml (npm run test:real-apps).
 *  - "lint-flows": checks every YAML flow against flow.schema.json, no browser
 *                 (npm run lint:flows).
 *  - "web-firefox", "web-webkit", "web-mobile" and the matching "codeless-*":
 *                 the same tests in Firefox, WebKit (Safari) and on a Pixel 7
 *                 screen. Run nightly (npm run test:web:all-browsers).
 */
/**
 * The real-app and flow-check runs keep their results apart from the web
 * results, so neither deletes nor replaces them. The main process picks the
 * suite from --project; workers inherit it through the environment.
 */
function reportSuffix(): string {
  const args = process.argv.join(' ');
  const projects = new Set([...args.matchAll(/--project[= ](\S+)/g)].map((m) => m[1]));
  const [only] = projects;
  return projects.size === 1 && (only === 'real-apps' || only === 'lint-flows') ? `-${only}` : '';
}
const suffix = (process.env.REPORT_SUFFIX ??= reportSuffix());

export default defineConfig({
  outputDir: `test-results${suffix}`,
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: `playwright-report${suffix}` }],
    ['junit', { outputFile: `test-results${suffix}/junit-${suffix.slice(1) || 'web'}.xml` }],
  ],
  use: {
    baseURL: process.env.BASE_URL ?? 'https://www.saucedemo.com',
    // saucedemo uses data-test="..." attributes; getByTestId() reads them.
    testIdAttribute: 'data-test',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    { name: 'web', testDir: 'web/tests', use: { ...devices['Desktop Chrome'] } },
    { name: 'codeless', testDir: 'web/codeless', testMatch: ['codeless.spec.ts', 'steps.spec.ts'], use: { ...devices['Desktop Chrome'] } },
    { name: 'lint-flows', testDir: 'web/codeless', testMatch: 'lint.spec.ts' },
    { name: 'real-apps', testDir: 'web/codeless', testMatch: 'apps.spec.ts', use: { ...devices['Desktop Chrome'] } },
    // Other browsers and a phone-sized screen, for the nightly run (npm run test:web:all-browsers).
    { name: 'web-firefox', testDir: 'web/tests', use: { ...devices['Desktop Firefox'] } },
    { name: 'codeless-firefox', testDir: 'web/codeless', testMatch: 'codeless.spec.ts', use: { ...devices['Desktop Firefox'] } },
    { name: 'web-webkit', testDir: 'web/tests', use: { ...devices['Desktop Safari'] } },
    { name: 'codeless-webkit', testDir: 'web/codeless', testMatch: 'codeless.spec.ts', use: { ...devices['Desktop Safari'] } },
    { name: 'web-mobile', testDir: 'web/tests', use: { ...devices['Pixel 7'] } },
    { name: 'codeless-mobile', testDir: 'web/codeless', testMatch: 'codeless.spec.ts', use: { ...devices['Pixel 7'] } },
  ],
});
