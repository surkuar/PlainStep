# Changelog

All notable changes to PlainStep are listed here. Versions follow
[semantic versioning](https://semver.org).

## 0.1.0 (2026-12-21)

First npm release.

- `defineFlowTests({ dir })` turns a folder of YAML flows into Playwright tests;
  `defineAppTests({ dir })` does the same for several apps, each with an `app.yaml`.
- Steps: `open`, `tap`, `doubleTap`, `fill`, `select`, `see`, `notSee`, `seeText`,
  `seeValue`, `seeTitle`, `seeUrl`, `seeChecked`, `notSeeChecked`, `count`, `press`,
  `check`, `uncheck`, `hover`, `upload`, `download`, `screenshot`, `if` (run steps
  only when something is visible), `runFlow`, `waitFor`, `wait`.
- `${VAR}` values from the flow, `E2E_<VAR>` environment variables or sub-flow defaults.
- `plainstep` command: `lint` checks flows without a browser, `init` adds a
  sample flow and spec, `schema` prints the path of `flow.schema.json`.
- Runs on Node.js 22 or newer with `@playwright/test` 1.51 or newer.
