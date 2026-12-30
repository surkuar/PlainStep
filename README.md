# PlainStep

[![npm](https://img.shields.io/npm/v/plainstep?logo=npm&color=cb3837)](https://www.npmjs.com/package/plainstep)
[![npm downloads](https://img.shields.io/npm/dm/plainstep?color=cb3837)](https://www.npmjs.com/package/plainstep)
[![CI](https://github.com/surkuar/PlainStep/actions/workflows/ci.yml/badge.svg)](https://github.com/surkuar/PlainStep/actions/workflows/ci.yml) [![Web](https://github.com/surkuar/PlainStep/actions/workflows/web.yml/badge.svg)](https://github.com/surkuar/PlainStep/actions/workflows/web.yml) [![Mobile](https://github.com/surkuar/PlainStep/actions/workflows/mobile.yml/badge.svg)](https://github.com/surkuar/PlainStep/actions/workflows/mobile.yml) [![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/surkuar/PlainStep/badge)](https://scorecard.dev/viewer/?uri=github.com/surkuar/PlainStep)

Plain-language end-to-end tests: write each step the way you would explain it, and
PlainStep runs it.

## Use PlainStep in your own project

PlainStep is also an npm package (web only; the mobile flows run on Maestro).
It needs Node.js 22 or newer and `@playwright/test` 1.51 or newer.

```bash
npm install -D @playwright/test plainstep
npx playwright install chromium
npx plainstep init        # adds a sample flow, a spec file and playwright.config.ts
npx playwright test       # runs every flow in flows/ as a test
npx plainstep lint        # checks the flows for mistakes, no browser needed
```

`init` writes a first flow, `flows/01_example.yaml`, much like this one:

```yaml
name: Visitor sees the example page
steps:
  - open: https://example.com
  - see: Example Domain
  - seeUrl: example.com
```

The spec file is two lines:

```ts
import { defineFlowTests } from 'plainstep';
defineFlowTests({ dir: 'flows' });
```

Flows in `flows/common/` are shared sub-flows, run only through `runFlow`. For
autocomplete in VS Code, point the YAML extension at the schema that
`npx plainstep schema` prints (`node_modules/plainstep/dist/flow.schema.json`).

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

## A codeless web test

```yaml
# web/codeless/flows/05_my_test.yaml
name: Shopper buys a backpack
tags: [smoke]
steps:
  - runFlow: common/login.yaml       # reuse the login steps
  - tap: { id: add-to-cart-sauce-labs-backpack }
  - tap: { id: shopping-cart-link }
  - tap: Checkout                    # button or link by its visible name
  - fill:
      field: First Name              # field by label or placeholder
      value: Ada
  - see: Thank you for your order!
```

Steps: `open`, `tap`, `doubleTap`, `fill`, `select`, `check`, `uncheck`, `hover`,
`press`, `upload`, `download`, `see`, `notSee`, `seeText`, `seeValue`, `seeTitle`,
`seeChecked`, `notSeeChecked`, `seeUrl`, `count`, `screenshot`, `if`, `runFlow`,
`waitFor`, `wait`. Targets are
visible text, or `{ id: ... }` for a test id attribute (`data-test` by default; the first one if several share it).
`{ label: ... }`, `{ placeholder: ... }`, `{ text: ... }` and
`{ role: ..., name: ... }` match the whole text; add `exact: false` to match part of it.
Add `in: Some text` to an object target to look only inside the list item or
table row containing that text, e.g. `check: { role: checkbox, in: Buy milk }`.
A row with exactly that text wins; if several rows only contain it, the step fails.
`tap: Some text` clicks the button or link with that name, or the plain text when
there is none. If several have that name, it takes the first one that nothing covers,
so with a dialog open it uses the dialog's button. `see` passes if any match is visible; `notSee` needs all of them gone.
`${UNIQUE}` is a fresh value per test for data that must not collide between runs.
Every step already waits for its target (up to 5 s for `see`), so a fixed `wait`
is rarely needed and makes tests slow and flaky. For a page that takes longer,
use `waitFor: <target>`, which waits until the target shows.
Actions and `waitFor` wait as long as `actionTimeout` in `playwright.config.ts` allows
(10 s in the file `plainstep init` creates), or until shortly before the test times out
when it isn't set. Then the step fails and says what it was waiting for.
A few of the newer steps, in one example:

```yaml
steps:
  - if:                              # only when the cookie banner shows up
      visible: We use cookies
      then:
        - tap: Accept
  - seeValue: { field: Email, value: ada@example.com }
  - seeTitle: Settings               # the page title contains this
  - seeChecked: { label: Remember me }
  - doubleTap: Buy milk              # e.g. to edit a list item
  - upload: { field: Open SVG, file: files/logo.svg }   # relative to the flow file
  - upload: { tap: Choose files, file: [files/one.txt, files/two.txt] }
  - download: { tap: Download, name: result.svg }
  - screenshot: settings-page        # attached to the HTML report
```

For upload, use either `field` for a file input or `tap` for a button that opens the file picker; not both.

Developers add new step types in `web/codeless/steps.ts` and in `web/codeless/flow.schema.json`.

Every flow is checked against `web/codeless/flow.schema.json` before it runs, so a
typo fails with the file, step number and problem (for example
`step 4: unknown action "taps" (did you mean "tap"?)`, or two actions on one line).
In VS Code, install the recommended YAML extension: flows then get autocomplete and
red squiggles as you type. `npm run lint:flows` checks all flows at once, including
that `runFlow` files exist and that each `app.yaml` is valid.

## Tags

Give a flow tags to run a group of tests:

```yaml
name: Shopper logs in
tags: [smoke, login]
steps: ...
```

Each tag becomes a Playwright tag with an `@` in front (`@smoke`, `@login`), so
you pick tests with `--grep`:

```bash
npm run test:web:smoke                  # @smoke flows and TypeScript tests, plus the runner's own tests
npx playwright test --grep @login       # one tag
npx playwright test --grep-invert @slow # everything except one tag
```

TypeScript tests use the same tags in their title or options, e.g.
`test('login works', { tag: '@smoke' }, ...)`. Real-app flows are also tagged with
their app's folder name (`@gitea`, `@todomvc`). Mobile flows use Maestro tags:
`maestro test --include-tags smoke mobile/.maestro`.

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

A few details:

- `select: { field: Sort by, option: Price (low to high) }` finds the dropdown by its
  label. Leave `field` out to use the first visible dropdown that offers that option; `option`
  must then be its full visible label (case-sensitive). To choose by value, add `field`.
  `select` works with native HTML `<select>` elements. For a custom dropdown,
  tap the current value to open it, then tap the option. For example, use
  `tap: 200-299` followed by `tap: 300-399`.
- `seeUrl: inventory.html` checks that the URL contains that text as written. For a
  regular expression use `seeUrl: { matches: "/inventory\\.html$" }`.
- `count` counts every match, including plain text targets (`count: { field: Add to cart, is: 6 }`).
- `runFlow: common/login.yaml`, or pass values: `runFlow: { file: common/login.yaml, env: { USERNAME: locked_out_user } }`.
- A flow file with a YAML mistake shows up as one failing test named `<file> (invalid flow)`;
  the other flows still run.

### Where `${VAR}` values come from

Highest priority first:

1. The test flow's own `env` block, and `env` passed in a `runFlow` step.
2. An environment variable named `E2E_<VAR>`, e.g. a CI secret `E2E_PASSWORD`. Only the
   `E2E_` prefix is read, so OS variables such as `USERNAME` on Windows never leak in.
3. The `env` block of a reusable sub-flow in `flows/common/` (its defaults).

Step titles show `${VAR}`, not the value. Values from `E2E_` variables are also kept out of
the rest of the HTML report, the JUnit file and the console: actions that use one get no
extra Playwright step, error messages show `***`, and after a failure the fields they were
typed into are cleared before the page is saved. Values written in the flow itself are not hidden.

Two places can still hold a secret, so don't share them from a run that uses a real one:

- **Traces** record everything that is typed. Set `trace: 'off'` in `playwright.config.ts`
  for runs with real secrets, or keep the traces private.
- **The page itself**, if the app shows the value as text or a `see` step checks it.

## Mobile

See [mobile/README.md](mobile/README.md).

## CI

GitHub Actions runs on pushes and PRs that touch the files each workflow tests
(path filters), plus a nightly run and Run workflow on demand. A new push to a PR
cancels that PR's older run. Maestro is pinned (`MAESTRO_VERSION`) and cached.

- `ci.yml`: on every PR (required to merge): `npm audit`, type check, flow check, workflow linters, and a build of the npm package that is installed in a fresh project and run.
- `codeql.yml`, `dependency-review.yml`, `scorecard.yml`: security scanning.
- `release.yml`: publishes to npm when a `v*` tag is pushed.
- `web.yml`: type check and flow check, then the web tests: on pull requests only the smoke tests and the runner's own tests (`test:web:smoke`), on pushes to main all tests in Chromium (`test:web`), and nightly also in Firefox, WebKit and on a phone-sized screen (`test:web:all-browsers`). HTML report, traces and videos uploaded as artifacts. Browsers are cached.
- `mobile.yml`: the same Maestro flows on an Android emulator (Linux) on pushes and PRs, and on an iPhone simulator (macOS) on pushes to main, nightly and on demand (Actions > Mobile E2E > Run workflow, where you can also pick the macOS image), to save macOS minutes. If the iOS job never gets a macOS runner, the `ios-ran` check fails so the gap is visible. JUnit results and screenshots uploaded. The Android emulator's booted state is cached, so later runs skip the cold boot.

## Status

- Web: TypeScript tests, codeless YAML flows and tests of the step runner, type-checked in CI. Check the Actions tab for the latest result.
- Mobile: 6 Maestro flows (browse, login, locked-out user, add to cart, quantity, checkout) run on an Android emulator on every push and on an iPhone simulator on main. Check the Actions tab for the latest result.

## Releases

Releases go to npm from GitHub: bump `version` in `package.json`, add the
changes to [CHANGELOG.md](CHANGELOG.md), merge, then push a matching tag
(`git tag v0.2.0 && git push origin v0.2.0`). The `release.yml` workflow tests the packed package and
publishes it with provenance (npm trusted publishing, no token in the repo).
`npm run test:package` runs the same package check locally.

## Contributing and hand-off

- [CONTRIBUTING.md](CONTRIBUTING.md): where to add a flow, how to name it, what to
  do when a selector breaks, and what a pull request needs to merge.
- [docs/HANDOFF.md](docs/HANDOFF.md): the guide for the team that owns the suite:
  who writes what, day-to-day work, adding a step type, CI, and pointing it at
  your own app.

## Security

Please report security problems privately, as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
