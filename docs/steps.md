# Step reference

Every step and rule of a PlainStep flow. For a first flow, start with the
[README](../README.md#a-codeless-web-test).

## Steps and targets

Steps: `open`, `tap`, `doubleTap`, `fill`, `select`, `check`, `uncheck`, `hover`,
`press`, `upload`, `download`, `see`, `notSee`, `seeText`, `seeValue`, `seeTitle`,
`seeChecked`, `notSeeChecked`, `seeUrl`, `count`, `screenshot`, `if`, `runFlow`,
`waitFor`, `wait`. Targets are
visible text, or `{ id: ... }` for a test id attribute (`data-test` by default; the first one if several share it).
`{ label: ... }`, `{ placeholder: ... }`, `{ text: ... }` and
`{ role: ..., name: ... }` match the whole text; add `exact: false` to match part of it.
Add `in: Some text` to an object target to look inside a list item or table row
containing that text, e.g. `check: { role: checkbox, in: Buy milk }`.
If no such row matches, PlainStep chooses a link (`a[href]`) by its text
before looking for the target inside it, e.g. `see: { text: "100%", in: my-monitor }`.
Use text unique to the link. PlainStep skips articles and plain divs because
they may contain controls for other items.
An exact match wins even if it lacks the target. If several rows or links
still match, the step fails.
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

## More examples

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

## Validation

Developers add new step types in `web/codeless/steps.ts` and in `web/codeless/flow.schema.json`.

Every flow is checked against `web/codeless/flow.schema.json` before it runs, so a
typo fails with the file, step number and problem (for example
`step 4: unknown action "taps" (did you mean "tap"?)`, or two actions on one line).
In VS Code, install the recommended YAML extension: flows then get autocomplete and
red squiggles as you type. `npm run lint:flows` checks all flows at once, including
that `runFlow` files exist and that each `app.yaml` is valid.

## Details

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

## Where `${VAR}` values come from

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
