#!/usr/bin/env node
/**
 * The plainstep command.
 *
 *   npx plainstep lint [files or folders...]   check flows without a browser (default: flows)
 *   npx plainstep init [folder]                add a sample flow and spec file (default: .)
 *   npx plainstep schema                       print the path of flow.schema.json
 */
import fs from 'node:fs';
import path from 'node:path';
import { lintFiles } from './lint';
import { SCHEMA_FILE } from './validate';

const HELP = `Usage: plainstep <command>

Commands:
  lint [paths...]   Check flow files and app.yaml files (default: flows)
  init [folder]     Add a sample flow and a Playwright spec that runs it (default: .)
  schema            Print the path of flow.schema.json, for editor autocomplete
  --version         Print the version
`;

const SAMPLE_FLOW = `# A PlainStep flow: one step per line, in plain words.
# Steps: open, tap, fill, select, see, notSee, seeText, seeUrl, count, press,
# check, uncheck, hover, runFlow, waitFor, wait
name: Visitor sees the example page
tags: [smoke]
steps:
  - open: https://example.com
  - see: Example Domain
  - seeUrl: example.com
`;

const SAMPLE_SPEC = `// Runs every flow in flows/ as a Playwright test: npx playwright test
import { defineFlowTests } from 'plainstep';

defineFlowTests({ dir: 'flows' });
`;

function rel(file: string): string {
  return path.relative(process.cwd(), file) || file;
}

function lint(paths: string[]): number {
  const results = lintFiles(paths.length ? paths : ['flows']);
  const bad = results.filter((r) => r.problems.length);
  for (const r of bad) {
    console.error(`✗ ${rel(r.file)}`);
    for (const p of r.problems) console.error(`    ${p}`);
  }
  console.log(`${results.length - bad.length} of ${results.length} file(s) OK`);
  return bad.length ? 1 : 0;
}

function writeIfMissing(file: string, content: string): void {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  try {
    // "wx" creates the file and fails if it exists, in one step (no check-then-write race).
    fs.writeFileSync(file, content, { flag: 'wx' });
    console.log(`created ${rel(file)}`);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== 'EEXIST') throw err;
    console.log(`skipped ${rel(file)} (already exists)`);
  }
}

function init(folder = '.'): number {
  const root = path.resolve(folder);
  writeIfMissing(path.join(root, 'flows', '01_example.yaml'), SAMPLE_FLOW);
  writeIfMissing(path.join(root, 'tests', 'plainstep.spec.ts'), SAMPLE_SPEC);
  console.log(`
Next:
  npm install -D @playwright/test plainstep
  npx playwright install chromium
  npx playwright test`);
  return 0;
}

function version(): string {
  const pkg = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'package.json'), 'utf8'));
  return pkg.version;
}

function main(argv: string[]): number {
  const [command, ...rest] = argv;
  switch (command) {
    case 'lint':
      return lint(rest);
    case 'init':
      return init(rest[0]);
    case 'schema':
      console.log(SCHEMA_FILE);
      return 0;
    case '--version':
    case '-v':
      console.log(version());
      return 0;
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      console.log(HELP);
      return 0;
    default:
      console.error(`Unknown command "${command}".\n\n${HELP}`);
      return 2;
  }
}

process.exitCode = main(process.argv.slice(2));
