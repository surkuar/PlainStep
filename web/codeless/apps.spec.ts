/**
 * Real open-source applications, one folder each under apps/.
 *
 *   apps/<app>/app.yaml     name, baseUrl (+ optional baseUrlEnv, testIdAttribute, tags)
 *   apps/<app>/*.yaml       one flow per file, same steps as flows/
 *   apps/<app>/common/      shared sub-flows for that app (not run on their own)
 *
 * Every flow is tagged with @<folder> so CI can run one app: --grep @gitea
 */
import fs from 'node:fs';
import path from 'node:path';
import { test } from '@playwright/test';
import { APPS_DIR, loadApp, loadFlow, runFlow, type AppConfig, type Flow } from './steps';

const isFlow = (f: string) => (f.endsWith('.yaml') || f.endsWith('.yml')) && !f.startsWith('app.');

for (const folder of fs.readdirSync(APPS_DIR).sort()) {
  const dir = path.join(APPS_DIR, folder);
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
  const appTags = [folder, ...(app.tags ?? [])];

  test.describe(app.name, () => {
    test.use({
      baseURL: (app.baseUrlEnv && process.env[app.baseUrlEnv]) || app.baseUrl,
      testIdAttribute: app.testIdAttribute ?? 'data-test',
    });

    for (const file of fs.readdirSync(dir).filter(isFlow).sort()) {
      let flow: Flow;
      try {
        flow = loadFlow(path.join(dir, file));
      } catch (err) {
        // One bad file shows up as one failing test; the app's other flows still run.
        const message = err instanceof Error ? err.message : String(err);
        test(`${folder}/${file} (invalid flow)`, () => {
          throw new Error(`Could not load ${folder}/${file}: ${message}`);
        });
        continue;
      }
      const tags = [...appTags, ...(flow.tags ?? [])].map((t) => (t.startsWith('@') ? t : `@${t}`));
      test(`${flow.name} [${folder}/${file}]`, { tag: tags }, async ({ page }) => {
        await runFlow(page, flow, dir);
      });
    }
  });
}
