# Contributing to PlainStep

Thanks for helping. Most changes are a new or fixed test flow, and those need no code.

## Add a web flow (no code)

1. Create a file in `web/codeless/flows/` named `NN_what_it_checks.yaml`, where `NN`
   is the next number (`06_apply_discount.yaml`). The number keeps the list in order.
2. Start from an existing flow. Reuse shared steps with `runFlow: common/login.yaml`;
   put new shared steps in `web/codeless/flows/common/`. Files there are never run
   on their own.
3. Add `tags: [smoke]` if the flow checks something critical (it then runs on every PR).
4. Check it without a browser: `npm run lint:flows`. Then run it:
   `npx playwright test --project=codeless -g "<flow name>"`.

The step list and target rules are in the [README](README.md#a-codeless-web-test).
VS Code with the recommended YAML extension autocompletes steps as you type.

## Add a mobile flow (no code)

Create `mobile/.maestro/flows/NN_what_it_checks.yaml` and use the sub-flows in
`mobile/.maestro/subflows/` for anything that taps or types by test id, so the flow
works on Android and iOS. See [mobile/README.md](mobile/README.md#find-a-selector).

## Add a test for a real open-source app

Add a flow to the app's folder under `web/codeless/apps/<app>/`, or a new folder with
an `app.yaml` (`name`, `baseUrl`). Run them with `npm run test:real-apps:local`.

## When a selector breaks

A step fails with "element(s) not found" or "N rows match" when the page changed.

1. Open the failed test's trace: `npm run report:web`, then the test, then **Trace**.
   It shows the page at the failing step.
2. Find what to target now: `npm run record:web` (click the element and copy the
   locator), or the browser's developer tools.
3. Prefer, in this order: the visible text or label a user sees; `{ role: button, name: ... }`;
   `{ id: ... }` (the app's test id attribute). Avoid CSS classes and positions.
4. If several rows or elements match, narrow it with `in: <text in the same row>`.

On mobile, use `maestro studio` or `maestro hierarchy` (see the mobile README).

## Change the runner (code)

The step runner is `web/codeless/steps.ts`, its schema `web/codeless/flow.schema.json`.
[docs/HANDOFF.md](docs/HANDOFF.md#3-add-a-step-type) walks through adding a step type.
Add a test for it in `web/codeless/steps.spec.ts`; those run on a local page, so no
demo site is needed.

## Pull requests

- Work on a branch and open a pull request into `main`. Direct pushes to `main` are blocked.
- These checks must pass: `checks` (audit, type check, flow lint, workflow lint and the
  npm package test), CodeQL, and dependency review. Run the fast ones locally:
  `npm run typecheck && npm run lint:flows`.
- The web smoke tests and the Android flows also run on pull requests that touch them.
- Keep commits focused, and say in the PR what you changed and how you tested it.

## Reporting a security problem

Please don't open an issue. See [SECURITY.md](SECURITY.md).
