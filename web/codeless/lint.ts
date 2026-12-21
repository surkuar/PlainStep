/**
 * Checks flow files and app.yaml files without a browser: the schema, and that
 * every runFlow file exists. Used by `npx plainstep lint`.
 */
import fs from 'node:fs';
import path from 'node:path';
import { loadApp, loadFlow } from './steps';

export interface LintResult {
  file: string;
  /** Empty when the file is fine. */
  problems: string[];
}

const isYaml = (f: string) => f.endsWith('.yaml') || f.endsWith('.yml');

/** Every YAML file under the given files or folders (recursively), checked. */
export function lintFiles(paths: string[]): LintResult[] {
  const files = paths.flatMap((p) => {
    const full = path.resolve(p);
    if (!fs.existsSync(full)) return [{ file: full, missing: true }];
    if (fs.statSync(full).isFile()) return [{ file: full, missing: false }];
    return fs
      .readdirSync(full, { recursive: true, encoding: 'utf8' })
      .filter((f) => isYaml(f) && !f.split(/[\\/]/).includes('node_modules'))
      .sort()
      .map((f) => ({ file: path.join(full, f), missing: false }));
  });
  return files.map(({ file, missing }) => {
    if (missing) return { file, problems: ['no such file or folder'] };
    try {
      if (path.basename(file).startsWith('app.')) loadApp(path.dirname(file));
      else loadFlow(file);
      return { file, problems: [] };
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      // The loaders put the file name on the first line and one problem per "  - " line.
      const lines = message.split('\n').slice(1).map((l) => l.replace(/^\s*-\s*/, ''));
      return { file, problems: lines.length ? lines : [message] };
    }
  });
}
