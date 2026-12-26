# Writing stable steps

PlainStep scenarios read best when each step describes one user-visible outcome. These habits also reduce flaky end to end tests.

## Prefer visible outcomes

- Name buttons, headings, and messages as a user sees them.
- Avoid steps that depend on layout order, colour, or animation timing.
- Split a long journey into steps that can fail independently, so reports point at the real problem.

## Keep test data isolated

Use unique names for records created during a run, and clean up where the application supports it. Do not rely on data left behind by an earlier scenario.

## When a step fails

Check whether the application changed, the test data changed, or the wording of the step is ambiguous. Update the step only after you know which one it was, and keep the failure report with the pull request or issue.
