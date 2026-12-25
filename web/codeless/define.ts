/**
 * Turns a folder of YAML flows into Playwright tests. This is what a project
 * that installs PlainStep from npm calls from one spec file:
 *
 *   // tests/plainstep.spec.ts
 *   import { defineFlowTests } from 'plainstep';
 *   defineFlowTests({ dir: 'flows' });
 *
 * Then `npx playwright test` runs every flow in flows/ (sub-flows in common/
 * are only run through runFlow). The suite in this repo uses the same calls.
 */
import fs from 'node:fs';
import path from 'node:path';
import { test, type PlaywrightTestArgs, type PlaywrightTestOptions } from '@playwright/test';
import { loadApp, loadFlow, runFlow, type AppConfig, type Flow } from './steps';

export interface FlowTestOptions {
  /** Folder with the flow files, relative to the current working directory or absolute. */
  dir: string;
  /** Sub-folders that hold shared sub-flows and are not run on their own. Default: ["common"]. */
  sharedDirs?: string[];
  /** Run the flows in sub-folders too (except sharedDirs). Default: false. */
  recursive?: boolean;
  /** Extra tags added to every flow, e.g. ["web"]. */
  tags?: string[];
}

export interface AppTestOptions {
  /** Folder with one sub-folder per app, each holding an app.yaml and its flows. */
  dir: string;
}

type FlowFixtures = PlaywrightTestArgs & Pick<PlaywrightTestOptions, 'actionTimeout' | 'navigationTimeout'>;

/** Run one flow as the body of a test, with time limits where the project sets none. */
function flowTest(flow: Flow, dir: string) {
  return async ({ page, actionTimeout, navigationTimeout }: FlowFixtures) => {
    await runFlow(page, flow, dir, { startedAt: Date.now(), action: !actionTimeout, navigation: !navigationTimeout });
  };
}

const isYaml = (f: string) => f.endsWith('.yaml') || f.endsWith('.yml');
const asTags = (tags: string[]) => tags.map((t) => (t.startsWith('@') ? t : `@${t}`));

/** Flow files in a folder, sorted, without app.yaml and shared sub-flow folders. */
export function flowFiles(dir: string, { sharedDirs = ['common'], recursive = false } = {}): string[] {
  const root = path.resolve(dir);
  const names = recursive
    ? fs.readdirSync(root, { recursive: true, encoding: 'utf8' })
    : fs.readdirSync(root, { encoding: 'utf8' });
  return names
    .filter((f) => isYaml(f) && !path.basename(f).startsWith('app.'))
    .filter((f) => !f.split(/[\\/]/).slice(0, -1).some((part) => sharedDirs.includes(part)))
    .sort()
    .map((f) => path.join(root, f));
}

/** Register one Playwright test per flow file in `dir`. A file that can't be read becomes one failing test. */
export function defineFlowTests(options: FlowTestOptions): void {
  const root = path.resolve(options.dir);
  for (const file of flowFiles(root, options)) {
    const name = path.relative(root, file).split(path.sep).join('/');
    let flow: Flow;
    try {
      flow = loadFlow(file);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      test(`${name} (invalid flow)`, () => {
        throw new Error(`Could not load ${name}: ${message}`);
      });
      continue;
    }
    const tags = asTags([...(options.tags ?? []), ...(flow.tags ?? [])]);
    test(`${flow.name} [${name}]`, { tag: tags }, flowTest(flow, path.dirname(file)));
  }
}

/**
 * Register tests for several apps, one folder each:
 *
 *   <dir>/<app>/app.yaml   name, baseUrl (+ optional baseUrlEnv, testIdAttribute, tags)
 *   <dir>/<app>/*.yaml     one flow per file
 *   <dir>/<app>/common/    shared sub-flows for that app
 *
 * Every flow is tagged with @<folder>, so one app can be run with --grep @<folder>.
 */
export function defineAppTests(options: AppTestOptions): void {
  const root = path.resolve(options.dir);
  for (const folder of fs.readdirSync(root).sort()) {
    const dir = path.join(root, folder);
    if (!fs.existsSync(path.join(dir, 'app.yaml'))) continue;
    let app: AppConfig;
    try {
      app = loadApp(dir);
    } catch (err) {
      // Bad settings show up as one failing test; the other apps still run.
      const message = err instanceof Error ? err.message : String(err);
      test(`${folder}/app.yaml (invalid settings)`, { tag: `@${folder}` }, () => {
        throw new Error(message);
      });
      continue;
    }
    test.describe(app.name, () => {
      test.use({
        baseURL: (app.baseUrlEnv && process.env[app.baseUrlEnv]) || app.baseUrl,
        testIdAttribute: app.testIdAttribute ?? 'data-test',
      });
      for (const file of flowFiles(dir)) {
        const name = `${folder}/${path.basename(file)}`;
        let flow: Flow;
        try {
          flow = loadFlow(file);
        } catch (err) {
          // One bad file shows up as one failing test; the app's other flows still run.
          const message = err instanceof Error ? err.message : String(err);
          test(`${name} (invalid flow)`, () => {
            throw new Error(`Could not load ${name}: ${message}`);
          });
          continue;
        }
        const tags = asTags([folder, ...(app.tags ?? []), ...(flow.tags ?? [])]);
        test(`${flow.name} [${name}]`, { tag: tags }, flowTest(flow, dir));
      }
    });
  }
}
