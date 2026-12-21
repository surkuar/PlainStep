/**
 * Checks a flow against flow.schema.json before it runs, so a typo is reported
 * with the file and step number instead of failing halfway through a test.
 * The same schema gives autocomplete and red squiggles in VS Code (see
 * .vscode/settings.json), so the editor and the runner always agree.
 */
import fs from 'node:fs';
import path from 'node:path';
import { Ajv, type ErrorObject, type ValidateFunction } from 'ajv';

export const SCHEMA_FILE = path.join(__dirname, 'flow.schema.json');

const schema = JSON.parse(fs.readFileSync(SCHEMA_FILE, 'utf8'));
const ACTIONS: string[] = Object.keys(schema.definitions.step.properties);
/** Every step name, in the schema's order. */
export const STEP_NAMES: readonly string[] = ACTIONS;
const TARGET_KINDS = 'text, or one of { id }, { label }, { placeholder }, { text }, { role }';

// verbose: each error carries the schema node it came from (parentSchema), which
// tells a target error from others even though $ref'd paths are relative.
const validate = new Ajv({ allErrors: true, strict: false, verbose: true }).compile(schema);
const isTarget = (e: ErrorObject) =>
  e.parentSchema === schema.definitions.target || e.parentSchema === schema.definitions.target.then;

const appSchema = JSON.parse(fs.readFileSync(path.join(__dirname, 'app.schema.json'), 'utf8'));
const validateApp = new Ajv({ allErrors: true, strict: false, verbose: true }).compile(appSchema);

/** Returns the problems in a parsed flow, one plain-English line each (empty when valid). */
export function flowProblems(flow: unknown): string[] {
  return problemsFrom(validate, flow);
}

/** The same for a parsed app.yaml. */
export function appProblems(app: unknown): string[] {
  return problemsFrom(validateApp, app);
}

function problemsFrom(check: ValidateFunction, data: unknown): string[] {
  if (check(data)) return [];
  const errors = (check.errors ?? []).filter((e) => !isNoise(e));
  const lines = errors.map((e) => `${where(e.instancePath, data)}${explain(e, data)}`);
  return [...new Set(lines)];
}

/** Throws one error listing every problem in an app.yaml. */
export function assertValidApp(app: unknown, file: string): void {
  const problems = appProblems(app);
  if (problems.length === 0) return;
  const name = `${path.basename(path.dirname(file))}/${path.basename(file)}`;
  throw new Error(`${name} is not valid:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
}

/** Throws one error listing every problem, prefixed with the file name. */
export function assertValidFlow(flow: unknown, file: string): void {
  const problems = flowProblems(flow);
  if (problems.length === 0) return;
  const name = path.basename(file);
  throw new Error(`${name} is not a valid flow:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
}

/** Composite keywords whose sub-errors already say what is wrong. */
function isNoise(e: ErrorObject): boolean {
  if (e.keyword === 'if') return true;
  // "must have required property 'id'" etc. inside a target's oneOf: reported once by the oneOf itself.
  if (e.keyword === 'required' && /\/then\/oneOf\/\d+\/required$/.test(e.schemaPath)) return true;
  return false;
}

/** "step 3 (fill): " or "" for the top level. */
function where(instancePath: string, flow: unknown): string {
  const parts = instancePath.split('/').slice(1);
  if (parts[0] !== 'steps' || parts.length < 2) return parts.length ? `"${parts.join('.')}": ` : '';
  const index = Number(parts[1]);
  const step = (flow as { steps: unknown[] }).steps[index];
  // Name the action only for problems inside it; a problem with the step itself
  // (unknown action, two actions) is about the whole line.
  const action = parts.length > 2 && step && typeof step === 'object' ? Object.keys(step)[0] : undefined;
  const rest = parts.slice(3).join('.');
  const label = `step ${index + 1}${action ? ` (${action}${rest ? `.${rest}` : ''})` : ''}`;
  return `${label}: `;
}

function explain(e: ErrorObject, flow: unknown): string {
  const atStep = /^\/steps\/\d+$/.test(e.instancePath);
  const p = e.params as Record<string, unknown>;
  switch (e.keyword) {
    case 'additionalProperties': {
      const key = String(p.additionalProperty);
      if (atStep) {
        const hint = closest(key, ACTIONS);
        return `unknown action "${key}"${hint ? ` (did you mean "${hint}"?)` : ''}. Supported: ${ACTIONS.join(', ')}`;
      }
      const allowed = Object.keys((e.parentSchema as { properties?: object })?.properties ?? {});
      const hint = closest(key, allowed);
      return `unknown field "${key}"${hint ? ` (did you mean "${hint}"?)` : ''}${allowed.length ? `. Allowed: ${allowed.join(', ')}` : ''}`;
    }
    case 'maxProperties': {
      const keys = Object.keys(valueAt(flow, e.instancePath) as object);
      return `has ${keys.length} actions (${keys.join(', ')}). Put each action on its own line starting with "-"`;
    }
    case 'minProperties':
      return 'is empty. Write an action such as "tap: Login"';
    case 'required':
      return `missing "${p.missingProperty}"`;
    case 'oneOf':
      if (isTarget(e)) return 'a target needs exactly one of id, label, placeholder, text or role';
      return e.message ?? 'is not valid';
    case 'dependencies':
      return `"${p.property}" only works together with "${p.deps}"`;
    case 'type': {
      if (atStep) return 'must be an action such as "tap: Login", not a plain value';
      if (isTarget(e)) return `must be ${TARGET_KINDS}`;
      return `must be ${String(p.type).replace(/,/g, ' or ')}`;
    }
    case 'pattern':
      return `"${String(valueAt(flow, e.instancePath))}" ${(e.parentSchema as { patternHint?: string }).patternHint ?? 'is not valid'}`;
    case 'enum': {
      const value = String(valueAt(flow, e.instancePath));
      const hint = closest(value, (p.allowedValues as string[]) ?? []);
      return `"${value}" is not a known value${hint ? ` (did you mean "${hint}"?)` : ''}`;
    }
    default:
      return e.message ?? 'is not valid';
  }
}

function valueAt(root: unknown, pointer: string): unknown {
  return pointer
    .split('/')
    .slice(1)
    .reduce<unknown>((v, k) => (v as Record<string, unknown> | undefined)?.[k], root);
}

/** A likely intended word for a typo (edit distance 2 or less, or a shared prefix). */
function closest(word: string, options: string[]): string | undefined {
  let best: string | undefined;
  let bestScore = 3;
  for (const option of options) {
    const d = distance(word.toLowerCase(), option.toLowerCase());
    if (d < bestScore) [best, bestScore] = [option, d];
  }
  return best ?? options.find((o) => word.toLowerCase().startsWith(o.toLowerCase()));
}

function distance(a: string, b: string): number {
  const row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let prev = row[0];
    row[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = row[j];
      row[j] = Math.min(row[j] + 1, row[j - 1] + 1, prev + (a[i - 1] === b[j - 1] ? 0 : 1));
      prev = tmp;
    }
  }
  return row[b.length];
}
