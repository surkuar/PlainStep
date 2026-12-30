# Hand-off guide

This guide is for the team that owns PlainStep from now on: QA, product managers and
developers. It covers who does what, the day-to-day work, how to extend the runner,
how CI works, and how to point the suite at your own app.

## 1. Who writes what

| Who | Writes | Where |
| --- | --- | --- |
| QA and product managers | Web flows in plain YAML | `web/codeless/flows/` (shared steps in `common/`) |
| QA and product managers | Mobile flows in Maestro YAML | `mobile/.maestro/flows/` (shared steps in `subflows/`) |
| QA and product managers | Flows for other web apps | `web/codeless/apps/<app>/` |
| Developers | New step types, the runner, page objects, TypeScript tests | `web/codeless/steps.ts`, `web/pages/`, `web/tests/` |
| Developers | CI, releases, dependencies | `.github/workflows/`, `package.json` |

A flow is reviewed like code: open a pull request, and a developer or another QA
person reviews it. Nobody needs to write TypeScript to add a test.

## 2. Day-to-day

**Run tests locally**

```bash
npm ci && npx playwright install chromium
npm run test:web:smoke     # quick check
npm run test:web           # all web tests
npm run lint:flows         # check every YAML flow, no browser
```

Mobile needs Maestro and an emulator or simulator; see [mobile/README.md](../mobile/README.md).

**Read the results**

- `npm run report:web` opens the HTML report. Each failed test has a screenshot, a video
  and a **trace**: a step-by-step recording you can scrub through, with the page, the
  network calls and the console at every step.
- In CI, the same report is the `playwright-report` artifact of the run, and the
  `e2e-dashboard` artifact has one page with web, Android and iOS results.

**A test fails: is it the test or the app?**

1. Open the trace and look at the failing step. If the page shows an error or wrong
   data, it is probably the app: file a bug with the trace attached.
2. If the page looks right but the element is named or placed differently, the test
   needs updating: see "When a selector breaks" in [CONTRIBUTING.md](../CONTRIBUTING.md).
3. If it passes on a re-run and fails sometimes, don't just re-run it. Look for a step
   that depends on timing (a fixed `wait`, or a check before the page has loaded) and use
   `waitFor` or a more specific target instead.

**Find a selector**

- Web: `npm run record:web` opens Playwright's recorder on the configured site.
  Click an element to see a locator; turn it into a target (visible text, a label,
  `{ role: ..., name: ... }` or `{ id: ... }`).
- Mobile: `maestro studio` or `maestro hierarchy`. Remember the test id rule for the
  demo app: accessibility text on Android, element id on iOS. The sub-flows in
  `mobile/.maestro/subflows/` handle that for you.

## 3. Add a step type

Example: QA asks for `clear: <field>` to empty an input.

1. **Schema** (`web/codeless/flow.schema.json`): add it under
   `definitions.step.properties`, with a description (shown in the editor):

   ```json
   "clear": { "$ref": "#/definitions/target", "description": "Empty a text field." },
   ```

2. **Type** (`web/codeless/steps.ts`): add `| { clear: Target }` to the `Step` type.
3. **Behaviour** (`runStep` in the same file), before the final `throw`:

   ```ts
   if ('clear' in step) return (await locate(page, step.clear, 'input', { rowTimeout: 0 })).clear();
   ```

   `locate` turns any target into a Playwright locator, including `in:` rows.
4. **Test** (`web/codeless/steps.spec.ts`): a small page with `page.setContent(...)`,
   run the step, check the result.
5. **Docs**: add it to `docs/steps.md` and the step table in the README.

`npm run lint:flows` picks up the new step automatically (the validator reads the
schema), and so does the "did you mean" hint for typos.

## 4. CI

| Workflow | When | What |
| --- | --- | --- |
| `ci.yml` | every PR and push to main | audit, type check, flow lint, workflow lint, npm package test. **Required.** |
| `codeql.yml` | every PR, push to main, weekly | security scan of the code and workflows. **Required.** |
| `dependency-review.yml` | every PR | blocks vulnerable or GPL-licensed new dependencies. **Required.** |
| `web.yml` | PRs and pushes touching web files, nightly | smoke tests on PRs, all tests on main, more browsers nightly |
| `mobile.yml` | PRs and pushes touching mobile files, nightly | Android on PRs; iOS on main, nightly and on demand |
| `real-apps.yml` | PRs and pushes touching the runner or real apps | TodoMVC, Gitea and Fossify Calculator |
| `dashboard.yml` | after web and mobile runs | one results page for all platforms |
| `scorecard.yml` | push to main, weekly | OpenSSF security practices score |
| `release.yml` | a pushed `v*` tag | publishes the npm package |

- **Artifacts**: open a run in the Actions tab and scroll to **Artifacts** (HTML report,
  traces, JUnit files, Maestro screenshots, dashboard). They are kept for 14 days.
- **Re-run iOS on demand**: Actions, then **Mobile E2E (Maestro)**, then **Run workflow**.
  You can pick the macOS image there.
- **Dependabot** opens weekly PRs for npm packages and GitHub Actions. Merge them when
  the checks pass; for a failing one, read the changelog of the updated package.
- **`npm audit` fails** in `checks` when a dependency has a high or critical
  vulnerability. Usually a Dependabot PR fixes it; otherwise run `npm audit fix` locally
  and open a PR.

## 5. Point it at your own app

**Web**

- Set `BASE_URL` (for example a CI variable) to your app; `open: /login` then goes there.
  Or add your app as a folder under `web/codeless/apps/` with its own `app.yaml`
  (`baseUrl`, and `testIdAttribute` if your app uses `data-testid` instead of `data-test`).
- Secrets: write `${PASSWORD}` in a flow and set `E2E_PASSWORD` as a CI secret. Only
  `E2E_`-prefixed variables are read, and the HTML report hides their values. Traces don't:
  see [Where `${VAR}` values come from](steps.md#where-var-values-come-from).
- In another repository, install the npm package instead: see [Getting started](../README.md#getting-started)
  in the README.

**Mobile**

- Replace the demo app download in `mobile/scripts/download-apps.sh` with your app's
  build (and its SHA-256), and change `appId` in the flows and sub-flows.
- If your app sets test ids the same way on both platforms, the sub-flows can be
  simplified; check with `maestro hierarchy` on each platform first.

## 6. Known limits

- **iOS runs on simulators only.** Open-source Maestro doesn't officially support real
  iPhones; use Appium's XCUITest driver if you need them.
- **macOS minutes**: free for this public repo, but they cost about 10 times Linux
  minutes on private repos, which is why iOS runs only on main, nightly and on demand.
- **Mobile is not in the npm package.** The package covers web flows; mobile flows run
  with the Maestro CLI.
- **Demo sites can change.** saucedemo.com and the demo app are public and outside our
  control; the nightly run catches changes there.
