# Security policy

## Reporting a vulnerability

Please don't open a public issue for a security problem.

Report it privately through GitHub instead: open the repository's **Security** tab
and choose **Report a vulnerability**. Include what you found, how to reproduce it,
and which version or commit you tested.

You can expect a first reply within 7 days. Once a fix is ready, it is released
and the report is credited unless you ask otherwise.

## Supported versions

Only the latest commit on `main` gets security fixes.

## Scope

In scope: the codeless step runner (`web/codeless`), the reporting scripts, and
the GitHub Actions workflows in this repository.

Out of scope: the public demo apps and third-party apps the tests run against
(saucedemo.com, the Sauce Labs demo app, TodoMVC, Gitea, Fossify Calculator).
Report problems in those to their own maintainers.

The usernames and passwords in the flows (`standard_user` / `secret_sauce`,
`bob@example.com` / `10203040`, the Gitea CI user) are public demo or throwaway
test logins, not secrets.
