# Troubleshooting

Use this guide when PlainStep does not install, start, build or pass its checks.

## Start with the basics

- Use the Node.js version in `.nvmrc`.
- Install dependencies from the root so `package-lock.json` is respected.
- Note whether the problem is in `web`, `mobile`, `reporting` or `scripts`.
- Record the exact command, operating system, browser or device, and first error message.

## Install fails

Delete the local dependency folder, confirm your Node.js and npm versions, and install again from the root. If a native dependency fails, include the package name and your operating system version in the report.

## The web app does not load

Confirm the development server is running, check the address and port in the terminal, and make sure no other process is using that port. Clear the browser cache or try a private window if an old build keeps loading.

## The mobile app cannot reach the local service

Check that the phone or emulator and the development machine are on a reachable network, and use the host address from the README rather than `localhost` on a physical device. Note the platform, device model and error shown in the app.

## TypeScript errors appear after pulling changes

Reinstall dependencies, restart the editor TypeScript server, and run the root type check script from `package.json`. If the error is in one workspace only, name that workspace in your report.

## Playwright tests fail

Install the Playwright browsers with the project command, run one failing test on its own, and keep the trace or screenshot from the failed run. Note whether the app server was already running before the test started.

## Still stuck

Search existing issues, then open one with steps to reproduce, expected behaviour, actual behaviour, environment details and logs with secrets removed. For security problems, follow `SECURITY.md`.
