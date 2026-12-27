# Frequently asked questions

## What is PlainStep?

PlainStep is a codeless end to end automation tool. It lets you describe test steps in plain language and run them against web and mobile flows.

## Do I need to write code to create a test?

No. The aim is to let testers write readable steps without maintaining selector heavy test code. Developers can still extend the project through its packages and scripts.

## Which platforms are covered?

The repository contains web and mobile areas, plus reporting support. Check the README and the docs folder for the current platform coverage and setup notes.

## Which Node version should I use?

Use the version pinned in .nvmrc. If you use nvm, run nvm use in the repository root before installing dependencies.

## Why did a step fail to find an element?

Check that the page finished loading, that the visible text in your step matches the app, and that the element is not hidden behind a dialog or inside a frame. Re-run with the smallest flow that still fails.

## Where are reports written?

See the reporting folder and the README for report options. Include the report or a screenshot when you report a failure, after removing secrets or personal data.

## Where can I get help?

Search existing issues first. Include your operating system, Node version, target platform, the step that failed, and the full error message.
