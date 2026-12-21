/**
 * Builds one results page for web, Android and iOS from JUnit XML files.
 *
 *   node reporting/dashboard.mts --out dashboard/index.html \
 *     Web=test-results/junit-web.xml Android=maestro-android/junit.xml iOS=maestro-ios/junit.xml
 *
 * A platform whose file is missing shows as "No results yet", so the page can be
 * built while another workflow is still running. Optional flags: --title, --commit,
 * --branch, --run-url, --summary <file> (writes a Markdown table, e.g. for
 * $GITHUB_STEP_SUMMARY). No dependencies: plain Node 22+.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync, appendFileSync } from 'node:fs';
import { dirname } from 'node:path';

type Status = 'passed' | 'failed' | 'skipped';
interface TestCase { name: string; suite: string; seconds: number; status: Status; message: string }
interface Platform { name: string; found: boolean; tests: TestCase[] }

// ---------- arguments ----------
const opts: Record<string, string> = {};
const inputs: Array<[string, string]> = [];
const argv = process.argv.slice(2);
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a.startsWith('--')) opts[a.slice(2)] = argv[++i] ?? '';
  else if (a.includes('=')) inputs.push([a.slice(0, a.indexOf('=')), a.slice(a.indexOf('=') + 1)]);
}
const out = opts.out ?? 'dashboard/index.html';
const title = opts.title ?? 'End-to-end test results';

// ---------- JUnit parsing (Playwright and Maestro both write JUnit) ----------
const decode = (s: string) =>
  s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n))).replace(/&amp;/g, '&');
const attr = (tag: string, name: string) => {
  const m = tag.match(new RegExp(`\\s${name}="([^"]*)"`));
  return m ? decode(m[1]) : '';
};
const stripAnsi = (s: string) => s.replace(/\u001b\[[0-9;]*m/g, '');

function parseJUnit(xml: string): TestCase[] {
  const tests: TestCase[] = [];
  const suiteRe = /<testsuite\b([^>]*)>([\s\S]*?)<\/testsuite>/g;
  for (const [, suiteAttrs, body] of xml.matchAll(suiteRe)) {
    const suite = attr(`<s ${suiteAttrs}>`, 'name');
    const caseRe = /<testcase\b([^>]*?)(\/>|>([\s\S]*?)<\/testcase>)/g;
    for (const [, caseAttrs, , inner = ''] of body.matchAll(caseRe)) {
      const tag = `<t ${caseAttrs}>`;
      const failure = inner.match(/<(failure|error)\b([^>]*?)(?:\/>|>([\s\S]*?)<\/\1>)/);
      const skipped = /<skipped\b/.test(inner);
      const statusAttr = attr(tag, 'status').toUpperCase();
      let status: Status = 'passed';
      if (failure || statusAttr === 'ERROR' || statusAttr === 'FAILURE') status = 'failed';
      else if (skipped) status = 'skipped';
      let message = '';
      if (failure) {
        const text = (failure[3] ?? '').replace(/<!\[CDATA\[|\]\]>/g, '');
        message = stripAnsi(decode(text.trim() || attr(`<f ${failure[2]}>`, 'message'))).trim();
      }
      tests.push({
        name: attr(tag, 'name') || attr(tag, 'id'),
        suite: attr(tag, 'classname') || suite,
        seconds: Number(attr(tag, 'time')) || 0,
        status,
        message,
      });
    }
  }
  return tests;
}

const platforms: Platform[] = inputs.map(([name, file]) =>
  existsSync(file)
    ? { name, found: true, tests: parseJUnit(readFileSync(file, 'utf8')) }
    : { name, found: false, tests: [] },
);

// ---------- numbers ----------
const count = (tests: TestCase[], s: Status) => tests.filter((t) => t.status === s).length;
const all = platforms.flatMap((p) => p.tests);
const total = all.length;
const passed = count(all, 'passed');
const failed = count(all, 'failed');
const skipped = count(all, 'skipped');
const ran = passed + failed;
const passRate = ran ? Math.round((passed / ran) * 1000) / 10 : 0;
const seconds = all.reduce((s, t) => s + t.seconds, 0);
const fmtTime = (s: number) =>
  s >= 60 ? `${Math.floor(s / 60)}m ${String(Math.round(s % 60)).padStart(2, '0')}s` : `${s.toFixed(1)}s`;
const overall: Status | 'none' = total === 0 ? 'none' : failed ? 'failed' : 'passed';

// ---------- HTML ----------
const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const icon: Record<Status, string> = { passed: '✓', failed: '✕', skipped: '–' };
const label: Record<Status, string> = { passed: 'Passed', failed: 'Failed', skipped: 'Skipped' };

function bar(tests: TestCase[]) {
  const n = tests.length || 1;
  return (['passed', 'failed', 'skipped'] as Status[])
    .map((s) => ({ s, c: count(tests, s) }))
    .filter((x) => x.c > 0)
    .map((x) => `<span class="seg ${x.s}" style="flex:${x.c / n}" title="${label[x.s]}: ${x.c}"></span>`)
    .join('');
}

function platformCard(p: Platform) {
  if (!p.found) {
    return `<article class="card platform empty">
      <header><h2>${esc(p.name)}</h2><span class="pill none">No results yet</span></header>
      <p class="muted">This platform did not run for this commit, or is still running.</p>
    </article>`;
  }
  const f = count(p.tests, 'failed');
  const state: Status = f ? 'failed' : 'passed';
  return `<article class="card platform">
    <header><h2>${esc(p.name)}</h2><span class="pill ${state}">${icon[state]} ${f ? `${f} failed` : 'All passed'}</span></header>
    <div class="bar" role="img" aria-label="${count(p.tests, 'passed')} passed, ${f} failed, ${count(p.tests, 'skipped')} skipped">${bar(p.tests)}</div>
    <dl class="mini">
      <div><dt>${icon.passed} Passed</dt><dd>${count(p.tests, 'passed')}</dd></div>
      <div><dt>${icon.failed} Failed</dt><dd>${f}</dd></div>
      <div><dt>${icon.skipped} Skipped</dt><dd>${count(p.tests, 'skipped')}</dd></div>
      <div><dt>Time</dt><dd>${fmtTime(p.tests.reduce((s, t) => s + t.seconds, 0))}</dd></div>
    </dl>
  </article>`;
}

const order: Record<Status, number> = { failed: 0, skipped: 1, passed: 2 };
const rows = platforms
  .flatMap((p) => p.tests.map((t) => ({ ...t, platform: p.name })))
  .sort((a, b) => order[a.status] - order[b.status] || a.platform.localeCompare(b.platform) || a.name.localeCompare(b.name))
  .map((t) => `<tr data-status="${t.status}">
      <td><span class="pill ${t.status}">${icon[t.status]} ${label[t.status]}</span></td>
      <td><div class="name">${esc(t.name)}</div>${t.suite && t.suite !== t.name ? `<div class="suite">${esc(t.suite)}</div>` : ''}${
        t.message ? `<details><summary>Why it failed</summary><pre>${esc(t.message.slice(0, 4000))}</pre></details>` : ''
      }</td>
      <td>${esc(t.platform)}</td>
      <td class="num">${fmtTime(t.seconds)}</td>
    </tr>`)
  .join('\n');

const meta = [
  opts.branch && `<span>Branch <code>${esc(opts.branch)}</code></span>`,
  opts.commit && `<span>Commit <code>${esc(opts.commit.slice(0, 7))}</code></span>`,
  `<span>${new Date().toUTCString().replace(' GMT', ' UTC')}</span>`,
  opts['run-url'] && `<a href="${esc(opts['run-url'])}">Open CI run ↗</a>`,
].filter(Boolean).join('<span class="dot">·</span>');

const headline =
  overall === 'none' ? 'No results yet' : overall === 'failed' ? `${failed} of ${ran} tests failed` : `All ${ran} tests passed`;

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${esc(title)}</title>
<style>
  :root {
    --font: "Inter", "Segoe UI Variable", "Segoe UI", system-ui, -apple-system, BlinkMacSystemFont, Roboto, "Helvetica Neue", sans-serif;
    --mono: ui-monospace, "JetBrains Mono", "Cascadia Code", "SF Mono", Menlo, Consolas, monospace;
    --page: #f6f7f9; --surface: #ffffff; --border: #e6e8ec; --ink: #16181d; --ink-2: #5d6470;
    --accent: #4f46e5;
    --good: #0aac23; --good-ink: #006c10; --good-bg: #e7f6ea;
    --bad: #dc3c3d;  --bad-ink: #b42324;  --bad-bg: #fdecec;
    --skip: #9aa1ad; --skip-ink: #4b525e; --skip-bg: #eef0f3;
    --shadow: 0 1px 2px rgb(16 24 40 / .04), 0 4px 16px rgb(16 24 40 / .05);
  }
  @media (prefers-color-scheme: dark) {
    :root {
      --page: #0b0c0f; --surface: #16181d; --border: #262a31; --ink: #eef0f3; --ink-2: #9aa1ad;
      --accent: #8b85ff;
      --good-ink: #53c556; --good-bg: #0f2a14;
      --bad-ink: #ff7b7b;  --bad-bg: #3a1416;
      --skip: #6b7280; --skip-ink: #c4c9d2; --skip-bg: #23262d;
      --shadow: none;
    }
  }
  * { box-sizing: border-box; }
  body { margin: 0; background: var(--page); color: var(--ink); font: 15px/1.55 var(--font);
         -webkit-font-smoothing: antialiased; font-feature-settings: "cv11", "ss01", "tnum"; }
  main { max-width: 1120px; margin: 0 auto; padding: 40px 24px 64px; }
  h1 { font-size: 28px; line-height: 1.2; letter-spacing: -0.02em; font-weight: 650; margin: 0; }
  h2 { font-size: 16px; font-weight: 600; margin: 0; letter-spacing: -0.01em; }
  .eyebrow { font-size: 12px; font-weight: 600; letter-spacing: .08em; text-transform: uppercase; color: var(--accent); margin: 0 0 8px; }
  .meta { display: flex; flex-wrap: wrap; gap: 6px; color: var(--ink-2); font-size: 13px; margin-top: 10px; }
  .meta a { color: var(--accent); text-decoration: none; font-weight: 500; }
  .dot { opacity: .5; }
  code, pre { font-family: var(--mono); font-size: 12.5px; }
  .muted { color: var(--ink-2); margin: 12px 0 0; font-size: 14px; }
  .hero { display: flex; align-items: center; gap: 14px; margin: 28px 0 20px; font-size: 20px; font-weight: 600; letter-spacing: -0.01em; }
  .badge { width: 40px; height: 40px; border-radius: 12px; display: grid; place-items: center; font-size: 20px; font-weight: 700; }
  .badge.passed { background: var(--good-bg); color: var(--good-ink); }
  .badge.failed { background: var(--bad-bg); color: var(--bad-ink); }
  .badge.none { background: var(--skip-bg); color: var(--skip-ink); }
  .kpis { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 12px; }
  .card { background: var(--surface); border: 1px solid var(--border); border-radius: 14px; padding: 18px 20px; box-shadow: var(--shadow); }
  .kpi dt { font-size: 13px; color: var(--ink-2); }
  .kpi dd { margin: 4px 0 0; font-size: 28px; font-weight: 650; letter-spacing: -0.02em; font-variant-numeric: tabular-nums; }
  .platforms { display: grid; grid-template-columns: repeat(auto-fit, minmax(280px, 1fr)); gap: 12px; margin-top: 12px; }
  .platform header { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
  .bar { display: flex; gap: 2px; height: 8px; margin: 16px 0 14px; border-radius: 4px; overflow: hidden; background: var(--skip-bg); }
  .seg { min-width: 4px; }
  .seg.passed { background: var(--good); } .seg.failed { background: var(--bad); } .seg.skipped { background: var(--skip); }
  .mini { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; margin: 0; }
  .mini dt { font-size: 12px; color: var(--ink-2); white-space: nowrap; }
  .mini dd { margin: 2px 0 0; font-weight: 600; font-variant-numeric: tabular-nums; }
  .pill { display: inline-flex; align-items: center; gap: 5px; padding: 2px 10px; border-radius: 999px; font-size: 12.5px; font-weight: 600; white-space: nowrap; }
  .pill.passed { background: var(--good-bg); color: var(--good-ink); }
  .pill.failed { background: var(--bad-bg); color: var(--bad-ink); }
  .pill.skipped, .pill.none { background: var(--skip-bg); color: var(--skip-ink); }
  .tests { margin-top: 28px; padding: 0; overflow: hidden; }
  .tests header { display: flex; justify-content: space-between; align-items: center; padding: 16px 20px; border-bottom: 1px solid var(--border); gap: 12px; flex-wrap: wrap; }
  .filters { display: inline-flex; background: var(--page); border: 1px solid var(--border); border-radius: 10px; padding: 3px; }
  .filters button { font: inherit; font-size: 13px; font-weight: 500; color: var(--ink-2); background: none; border: 0; padding: 5px 12px; border-radius: 7px; cursor: pointer; }
  .filters button[aria-pressed="true"] { background: var(--surface); color: var(--ink); box-shadow: var(--shadow); }
  table { width: 100%; border-collapse: collapse; }
  th { text-align: left; font-size: 12px; font-weight: 600; color: var(--ink-2); padding: 10px 20px; border-bottom: 1px solid var(--border); }
  td { padding: 12px 20px; border-bottom: 1px solid var(--border); vertical-align: top; }
  tr:last-child td { border-bottom: 0; }
  tbody tr:hover { background: color-mix(in srgb, var(--page) 60%, transparent); }
  .name { font-weight: 500; }
  .suite { font-size: 12.5px; color: var(--ink-2); }
  .num { text-align: right; font-variant-numeric: tabular-nums; color: var(--ink-2); white-space: nowrap; }
  details { margin-top: 8px; }
  summary { cursor: pointer; font-size: 13px; color: var(--bad-ink); font-weight: 500; }
  pre { white-space: pre-wrap; word-break: break-word; background: var(--page); border: 1px solid var(--border); border-radius: 8px; padding: 10px 12px; margin: 8px 0 0; max-height: 260px; overflow: auto; }
  .empty-row td { text-align: center; color: var(--ink-2); padding: 28px; }
  footer { margin-top: 24px; font-size: 12.5px; color: var(--ink-2); }
  @media (max-width: 640px) { th:nth-child(3), td:nth-child(3) { display: none; } td, th { padding-left: 14px; padding-right: 14px; } }
</style>
</head>
<body>
<main>
  <p class="eyebrow">PlainStep</p>
  <h1>${esc(title)}</h1>
  <div class="meta">${meta}</div>

  <div class="hero"><span class="badge ${overall}">${overall === 'failed' ? icon.failed : overall === 'passed' ? icon.passed : '?'}</span>${headline}</div>

  <dl class="kpis">
    <div class="card kpi"><dt>Tests</dt><dd>${total}</dd></div>
    <div class="card kpi"><dt>${icon.passed} Passed</dt><dd>${passed}</dd></div>
    <div class="card kpi"><dt>${icon.failed} Failed</dt><dd>${failed}</dd></div>
    <div class="card kpi"><dt>${icon.skipped} Skipped</dt><dd>${skipped}</dd></div>
    <div class="card kpi"><dt>Pass rate</dt><dd>${ran ? `${passRate}%` : '–'}</dd></div>
    <div class="card kpi"><dt>Total time</dt><dd>${fmtTime(seconds)}</dd></div>
  </dl>

  <section class="platforms">${platforms.map(platformCard).join('\n')}</section>

  <section class="card tests">
    <header>
      <h2>Every test</h2>
      <div class="filters" role="group" aria-label="Filter tests">
        <button type="button" data-filter="all" aria-pressed="true">All ${total}</button>
        <button type="button" data-filter="failed" aria-pressed="false">Failed ${failed}</button>
        <button type="button" data-filter="passed" aria-pressed="false">Passed ${passed}</button>
      </div>
    </header>
    <table>
      <thead><tr><th style="width:130px">Result</th><th>Test</th><th style="width:110px">Platform</th><th style="width:90px; text-align:right">Time</th></tr></thead>
      <tbody>${rows || '<tr class="empty-row"><td colspan="4">No test results were found.</td></tr>'}</tbody>
    </table>
  </section>

  <footer>Web tests run on Playwright, mobile flows on Maestro. Traces, videos and screenshots are in the CI run's artifacts.</footer>
</main>
<script>
  document.querySelectorAll('.filters button').forEach((b) => b.addEventListener('click', () => {
    const f = b.dataset.filter;
    document.querySelectorAll('.filters button').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
    document.querySelectorAll('tbody tr[data-status]').forEach((r) => { r.hidden = f !== 'all' && r.dataset.status !== f; });
  }));
</script>
</body>
</html>
`;

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, html);
console.log(`Dashboard written to ${out}: ${headline}`);

// ---------- optional Markdown summary ----------
if (opts.summary) {
  const md = [
    `### ${overall === 'failed' ? '❌' : overall === 'passed' ? '✅' : '⏳'} ${headline}`,
    '',
    '| Platform | Passed | Failed | Skipped | Time |',
    '| --- | ---: | ---: | ---: | ---: |',
    ...platforms.map((p) =>
      p.found
        ? `| ${p.name} | ${count(p.tests, 'passed')} | ${count(p.tests, 'failed')} | ${count(p.tests, 'skipped')} | ${fmtTime(p.tests.reduce((s, t) => s + t.seconds, 0))} |`
        : `| ${p.name} | – | – | – | no results yet |`,
    ),
    '',
    'Download the **e2e-dashboard** artifact below for the full results page.',
    '',
  ].join('\n');
  appendFileSync(opts.summary, md);
}
