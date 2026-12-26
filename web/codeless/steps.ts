/**
 * Codeless step runner.
 *
 * QA and PMs describe a web test as a list of plain steps in YAML (see flows/).
 * This file turns each step into Playwright actions. Developers extend the
 * vocabulary by adding a case to `runStep`; nobody else needs to touch code.
 */
import fs from 'node:fs';
import path from 'node:path';
import { errors, expect, test, type ElementHandle, type Locator, type Page } from '@playwright/test';
import YAML from 'yaml';
import { assertValidApp, assertValidFlow, STEP_NAMES } from './validate';

/** Optional modifiers any object target can carry. */
interface Scope {
  /** Look only inside the list item or table row that contains this text. */
  in?: string;
}

/** How a step points at something on the page. */
export type Target =
  | string // visible text, button/link name, field label or placeholder
  | ({ id: string } & Scope) // test id attribute (data-test by default; set per app)
  | ({ label: string; exact?: boolean } & Scope)
  | ({ placeholder: string; exact?: boolean } & Scope)
  | ({ text: string; exact?: boolean } & Scope)
  | ({ role: Parameters<Page['getByRole']>[0]; name?: string; exact?: boolean } & Scope);

export type Step =
  | { open: string }
  | { tap: Target }
  | { fill: { field: Target; value: string } }
  | { select: { field?: Target; option: string } }
  | { see: Target }
  | { notSee: Target }
  | { seeText: { field: Target; text: string } }
  | { seeUrl: string | { matches: string } }
  | { count: { field: Target; is: number } }
  | { press: string } // a key such as Enter or Escape, sent to the focused element
  | { check: Target }
  | { uncheck: Target }
  | { hover: Target }
  | { runFlow: string | { file: string; env?: Record<string, string> } }
  | { seeValue: { field: Target; value: string } }
  | { seeTitle: string }
  | { seeChecked: Target }
  | { notSeeChecked: Target }
  | { doubleTap: Target }
  | { screenshot: string } // saved and attached to the report
  | { if: { visible: Target; then: Step[]; timeout?: number } } // optional steps
  | {
      upload: // paths relative to the flow
        | { field: Target; file: string | string[] }
        | { tap: Target; file: string | string[] };
    }
  | { download: { tap: Target; name?: string } }
  | { waitFor: Target } // wait until it shows; use instead of wait
  | { wait: number }; // fixed pause, a common cause of flaky tests

export interface Flow {
  name: string;
  tags?: string[];
  env?: Record<string, string>;
  steps: Step[];
}

/**
 * Where ${VAR} values come from, highest priority first:
 *  1. `fixed`:    the test flow's own `env`, and `env` passed to a runFlow step
 *  2. E2E_<VAR>:  an environment variable, e.g. a CI secret E2E_PASSWORD
 *  3. `defaults`: the `env` block of a reusable sub-flow (flows/common/)
 *  4. built-ins:  ${UNIQUE}, a fresh value per test for data that must not
 *                 collide between runs or retries (e.g. a new repository name)
 * Only E2E_-prefixed environment variables are read, so OS variables such as
 * USERNAME on Windows never leak into a flow. Values may use other variables,
 * e.g. REPO: e2e-${UNIQUE}.
 */
export interface FlowEnv {
  fixed: Record<string, string>;
  defaults: Record<string, string>;
  builtIns?: Record<string, string>;
  /** Values read from E2E_ variables so far. They are kept out of the report. */
  secrets?: Set<string>;
}

export const ENV_PREFIX = 'E2E_';
/** This repo's demo flows (not part of the npm package). */
export const FLOWS_DIR = path.join(__dirname, 'flows');
/** One folder per real application, each with an app.yaml (see apps.spec.ts). */
export const APPS_DIR = path.join(__dirname, 'apps');

export interface AppConfig {
  name: string;
  baseUrl: string;
  /** Environment variable that overrides baseUrl (e.g. a locally started server). */
  baseUrlEnv?: string;
  /** Attribute that { id: ... } targets read. Defaults to data-test. */
  testIdAttribute?: string;
  tags?: string[];
}

export function loadApp(dir: string): AppConfig {
  const file = path.join(dir, 'app.yaml');
  const app: unknown = YAML.parse(fs.readFileSync(file, 'utf8'));
  assertValidApp(app, file);
  return app as AppConfig;
}

function builtIns(): Record<string, string> {
  return { UNIQUE: `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}` };
}

/** Read a flow and check it against flow.schema.json (file, step number and problem on error). */
export function loadFlow(file: string): Flow {
  const flow: unknown = YAML.parse(fs.readFileSync(file, 'utf8'));
  assertValidFlow(flow, file);
  assertSubFlowsExist(flow as Flow, file);
  return flow as Flow;
}

/** runFlow paths are relative to the calling file's folder (also inside `if` steps). */
function assertSubFlowsExist(flow: Flow, file: string): void {
  const check = (steps: Step[], prefix: string): string[] =>
    steps.flatMap((step, i) => {
      const label = `${prefix}${i + 1}`;
      if ('if' in step) return check(step.if.then, `${label}.`);
      if (!('runFlow' in step)) return [];
      const ref = typeof step.runFlow === 'string' ? step.runFlow : step.runFlow.file;
      const target = path.join(path.dirname(file), ref);
      return fs.existsSync(target) && fs.statSync(target).isFile() ? [] : [`step ${label} (runFlow): no file "${ref}"`];
    });
  const problems = check(flow.steps, '');
  if (problems.length) {
    throw new Error(`${path.basename(file)} is not a valid flow:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
  }
}

function lookup(key: string, env: FlowEnv): string {
  const fromEnvironment = env.fixed[key] === undefined ? process.env[ENV_PREFIX + key] : undefined;
  if (fromEnvironment) env.secrets?.add(fromEnvironment);
  const v = env.fixed[key] ?? fromEnvironment ?? env.defaults[key] ?? env.builtIns?.[key];
  if (v === undefined) {
    throw new Error(`Variable \${${key}} is not set in the flow's env or as ${ENV_PREFIX}${key} in the environment`);
  }
  return String(v);
}

/** Replace ${VAR} in every string of a step (see FlowEnv for where values come from). */
function interpolate<T>(value: T, env: FlowEnv, depth = 0): T {
  if (typeof value === 'string') {
    return value.replace(/\$\{(\w+)\}/g, (_, key: string) => {
      if (depth > 5) throw new Error(`Variable \${${key}} refers to itself`);
      return interpolate(lookup(key, env), env, depth + 1);
    }) as T;
  }
  if (Array.isArray(value)) return value.map((v) => interpolate(v, env, depth)) as T;
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, interpolate(v, env, depth)])) as T;
  }
  return value;
}

type Purpose = 'input' | 'select' | 'any';

/** How long a plain-text tap waits for a button or link of that name before using the text. */
const LATE_CONTROL_MS = 1_000;
/** How long a tap by text waits for one of several matches to be uncovered before trying the first. */
const UNCOVERED_MS = 2_000;
/** How long see and seeText wait for an `in:` row, matching expect's timeout. */
const SEE_ROW_MS = 5_000;
/** How long an `if` step waits for its target before skipping its steps. */
const IF_VISIBLE_MS = 2_000;

interface Find {
  /** Keep every match (for count and notSee) instead of narrowing to the first. */
  many?: boolean;
  /** Ignore hidden matches, so a hidden earlier one can't decide the result. */
  visible?: boolean;
  /** How long an `in:` target waits for its row to show up ('action': as long as an action does). Omit to not wait. */
  rowTimeout?: number | 'action';
}

/**
 * Find a target. Text-based lookups can match several elements; they are
 * narrowed to the first one unless `many` is set.
 */
async function locate(page: Page, target: Target, purpose: Purpose, find: Find = {}): Promise<Locator> {
  let root: Page | Locator = page;
  if (typeof target === 'object' && target.in) {
    const matches = locateIn(page, target, purpose, { ...find, many: true });
    root = await findRow(page, target.in, matches, find.rowTimeout);
  }
  applyLimits(page);
  return locateIn(root, target, purpose, find);
}

/**
 * Prefer list items and table rows. Otherwise use the smallest container
 * holding both the row text and the target, as in a list of monitor cards.
 * In either case prefer exact text and refuse to guess between rows.
 */
async function findRow(page: Page, text: string, target: Locator, timeout?: Find['rowTimeout']): Promise<Locator> {
  const rows = page.getByRole('listitem').or(page.getByRole('row'));
  const innermost = (set: Locator) => set.filter({ hasNot: set });
  const exactText = page.getByText(text, { exact: true });
  const partial = rows.filter({ hasText: text });
  // Don't join the text in one linked card to a reading in another.
  const links = page.locator('a[href], article');
  const matchingLinks = links.filter({ hasText: text }).or(links.filter({ has: target }));
  const cards = page.locator('*:not(html, body)')
    .filter({ hasText: text, has: target })
    .filter({ hasNot: matchingLinks.nth(1) });

  if (timeout !== undefined) {
    try {
      const wait = timeout === 'action' ? undefined : timeout;
      await partial.or(cards).first().waitFor({ state: 'attached', timeout: wait });
    } catch (err) {
      if (!(err instanceof errors.TimeoutError)) throw err;
      const reason = `no list item or table row contains "${text}", and no card contains both it and the target`;
      throw new Error(`${err.message.split('\n')[0]} ${reason}`);
    }
  }
  const candidates = (await partial.count()) > 0 ? partial : cards;
  const exact = innermost(candidates.filter({ has: exactText }).or(candidates.and(exactText)));
  const found = (await exact.count()) > 0 ? exact : innermost(candidates);
  const count = await found.count();
  if (count > 1) {
    throw new Error(`${count} rows match "${text}". Use text that appears in only one row`);
  }
  return found;
}

function locateIn(page: Page | Locator, target: Target, purpose: Purpose, { many, visible }: Find): Locator {
  const shown = (l: Locator) => (visible ? l.filter({ visible: true }) : l);
  const one = (l: Locator) => (many ? shown(l) : shown(l).first());
  if (typeof target === 'string') {
    if (purpose === 'input') {
      return one(page.getByLabel(target, { exact: true }).or(page.getByPlaceholder(target, { exact: true })));
    }
    if (purpose === 'select') {
      return one(page.getByRole('combobox', { name: target, exact: true }).or(page.getByLabel(target, { exact: true })));
    }
    return one(page.getByText(target, { exact: true }));
  }
  // A test id shared by a list of items (e.g. every product name) means the first one.
  if ('id' in target) return one(page.getByTestId(target.id));
  if ('label' in target) return shown(page.getByLabel(target.label, { exact: target.exact ?? true }));
  if ('placeholder' in target) return shown(page.getByPlaceholder(target.placeholder, { exact: target.exact ?? true }));
  if ('text' in target) return one(page.getByText(target.text, { exact: target.exact ?? true }));
  if ('role' in target) {
    return shown(page.getByRole(target.role, target.name ? { name: target.name, exact: target.exact ?? true } : {}));
  }
  throw new Error(`Unknown target: ${JSON.stringify(target)}`);
}

/**
 * `tap: Some text` means the button or link with that name. Plain text is used
 * only when there is none, after giving a late button a moment to appear.
 */
async function locateTapText(page: Page, name: string): Promise<Locator> {
  const control = page
    .getByRole('button', { name, exact: true })
    .or(page.getByRole('link', { name, exact: true }))
    .filter({ visible: true });
  const text = page.getByText(name, { exact: true }).filter({ visible: true });
  await control.or(text).first().waitFor();
  const hasControl = await control
    .first()
    .waitFor({ timeout: LATE_CONTROL_MS })
    .then(
      () => true,
      () => false,
    );
  const target = await firstUncovered(page, hasControl ? control : text);
  applyLimits(page);
  return target;
}

/**
 * The first match a click would reach. With a dialog open, that skips a button
 * of the same name on the page behind it, whatever the dialog is built from.
 * If all of them stay covered, the first one: its click then reports what is in the way.
 */
async function firstUncovered(page: Page, matches: Locator): Promise<Locator> {
  const giveUp = Date.now() + UNCOVERED_MS;
  while ((await matches.count()) > 1) {
    const index = await matches.evaluateAll(indexOfUncovered);
    if (index >= 0) return matches.nth(index);
    if (Date.now() >= giveUp) break;
    await page.waitForTimeout(100);
  }
  return matches.first();
}

/** Runs in the browser, so it can't use anything outside this function. */
function indexOfUncovered(elements: Element[]): number {
  /** Is the element, or something inside it, on top at the point a click would use? */
  const onTop = (el: Element): boolean => {
    const box = [...el.getClientRects()].find((r) => r.width > 0 && r.height > 0);
    if (!box) return false;
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    let hit = document.elementFromPoint(x, y);
    // Look inside web components, then walk back up through them.
    for (let inner = hit?.shadowRoot?.elementFromPoint(x, y); inner && inner !== hit; ) {
      hit = inner;
      inner = hit.shadowRoot?.elementFromPoint(x, y);
    }
    for (let node: Node | null = hit; node; ) {
      if (node === el) return true;
      node = (node as Element).assignedSlot ?? node.parentNode ?? (node as ShadowRoot).host ?? null;
    }
    return false;
  };
  return elements.findIndex((el) => {
    if (onTop(el)) return true;
    // It may only be off screen or under a sticky header; a click would scroll to it too.
    el.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
    return onTop(el);
  });
}

/**
 * Choose the option in the first visible select offering this label. Waits for it with the page's
 * action timeout, and holds on to that element, so dropdowns that come and go around it
 * can't redirect the step.
 */
async function selectByLabel(page: Page, label: string): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    applyLimits(page);
    const match = await page.waitForFunction((wanted) => {
      const normalize = (s: string) => s.replace(/[\u200b\u00ad]/g, '').trim().replace(/\s+/g, ' ');
      const expected = normalize(wanted);
      // Search the document and open shadow roots, as Playwright's CSS locators do.
      function* dropdowns(root: Document | ShadowRoot): Generator<HTMLSelectElement> {
        yield* root.querySelectorAll('select');
        for (const node of root.querySelectorAll('*')) {
          if (node.shadowRoot) yield* dropdowns(node.shadowRoot);
        }
      }
      // Visible as Playwright means it: it takes up space and isn't visibility: hidden.
      const visible = (el: Element) => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && box.height > 0 && getComputedStyle(el).visibility === 'visible';
      };
      for (const select of dropdowns(document)) {
        if (visible(select) && Array.from(select.options).some((option) => normalize(option.label) === expected)) {
          return select.matches(':disabled') ? null : select;
        }
      }
      return null;
    }, label, { polling: 100 }).catch((err: Error) => {
      if (err.name !== 'TimeoutError') throw err;
      throw new Error(
        `No visible, enabled dropdown offered the option ${JSON.stringify(label)} in time. Without "field", ` +
          'option must be the full visible label (case-sensitive). To choose by value, add "field".',
        { cause: err },
      );
    });

    const select = match.asElement() as ElementHandle<HTMLSelectElement>;
    try {
      applyLimits(page);
      await select.selectOption({ label });
      return;
    } catch (err) {
      // The page replaced the dropdown: find it again.
      if (attempt >= 20 || !/not attached/i.test((err as Error).message)) throw err;
    } finally {
      await select.dispose();
    }
  }
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Step title for the report. Built from the raw step, so ${SECRET} stays masked. */
function describe(step: Step): string {
  if ('if' in step) return `if visible: ${JSON.stringify(step.if.visible)}`;
  const [action, arg] = Object.entries(step)[0];
  return `${action}: ${typeof arg === 'string' || typeof arg === 'number' ? arg : JSON.stringify(arg)}`;
}

const HIDDEN = '***';

/** Fields that got a secret, per page, so a failed test's page snapshot can leave it out. */
const secretFields = new WeakMap<Page, ElementHandle[]>();

function hasSecret(value: unknown, secrets: Set<string>): boolean {
  if (typeof value === 'string') return [...secrets].some((s) => value.includes(s));
  return !!value && typeof value === 'object' && Object.values(value).some((v) => hasSecret(v, secrets));
}

/**
 * Run Playwright actions without steps of their own in the report: Playwright puts the
 * typed value in the title (Fill "my-password"). It has no public option for this, so
 * this uses the call it makes for its own internal actions. If a Playwright version
 * drops it, fail rather than show the value.
 */
async function withoutActionSteps<T>(page: Page, action: () => Promise<T>): Promise<T> {
  const internals = page as unknown as {
    _wrapApiCall?: (fn: () => Promise<T>, options: { internal: boolean }) => Promise<T>;
  };
  if (typeof internals._wrapApiCall !== 'function') {
    throw new Error(`This Playwright version can't keep ${ENV_PREFIX} values out of the report. Use a version PlainStep supports`);
  }
  return internals._wrapApiCall(action, { internal: true });
}

/** Matches a text also when a colored diff puts color codes between its characters. */
function anyColor(text: string): string {
  return [...text].map(escapeRegExp).join('(?:\\x1b\\[[\\d;]*m)*');
}

/** Take the secrets out of an error, also as they look inside quotes or a URL. */
function hideSecrets(err: unknown, secrets: Set<string>): void {
  if (!(err instanceof Error)) return;
  const forms = [...secrets].flatMap((s) => [s, JSON.stringify(s).slice(1, -1), encodeURIComponent(s)]);
  // Longest first. A very short value (E2E_QTY=1) is only replaced as a whole quoted text, to keep the message readable.
  const patterns = [...new Set(forms)]
    .sort((a, b) => b.length - a.length)
    .map((f) => (f.length > 3 ? new RegExp(anyColor(f), 'g') : new RegExp(`(?<=["'])${anyColor(f)}(?=["'])`, 'g')));
  const hide = (text: string) => patterns.reduce((t, p) => t.replace(p, HIDDEN), text);
  const { message, stack } = err;
  err.message = hide(message);
  if (stack) err.stack = hide(stack);
  // expect() errors also carry the page's content, which Playwright saves with the report.
  const { matcherResult } = err as { matcherResult?: Record<string, unknown> };
  for (const [key, value] of Object.entries(matcherResult ?? {})) {
    if (typeof value === 'string') matcherResult![key] = hide(value);
  }
}

/** Overwrite the secrets typed into the page. Only after a failure, before Playwright saves the page's content. */
async function clearSecretFields(page: Page): Promise<void> {
  const fields = secretFields.get(page) ?? [];
  secretFields.delete(page);
  const clear = (el: Node, text: string) => {
    if ('value' in el) el.value = text;
    else el.textContent = text;
  };
  // A field that is gone (the page moved on) can't show anything.
  await withoutActionSteps(page, () => Promise.all(fields.map((f) => f.evaluate(clear, HIDDEN).catch(() => {}))));
}

/** Run one step, keeping values that came from E2E_ variables out of the report. */
async function runStepHidingSecrets(page: Page, raw: Step, env: FlowEnv, dir: string): Promise<void> {
  const secrets = env.secrets ?? new Set<string>();
  try {
    const step = interpolate(raw, env);
    // Checks report through expect(), which needs its own step; the rest are plain actions.
    const isCheck = /^(see|notSee|count)/.test(Object.keys(step)[0]);
    if (isCheck || !hasSecret(step, secrets)) return void (await runStep(page, step, dir));
    await withoutActionSteps(page, async () => {
      await runStep(page, step, dir);
      if (!('fill' in step)) return;
      const field = await locate(page, step.fill.field, 'input');
      const handle = await field.elementHandle({ timeout: 1_000 }).catch(() => null);
      if (handle) secretFields.set(page, [...(secretFields.get(page) ?? []), handle]);
    });
  } catch (err) {
    if (secrets.size) {
      hideSecrets(err, secrets);
      await clearSecretFields(page);
    }
    throw err;
  }
}

/**
 * Time limits for steps in a project that sets no actionTimeout or navigationTimeout
 * of its own. Playwright then lets an action wait until the test times out, and the
 * report can lose which step was waiting and why.
 */
export interface StepLimits {
  /** When the flow started (Date.now()). */
  startedAt: number;
  action: boolean;
  navigation: boolean;
}

/** The least time a step gets, however late in the test it starts. */
const MIN_STEP_MS = 1_000;

/** Limits of the pages whose flow has any. A page belongs to one test. */
const stepLimits = new WeakMap<Page, StepLimits>();

/**
 * Make the next wait give up shortly before the test does, so it can report its own
 * error. Called again once a target is found, because finding it takes time too.
 */
function applyLimits(page: Page): void {
  const limits = stepLimits.get(page);
  if (!limits) return;
  const { startedAt, action, navigation } = limits;
  const total = test.info().timeout; // read each time: a test can change it; 0 means no limit
  const spare = Math.min(5_000, Math.max(1_000, total * 0.1));
  const left = total ? Math.max(MIN_STEP_MS, Math.floor(startedAt + total - spare - Date.now())) : 0;
  // Set on the context, so a project's own page.setDefaultTimeout() still wins.
  if (action) page.context().setDefaultTimeout(left);
  if (navigation) page.context().setDefaultNavigationTimeout(left);
}

/**
 * Run a test flow. Its own env values are fixed (they win over E2E_ variables).
 * `dir` is the flow's folder: runFlow paths are resolved from it, so every app
 * under apps/ keeps its own shared sub-flows. Defaults to the working directory.
 * Without `limits`, steps wait as long as the page's own timeouts allow.
 */
export async function runFlow(page: Page, flow: Flow, dir = process.cwd(), limits?: StepLimits) {
  if (limits) stepLimits.set(page, limits);
  await runSteps(page, flow.steps, { fixed: { ...flow.env }, defaults: {}, builtIns: builtIns() }, dir);
}

export async function runSteps(page: Page, steps: Step[], env: FlowEnv, dir = process.cwd()) {
  env.secrets ??= new Set();
  for (const raw of steps) {
    await test.step(describe(raw), async () => {
      if ('runFlow' in raw) return runSubFlow(page, raw.runFlow, env, dir);
      if ('if' in raw) return runIf(page, raw.if, env, dir);
      applyLimits(page);
      return runStepHidingSecrets(page, raw, env, dir);
    });
  }
}

async function runSubFlow(
  page: Page,
  ref: string | { file: string; env?: Record<string, string> },
  env: FlowEnv,
  dir: string,
) {
  const { file, env: passed } = typeof ref === 'string' ? { file: ref, env: undefined } : ref;
  const fullPath = path.join(dir, file);
  const sub = loadFlow(fullPath);
  await runSteps(
    page,
    sub.steps,
    {
      fixed: { ...env.fixed, ...interpolate(passed ?? {}, env) },
      defaults: { ...sub.env, ...env.defaults },
      builtIns: env.builtIns,
      secrets: env.secrets,
    },
    path.dirname(fullPath),
  );
}

/** Run the `then` steps only if the target shows up within the timeout; otherwise skip them. */
async function runIf(page: Page, cond: { visible: Target; then: Step[]; timeout?: number }, env: FlowEnv, dir: string) {
  const target = await locate(page, interpolate(cond.visible, env), 'any', { visible: true });
  const shown = await target.waitFor({ state: 'visible', timeout: cond.timeout ?? IF_VISIBLE_MS }).then(
    () => true,
    () => false,
  );
  if (shown) await runSteps(page, cond.then, env, dir);
}

async function runStep(page: Page, step: Step, dir: string) {
  if ('open' in step) return void (await page.goto(step.open));
  if ('tap' in step) {
    const { tap } = step;
    const target = typeof tap === 'string' ? await locateTapText(page, tap) : await locate(page, tap, 'any', { rowTimeout: 'action' });
    return target.click();
  }
  if ('fill' in step) {
    return (await locate(page, step.fill.field, 'input', { rowTimeout: 'action' })).fill(String(step.fill.value));
  }
  if ('select' in step) {
    const { field, option } = step.select;
    if (field === undefined) return selectByLabel(page, String(option));
    const dropdown = await locate(page, field, 'select', { rowTimeout: 'action' });
    // Playwright also accepts a label that points to a native select.
    const native = await dropdown.evaluate(
      (el) => el instanceof HTMLSelectElement || el.closest('label')?.control instanceof HTMLSelectElement,
    );
    if (!native) {
      throw new Error('select needs a native <select>. For a custom dropdown, tap the dropdown, then tap the option.');
    }
    return void (await dropdown.selectOption(String(option)));
  }
  if ('see' in step) {
    return expect(await locate(page, step.see, 'any', { visible: true, rowTimeout: SEE_ROW_MS })).toBeVisible();
  }
  if ('notSee' in step) {
    // Every match must be hidden or gone, not just the first one on the page.
    return expect(await locate(page, step.notSee, 'any', { visible: true, many: true })).toHaveCount(0);
  }
  if ('seeText' in step) {
    const field = await locate(page, step.seeText.field, 'any', { rowTimeout: SEE_ROW_MS });
    return expect(field).toContainText(String(step.seeText.text));
  }
  if ('seeUrl' in step) {
    // A plain value is a literal part of the URL; { matches: ... } is a regular expression.
    const url = step.seeUrl;
    return expect(page).toHaveURL(typeof url === 'string' ? new RegExp(escapeRegExp(url)) : new RegExp(url.matches));
  }
  if ('count' in step) {
    const expected = Number(step.count.is);
    if (!Number.isInteger(expected) || expected < 0) {
      throw new Error(`count needs a whole number for "is", not "${step.count.is}"`);
    }
    return expect(await locate(page, step.count.field, 'any', { many: true })).toHaveCount(expected);
  }
  if ('press' in step) return page.keyboard.press(step.press);
  if ('check' in step) return (await locate(page, step.check, 'any', { rowTimeout: 'action' })).check();
  if ('uncheck' in step) return (await locate(page, step.uncheck, 'any', { rowTimeout: 'action' })).uncheck();
  if ('hover' in step) return (await locate(page, step.hover, 'any', { rowTimeout: 'action' })).hover();
  if ('waitFor' in step) {
    return (await locate(page, step.waitFor, 'any', { visible: true, rowTimeout: 'action' })).waitFor({ state: 'visible' });
  }
  if ('seeValue' in step) {
    const field = await locate(page, step.seeValue.field, 'input', { rowTimeout: SEE_ROW_MS });
    return expect(field).toHaveValue(String(step.seeValue.value));
  }
  if ('seeTitle' in step) return expect(page).toHaveTitle(new RegExp(escapeRegExp(String(step.seeTitle))));
  if ('seeChecked' in step) return expect(await locate(page, step.seeChecked, 'any', { rowTimeout: SEE_ROW_MS })).toBeChecked();
  if ('notSeeChecked' in step) {
    return expect(await locate(page, step.notSeeChecked, 'any', { rowTimeout: SEE_ROW_MS })).not.toBeChecked();
  }
  if ('doubleTap' in step) {
    const { doubleTap } = step;
    const target =
      typeof doubleTap === 'string' ? await locateTapText(page, doubleTap) : await locate(page, doubleTap, 'any', { rowTimeout: 'action' });
    return target.dblclick();
  }
  if ('screenshot' in step) {
    const file = test.info().outputPath(`${step.screenshot}.png`);
    await page.screenshot({ path: file, fullPage: true });
    return test.info().attach(step.screenshot, { path: file, contentType: 'image/png' });
  }
  if ('upload' in step) {
    const files = [step.upload.file].flat().map((f) => path.resolve(dir, f));
    const missing = files.filter((f) => !fs.existsSync(f));
    if (missing.length) throw new Error(`upload: no file ${missing.map((f) => `"${f}"`).join(', ')}`);
    if ('tap' in step.upload) {
      const { tap } = step.upload;
      const target =
        typeof tap === 'string'
          ? await locateTapText(page, tap)
          : await locate(page, tap, 'any', { rowTimeout: 'action' });
      const started = page.waitForEvent('filechooser');
      started.catch(() => {}); // when the click fails, its error is the one to report
      await target.click();
      const chooser = await started.catch((err) => {
        if (err instanceof errors.TimeoutError) {
          throw new Error(`upload: tapping ${JSON.stringify(tap)} didn't open a file picker`);
        }
        throw err;
      });
      return chooser.setFiles(files);
    }
    return (await locate(page, step.upload.field, 'input', { rowTimeout: 'action' })).setInputFiles(files);
  }
  if ('download' in step) {
    const { tap, name } = step.download;
    const target = typeof tap === 'string' ? await locateTapText(page, tap) : await locate(page, tap, 'any', { rowTimeout: 'action' });
    const started = page.waitForEvent('download');
    started.catch(() => {}); // when the click fails, its error is the one to report
    await target.click();
    const download = await started;
    const file = test.info().outputPath('downloads', download.suggestedFilename());
    await download.saveAs(file);
    if (name !== undefined) expect(download.suggestedFilename(), 'downloaded file name').toBe(String(name));
    return test.info().attach(download.suggestedFilename(), { path: file });
  }
  if ('wait' in step) return page.waitForTimeout(step.wait);
  throw new Error(`Unknown step "${Object.keys(step)[0]}". Supported: ${STEP_NAMES.join(', ')}`);
}
