# Developing PlainStep

How to run this repository's own tests, what CI does and how releases work.
See also [CONTRIBUTING.md](../CONTRIBUTING.md) and [HANDOFF.md](HANDOFF.md).

## What is in this repository

End-to-end tests for web and mobile in one repo and one CI pipeline, with two ways to write them:

| Who | Web (Playwright) | Mobile, Android + iOS (Maestro) |
| --- | --- | --- |
| QA / PMs, no code | YAML steps in `web/codeless/flows/`, or record with `npm run record:web` | YAML flows in `mobile/.maestro/flows/`, or build visually with `maestro studio` |
| Developers | TypeScript + page objects in `web/tests/` and `web/pages/` | JavaScript hooks via Maestro `runScript` when needed |

Demo targets (public): [Sauce Demo](https://www.saucedemo.com) for web and
Sauce Labs [My Demo App RN v1.3.0](https://github.com/saucelabs/my-demo-app-rn/releases/tag/v1.3.0) for mobile.

## Quick start (web)

Node 26 (the version in `.nvmrc`; `nvm use` or `fnm use` picks it up). CI uses the same file.

```bash
npm ci
npx playwright install chromium
npm run test:web          # all web tests (code + codeless)
npm run test:web:codeless # only the YAML flows
npm run test:web:smoke    # only tests tagged smoke, plus the runner's own tests (quick check)
npm run test:web:all-browsers # all tests in Chromium, Firefox, WebKit and a phone-sized screen
npm run record:web        # record steps against BASE_URL (default saucedemo.com)
npm run lint:flows        # check every YAML flow for mistakes, no browser needed
npm run report:web        # open Playwright's detailed HTML report
npm run report:real-apps  # the same for the last test:real-apps run
npm run report:dashboard  # build the results dashboard in dashboard/index.html
```

In CI, the `dashboard.yml` workflow builds one results page for web, Android and
iOS after each test run (light and dark mode) and uploads it as the
`e2e-dashboard` artifact, with a short table in the run summary.

## Real open-source apps

The same runner is exercised against real projects from GitHub:

| App | Where | Flows |
| --- | --- | --- |
| [TodoMVC](https://github.com/tastejs/todomvc) (React) | public site | `web/codeless/apps/todomvc/` |
| [Gitea](https://github.com/go-gitea/gitea) | official Docker image on localhost | `web/codeless/apps/gitea/` |
| [Fossify Calculator](https://github.com/FossifyOrg/Calculator) | release APK on an Android emulator | `mobile/real-apps/fossify-calculator/` |

Each web app is a folder with an `app.yaml` (`name`, `baseUrl`, optional
`baseUrlEnv` and `testIdAttribute`) and one YAML flow per file; shared
sub-flows go in its `common/` folder. Flows are tagged with the folder name.

```bash
npm run test:real-apps -- --grep @todomvc
# Gitea and TodoMVC in one command: starts the pinned Gitea image in Docker,
# creates the e2e user, runs the flows and removes the container (Docker must be running)
npm run test:real-apps:local
npm run test:real-apps:local -- --grep @gitea   # extra arguments go to Playwright
```

CI: `real-apps.yml` runs all three on pushes to main, PRs and on demand.

## Mobile

6 Maestro flows (browse, login, locked-out user, add to cart, quantity, checkout) run on an Android emulator on every push and on an iPhone simulator on main. See [mobile/README.md](../mobile/README.md).

## CI

GitHub Actions runs on pushes and PRs that touch the files each workflow tests
(path filters), plus a nightly run and Run workflow on demand. A new push to a PR
cancels that PR's older run. Maestro is pinned (`MAESTRO_VERSION`) and cached.

- `ci.yml`: on every PR (required to merge): `npm audit`, type check, flow check, workflow linters, and a build of the npm package that is installed in a fresh project and run.
- `codeql.yml`, `dependency-review.yml`, `scorecard.yml`: security scanning.
- `release.yml`: publishes to npm when a `v*` tag is pushed.
- `web.yml`: type check and flow check, then the web tests: on pull requests only the smoke tests and the runner's own tests (`test:web:smoke`), on pushes to main all tests in Chromium (`test:web`), and nightly also in Firefox, WebKit and on a phone-sized screen (`test:web:all-browsers`). HTML report, traces and videos uploaded as artifacts. Browsers are cached.
- `mobile.yml`: the same Maestro flows on an Android emulator (Linux) on pushes and PRs, and on an iPhone simulator (macOS) on pushes to main, nightly and on demand (Actions > Mobile E2E > Run workflow, where you can also pick the macOS image), to save macOS minutes. If the iOS job never gets a macOS runner, the `ios-ran` check fails so the gap is visible. JUnit results and screenshots uploaded. The Android emulator's booted state is cached, so later runs skip the cold boot.

## Releases

Releases go to npm from GitHub: bump `version` in `package.json`, add the
changes to [CHANGELOG.md](../CHANGELOG.md), merge, then push a matching tag
(`git tag v0.2.0 && git push origin v0.2.0`). The `release.yml` workflow tests the packed package and
publishes it with provenance (npm trusted publishing, no token in the repo).
`npm run test:package` runs the same package check locally.
