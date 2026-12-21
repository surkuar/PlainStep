/**
 * Turns every YAML file in flows/ (except flows/common/) into a Playwright test.
 * Tags in the flow (e.g. smoke) become @smoke so `--grep @smoke` works.
 * A file that can't be read shows up as one failing test; the other flows still run.
 */
import { defineFlowTests } from './define';
import { FLOWS_DIR } from './steps';

defineFlowTests({ dir: FLOWS_DIR });
