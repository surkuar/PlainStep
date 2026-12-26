/**
 * npm run lint:flows: checks every YAML flow (flows/, flows/common/, apps/<app>/
 * and apps/<app>/common/) against flow.schema.json without opening a browser.
 * Each file is one test, so the report lists exactly which files need fixing.
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { APPS_DIR, FLOWS_DIR, loadApp, loadFlow } from './steps';
import { appProblems, flowProblems } from './validate';

const isYaml = (f: string) => f.endsWith('.yaml') || f.endsWith('.yml');

function yamlFiles(dir: string): string[] {
  return fs
    .readdirSync(dir, { recursive: true, encoding: 'utf8' })
    .filter(isYaml)
    .map((f) => path.join(dir, f))
    .sort();
}

const root = path.dirname(FLOWS_DIR);
for (const file of [...yamlFiles(FLOWS_DIR), ...yamlFiles(APPS_DIR)]) {
  const name = path.relative(root, file).split(path.sep).join('/');
  if (path.basename(file).startsWith('app.')) {
    test(`app settings ${name}`, () => {
      loadApp(path.dirname(file));
    });
  } else {
    test(`flow ${name}`, () => {
      loadFlow(file); // throws with the file, step number and problem
    });
  }
}

test.describe('file and settings checks', () => {
  test('a runFlow file that does not exist', ({}, testInfo) => {
    const file = testInfo.outputPath('flow.yaml');
    fs.writeFileSync(file, 'name: x\nsteps:\n  - runFlow: common/nope.yaml\n');
    expect(() => loadFlow(file)).toThrow('step 1 (runFlow): no file "common/nope.yaml"');
  });

  test('a runFlow inside an if step that does not exist', ({}, testInfo) => {
    const file = testInfo.outputPath('flow.yaml');
    fs.writeFileSync(file, 'name: x\nsteps:\n  - if:\n      visible: Banner\n      then:\n        - runFlow: common/nope.yaml\n');
    expect(() => loadFlow(file)).toThrow('step 1.1 (runFlow): no file "common/nope.yaml"');
  });

  test('a screenshot name that is not a file name', () => {
    expect(flowProblems({ name: 'x', steps: [{ screenshot: 'a/b' }] })).toEqual([
      'step 1 (screenshot): "a/b" must be a file name: letters, digits, dots, dashes and underscores',
    ]);
  });

  test('a count that is not a number', () => {
    const count = (is: unknown) => flowProblems({ name: 'x', steps: [{ count: { field: 'a', is } }] });
    expect(count('two')).toEqual(['step 1 (count.is): "two" must be a number or a ${VAR}']);
    expect(count('${TOTAL}')).toEqual([]);
    expect(count(2)).toEqual([]);
  });

  test('a misspelt app setting', () => {
    expect(appProblems({ name: 'x', baseUrl: 'http://localhost:3000', testIDAttribute: 'data-testid' })).toEqual([
      expect.stringMatching(/^unknown field "testIDAttribute" \(did you mean "testIdAttribute"\?\)/),
    ]);
  });

  test('a base URL that is not a web address', () => {
    expect(appProblems({ name: 'x', baseUrl: 'not a url' })).toEqual([
      '"baseUrl": "not a url" must be a web address starting with http:// or https://',
    ]);
  });
});

// The checker itself: a few common mistakes and the message each one gets.
test.describe('flow checker', () => {
  const flow = (steps: unknown[]) => ({ name: 'x', steps });

  test('accepts every kind of step', () => {
    expect(
      flowProblems(
        flow([
          { open: '/' },
          { tap: 'Login' },
          { tap: { id: 'add' } },
          { tap: { role: 'button', name: 'Save' } },
          { fill: { field: 'Username', value: '${USER}' } },
          { select: { option: 'Price (low to high)' } },
          { see: { text: 'Done', exact: false } },
          { notSee: { id: 'badge' } },
          { seeText: { field: { id: 'error' }, text: 'locked out' } },
          { seeUrl: 'inventory' },
          { seeUrl: { matches: '/issues/1$' } },
          { count: { field: { id: 'item' }, is: 6 } },
          { press: 'Enter' },
          { check: { role: 'checkbox', in: 'Buy milk' } },
          { uncheck: { role: 'checkbox' } },
          { hover: 'Menu' },
          { runFlow: 'common/login.yaml' },
          { runFlow: { file: 'common/login.yaml', env: { USER: 'a' } } },
          { waitFor: { id: 'inventory-list' } },
          { wait: 100 },
        ]),
      ),
    ).toEqual([]);
  });

  test('upload requires exactly one of field or tap', () => {
    const check = (upload: unknown) => flowProblems(flow([{ upload }]));
    expect(check({ field: 'File', file: 'one.txt' })).toEqual([]);
    expect(check({ tap: 'Choose file', file: ['one.txt', 'two.txt'] })).toEqual([]);
    expect(check({ file: 'one.txt' })).not.toEqual([]);
    expect(check({ field: 'File', tap: 'Choose file', file: 'one.txt' })).not.toEqual([]);
  });

  test('a misspelt action', () => {
    expect(flowProblems(flow([{ open: '/' }, { taps: 'Login' }]))).toEqual([
      expect.stringMatching(/^step 2: unknown action "taps" \(did you mean "tap"\?\)/),
    ]);
  });

  test('two actions in one step', () => {
    expect(flowProblems(flow([{ tap: 'Add', see: 'Cart' }]))).toEqual([
      'step 1: has 2 actions (tap, see). Put each action on its own line starting with "-"',
    ]);
  });

  test('a misspelt field', () => {
    expect(flowProblems(flow([{ fill: { feild: 'Username', value: 'a' } }]))).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^step 1 \(fill\): unknown field "feild" \(did you mean "field"\?\)/),
        'step 1 (fill): missing "field"',
      ]),
    );
  });

  test('a target with no way to find it', () => {
    expect(flowProblems(flow([{ tap: { idd: 'add' } }]))).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/^step 1 \(tap\): unknown field "idd" \(did you mean "id"\?\)/),
        'step 1 (tap): a target needs exactly one of id, label, placeholder, text or role',
      ]),
    );
  });

  test('a step left empty or written as plain text', () => {
    expect(flowProblems(flow([{ tap: null }]))).toEqual([
      'step 1 (tap): must be text, or one of { id }, { label }, { placeholder }, { text }, { role }',
    ]);
    expect(flowProblems(flow(['tap Login']))).toEqual([
      'step 1: must be an action such as "tap: Login", not a plain value',
    ]);
  });

  test('a flow without a name or steps', () => {
    expect(flowProblems({ steps: [] })).toEqual(
      expect.arrayContaining(['missing "name"', '"steps": must NOT have fewer than 1 items']),
    );
    expect(flowProblems({ name: 'x', step: [] })).toEqual(
      expect.arrayContaining([expect.stringMatching(/^unknown field "step" \(did you mean "steps"\?\)/), 'missing "steps"']),
    );
  });
});
