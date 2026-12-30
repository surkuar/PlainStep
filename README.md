# PlainStep

[![npm](https://img.shields.io/npm/v/plainstep?logo=npm&color=cb3837)](https://www.npmjs.com/package/plainstep)
[![npm downloads](https://img.shields.io/npm/dm/plainstep?color=cb3837)](https://www.npmjs.com/package/plainstep)
[![CI](https://github.com/surkuar/PlainStep/actions/workflows/ci.yml/badge.svg)](https://github.com/surkuar/PlainStep/actions/workflows/ci.yml)
[![Web](https://github.com/surkuar/PlainStep/actions/workflows/web.yml/badge.svg)](https://github.com/surkuar/PlainStep/actions/workflows/web.yml)
[![Mobile](https://github.com/surkuar/PlainStep/actions/workflows/mobile.yml/badge.svg)](https://github.com/surkuar/PlainStep/actions/workflows/mobile.yml)
[![OpenSSF Scorecard](https://api.scorecard.dev/projects/github.com/surkuar/PlainStep/badge)](https://scorecard.dev/viewer/?uri=github.com/surkuar/PlainStep)

Plain-language end-to-end tests: write each step the way you would explain it, and
PlainStep runs it with [Playwright](https://playwright.dev).

- **No code needed.** QA and product managers write flows in YAML. Developers can add TypeScript tests beside them.
- **Readable targets.** Point at what a user sees: visible text, a label, a role or a test id.
- **Waits built in.** Each step waits for its target, and a failed step says what it was waiting for.
- **Mistakes caught early.** Flows are checked against a schema, so a typo names the file and step.
- **Careful with secrets.** Values from `E2E_` variables are kept out of the HTML report, the JUnit file and the console. [Traces still record them](docs/steps.md#where-var-values-come-from).

## Getting started

You need Node.js 22 or newer and `@playwright/test` 1.51 or newer.

```bash
npm install -D @playwright/test plainstep
npx playwright install chromium
npx plainstep init        # adds a sample flow, a spec file and playwright.config.ts
npx playwright test       # runs every flow in flows/ as a test
npx plainstep lint        # checks the flows for mistakes, no browser needed
```

`init` creates `flows/01_example.yaml` and a two-line spec file that runs every flow:

```ts
import { defineFlowTests } from 'plainstep';
defineFlowTests({ dir: 'flows' });
```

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

| To | Use |
| --- | --- |
| Move around and act | `open`, `tap`, `doubleTap`, `fill`, `select`, `check`, `uncheck`, `hover`, `press` |
| Work with files | `upload`, `download`, `screenshot` |
| Check the page | `see`, `notSee`, `seeText`, `seeValue`, `seeTitle`, `seeChecked`, `notSeeChecked`, `seeUrl`, `count` |
| Control the flow | `if`, `runFlow`, `waitFor`, `wait` |

The [step reference](docs/steps.md) covers targets, waiting, variables, shared
sub-flows and tags. For autocomplete in VS Code, point the YAML extension at the
schema that `npx plainstep schema` prints.

## Web and mobile in one repository

The npm package covers the web. This repository also runs mobile tests with
[Maestro](https://maestro.dev) in the same CI pipeline.

| Who | Web (Playwright) | Mobile, Android + iOS (Maestro) |
| --- | --- | --- |
| QA / PMs, no code | YAML steps in `web/codeless/flows/`, or record with `npm run record:web` | YAML flows in `mobile/.maestro/flows/`, or build visually with `maestro studio` |
| Developers | TypeScript + page objects in `web/tests/` and `web/pages/` | JavaScript hooks via Maestro `runScript` when needed |

The runner is also exercised against [real open-source apps](docs/development.md#real-open-source-apps):
TodoMVC, Gitea and Fossify Calculator.

## Documentation

| Guide | What it covers |
| --- | --- |
| [Step reference](docs/steps.md) | Every step, targets, variables, secrets and tags |
| [Development](docs/development.md) | Running this repository, CI and releases |
| [Mobile](mobile/README.md) | Maestro flows for Android and iOS |
| [Hand-off guide](docs/HANDOFF.md) | For the team that owns the suite |
| [Changelog](CHANGELOG.md) | What changed in each version |

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) for where to add a flow and what a pull
request needs to merge.

## Security

Please report security problems privately, as described in [SECURITY.md](SECURITY.md).

## License

[MIT](LICENSE)
