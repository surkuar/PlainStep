/**
 * PlainStep: plain-language end-to-end tests on Playwright.
 *
 *   import { defineFlowTests } from 'plainstep';
 *   defineFlowTests({ dir: 'flows' });
 */
export { defineAppTests, defineFlowTests, flowFiles, type AppTestOptions, type FlowTestOptions } from './define';
export { lintFiles, type LintResult } from './lint';
export {
  ENV_PREFIX,
  loadApp,
  loadFlow,
  runFlow,
  runSteps,
  type AppConfig,
  type Flow,
  type FlowEnv,
  type Step,
  type StepLimits,
  type Target,
} from './steps';
export { appProblems, assertValidApp, assertValidFlow, flowProblems, SCHEMA_FILE } from './validate';
