# Changelog

All notable changes to PlainStep are listed here. Versions follow
[semantic versioning](https://semver.org).

## Unreleased

### Added

- `upload` takes `tap` as an alternative to `field`, for a button that opens the file
  picker (#49).

### Changed

- **Breaking change** — Without `field`, `select` requires the full visible label,
  matched exactly and case-sensitively with whitespace normalized. For example,
  `option: US` no longer finds `<option value="US">US dollars</option>`. To select it,
  use `option: US dollars` or specify `field` to select by value. When present,
  the option's `label` attribute takes precedence over its text.

### Fixed

- Without `field`, `select` passes over hidden dropdowns that offer the same option,
  such as one in a closed mobile menu.
- `select` with a `field` that isn't a native `<select>` fails with a hint to tap the
  dropdown, then tap the option, instead of only a timeout (#48).

## 0.2.0 (2026-12-25)

- Security: values from `E2E_` variables no longer show in the HTML report, the JUnit
  file or error messages. Playwright traces still record them; see the README.
- `tap`, `doubleTap` and `download` by text take the first match that nothing covers.
  With a dialog open, they click its button and not one of the same name behind it (#36).
- A blocked or missing target fails with the step's own error, not only "Test timeout
  exceeded", in projects that set no `actionTimeout` (#43).
- `plainstep init` also creates a `playwright.config.ts` with `baseURL` and
  `actionTimeout`, unless the project has a Playwright config.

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
