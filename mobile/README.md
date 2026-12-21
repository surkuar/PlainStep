# Mobile tests (Maestro)

Flows live in `.maestro/flows/` as plain YAML and run on **both Android and iOS**
against Sauce Labs' public [My Demo App (React Native)](https://github.com/saucelabs/my-demo-app-rn/releases/tag/v1.3.0),
which uses the same app id (`com.saucelabs.mydemoapp.rn`) on both platforms.

## Run locally

```bash
# 1. Install Maestro (macOS / Linux / WSL), the same version CI uses
#    (MAESTRO_VERSION in .github/workflows/mobile.yml)
curl -fsSL "https://get.maestro.mobile.dev" | MAESTRO_VERSION=2.13.0 bash

# 2. Get the demo app
./mobile/scripts/download-apps.sh

# 3a. Android: start an emulator, then
adb install mobile/apps/MyDemoAppRN.apk
# 3b. iOS (macOS only): boot a simulator, then
xcrun simctl install booted mobile/apps/MyRNDemoApp.app

# 4. Run every flow on the connected device
maestro test mobile/.maestro
```

## Build a test without code

Run `maestro studio`, click elements on the live device screen and copy the
generated commands into a new file in `.maestro/flows/`.

## Find a selector

- `maestro studio`: click an element to see the selectors Maestro would use.
- `maestro hierarchy`: prints every element on the current screen as JSON. To
  list just the names, run
  `maestro hierarchy | grep -E '"(text|resource-id|accessibilityText)"' | sort -u`.
  CI prints the same list when a mobile flow fails (`mobile/scripts/dump-hierarchy.sh`).

### Android vs iOS test ids

The demo app (React Native) exposes each test id differently per platform:

| Platform | Where the test id ends up | Maestro selector |
| --- | --- | --- |
| Android | accessibility text | `tapOn: "Add To Cart button"` |
| iOS | element id | `tapOn: { id: "Add To Cart button" }` |

So flows never tap a test id directly. They call a sub-flow from `.maestro/subflows/`
that picks the right form for the platform:

| Sub-flow | What it does |
| --- | --- |
| `tap_id.yaml` | tap by test id (`ID`) |
| `fill_id.yaml` | scroll to an input by test id, type `TEXT`, hide the keyboard |
| `assert_text_in_id.yaml` | check the text `TEXT` inside the element with test id `ID` |
| `login.yaml` | log in through the menu (`USERNAME`, `PASSWORD`); on iOS it uses the app's autofill links, because the simulator drops text typed into the password field |
| `open_product.yaml`, `open_cart.yaml`, `launch.yaml` | open a product (`PRODUCT`), open the cart, start the app fresh |

```yaml
- runFlow:
    file: ../subflows/tap_id.yaml
    env:
      ID: "Add To Cart button"
```

Maestro selectors are regular expressions. Escape a literal `*` (for example in
`"City\\* input field"`) and other special characters such as `(`, `)` and `.`.

## iOS note

Open-source Maestro drives iOS **simulators**. Real-iPhone runs are not
officially supported yet; use Appium's XCUITest driver for those if needed.
