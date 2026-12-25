/**
 * The step runner itself, checked against small local pages: how a target is
 * picked when more than one element matches. No demo site needed.
 */
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { ENV_PREFIX, runFlow, runSteps, type Step } from './steps';

const run = (page: Page, ...steps: Step[]) => runSteps(page, steps, { fixed: {}, defaults: {} });

test.describe('in: picks the right row', () => {
  const item = (text: string) => `<li>${text}<input type="checkbox" aria-label="${text}"></li>`;
  const box = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true });

  test('prefers the row with exactly that text', async ({ page }) => {
    await page.setContent(`<ul>${item('Buy milk')}${item('Buy milk and eggs')}</ul>`);
    await run(page, { check: { role: 'checkbox', in: 'Buy milk' } });
    await expect(box(page, 'Buy milk')).toBeChecked();
    await expect(box(page, 'Buy milk and eggs')).not.toBeChecked();
  });

  test('takes a partial match when only one row has it', async ({ page }) => {
    await page.setContent(`<ul>${item('Buy milk')}${item('Walk the dog')}</ul>`);
    await run(page, { check: { role: 'checkbox', in: 'the dog' } });
    await expect(box(page, 'Walk the dog')).toBeChecked();
  });

  test('fails when several rows match', async ({ page }) => {
    await page.setContent(`<ul>${item('Buy milk')}${item('Buy milk and eggs')}</ul>`);
    await expect(run(page, { check: { role: 'checkbox', in: 'milk' } })).rejects.toThrow(/2 rows match "milk"/);
  });

  test('uses the innermost of nested items', async ({ page }) => {
    await page.setContent(`<ul><li>Shopping<ul>${item('Buy milk')}</ul></li></ul>`);
    await run(page, { check: { role: 'checkbox', in: 'Buy milk' } });
    await expect(box(page, 'Buy milk')).toBeChecked();
  });

  test('works with table cells and a row that appears late', async ({ page }) => {
    await page.setContent('<table></table>');
    await page.evaluate(() => {
      setTimeout(() => {
        document.querySelector('table')!.innerHTML =
          '<tr><td>Ada</td><td><button>Edit</button></td></tr><tr><td>Adam</td><td><button>Delete</button></td></tr>';
      }, 300);
    });
    await run(page, { see: { role: 'button', name: 'Edit', in: 'Ada' } });
    await run(page, { notSee: { role: 'button', name: 'Delete', in: 'Ada' } });
  });
});

test.describe('see / notSee look at every match', () => {
  const html = '<p style="display:none">Out of stock</p><p>Out of stock</p>';

  test('see and waitFor pass when a later match is visible', async ({ page }) => {
    await page.setContent(html);
    await run(page, { see: 'Out of stock' }, { waitFor: { text: 'Out of stock' } });
  });

  test('notSee fails when a later match is visible', async ({ page }) => {
    test.slow();
    await page.setContent(html);
    await expect(run(page, { notSee: 'Out of stock' })).rejects.toThrow(/toHaveCount/);
  });

  test('notSee passes when every match is hidden', async ({ page }) => {
    await page.setContent('<p style="display:none">Out of stock</p>');
    await run(page, { notSee: 'Out of stock' });
  });
});

test.describe('tap by text', () => {
  const clicked = (page: Page) => page.locator('body').getAttribute('data-clicked');
  const button = '<button onclick="document.body.dataset.clicked = \'button\'">Checkout</button>';

  test('clicks the button, not an earlier heading', async ({ page }) => {
    await page.setContent(`<h1>Checkout</h1>${button}`);
    await run(page, { tap: 'Checkout' });
    expect(await clicked(page)).toBe('button');
  });

  test('gives a button a moment to appear after the heading', async ({ page }) => {
    await page.setContent('<h1>Checkout</h1>');
    await page.evaluate((html) => setTimeout(() => document.body.insertAdjacentHTML('beforeend', html), 300), button);
    await run(page, { tap: 'Checkout' });
    expect(await clicked(page)).toBe('button');
  });

  test('clicks plain text when there is no button or link', async ({ page }) => {
    await page.setContent('<div onclick="document.body.dataset.clicked = \'text\'">Checkout</div>');
    await run(page, { tap: 'Checkout' });
    expect(await clicked(page)).toBe('text');
  });
});

test.describe('tap by text with several matches', () => {
  const clicks = (page: Page) => page.locator('body').getAttribute('data-clicks');
  const button = (id: string, text = 'Delete') =>
    `<button onclick="document.body.dataset.clicks = (document.body.dataset.clicks ?? '') + '${id} '">${text}</button>`;
  const overlay = (content: string) =>
    `<div style="position:fixed;inset:0;background:#0008"><div style="margin:200px;background:#fff">${content}</div></div>`;

  test('clicks the button in a dialog without role="dialog", not the one behind it', async ({ page }) => {
    await page.setContent(`${button('page')}${overlay(`<p>Are you sure?</p>${button('dialog')}`)}`);
    await run(page, { tap: 'Delete' }, { doubleTap: 'Delete' });
    expect(await clicks(page)).toBe('dialog dialog dialog ');
  });

  test('clicks the button in a native modal dialog', async ({ page }) => {
    await page.setContent(`${button('page')}<dialog>${button('dialog')}</dialog>`);
    await page.evaluate(() => document.querySelector('dialog')!.showModal());
    await run(page, { tap: 'Delete' });
    expect(await clicks(page)).toBe('dialog ');
  });

  test('waits for a dialog button that shows up after its backdrop', async ({ page }) => {
    await page.setContent(`${button('page')}${button('page')}${overlay('<p>Loading</p>')}`);
    await page.evaluate((html) => {
      setTimeout(() => document.querySelector('p')!.insertAdjacentHTML('afterend', html), 500);
    }, button('dialog'));
    await run(page, { tap: 'Delete' });
    expect(await clicks(page)).toBe('dialog ');
  });

  test('still clicks the first one when it is off screen or under a sticky header', async ({ page }) => {
    const header = '<div style="position:sticky;top:0;height:80px;background:#ccc">Header</div>';
    await page.setContent(
      `${header}<div style="height:1500px"></div>${button('first')}<div style="height:300px"></div>${button('second')}<div style="height:1500px"></div>`,
    );
    await run(page, { tap: 'Delete' });
    // Scroll so that the first button sits under the header and the second one is in plain view.
    await page.evaluate(() => {
      window.scrollTo(0, document.querySelector('button')!.getBoundingClientRect().top + window.scrollY - 20);
    });
    await run(page, { tap: 'Delete' });
    expect(await clicks(page)).toBe('first first ');
  });

  test('finds the uncovered button inside a web component', async ({ page }) => {
    await page.setContent(`${button('page')}${overlay('<div id="host"></div>')}`);
    await page.evaluate((html) => {
      document.querySelector('#host')!.attachShadow({ mode: 'open' }).innerHTML = html;
    }, button('dialog', '<span>Delete</span>'));
    await run(page, { tap: 'Delete' });
    expect(await clicks(page)).toBe('dialog ');
  });

  test('says what is in the way when every match is covered', async ({ page }) => {
    await page.setContent(`${button('one')}${button('two')}${overlay('<p>Saving</p>')}`);
    page.setDefaultTimeout(3_000);
    await expect(run(page, { tap: 'Delete' })).rejects.toThrow(/intercepts pointer events/);
  });
});

test.describe('time limits when the project sets none', () => {
  // Without a limit of its own, each of these steps would run into the test timeout.
  const limited = (page: Page, step: Step) => {
    test.setTimeout(6_000);
    return runFlow(page, { name: 'Limited', steps: [step] }, undefined, { startedAt: Date.now(), action: true, navigation: true });
  };
  const covered = '<a href="data:," download="a.txt">Save</a><div style="position:fixed;inset:0">Loading</div>';

  test('a covered target fails with what is in the way', async ({ page }) => {
    await page.setContent(covered);
    await expect(limited(page, { tap: 'Save' })).rejects.toThrow(/intercepts pointer events/);
  });

  test('a covered download fails with what is in the way', async ({ page }) => {
    await page.setContent(covered);
    await expect(limited(page, { download: { tap: 'Save' } })).rejects.toThrow(/intercepts pointer events/);
  });

  test('a missing target fails with what it waited for', async ({ page }) => {
    await expect(limited(page, { tap: 'Save' })).rejects.toThrow(/Timeout \d+ms exceeded[^]*Save/);
  });

  test('a missing in: row fails with what it waited for', async ({ page }) => {
    await expect(limited(page, { tap: { role: 'button', in: 'Ada' } })).rejects.toThrow(/Timeout \d+ms exceeded[^]*Ada/);
  });

  test('a target that shows up late, but covered, still fails with what is in the way', async ({ page }) => {
    await page.setContent('');
    await page.evaluate((html) => setTimeout(() => (document.body.innerHTML = html), 2_500), covered);
    await expect(limited(page, { tap: 'Save' })).rejects.toThrow(/Timeout \d+ms exceeded[^]*intercepts pointer events/);
  });

  test('a page that never answers fails with its address', async ({ page }) => {
    await page.route('**/*', () => {});
    await expect(limited(page, { open: 'http://localhost/slow' })).rejects.toThrow(/Timeout \d+ms exceeded[^]*slow/);
  });

  test("the project's own page timeout still wins", async ({ page }) => {
    page.setDefaultTimeout(700);
    await expect(limited(page, { tap: 'Save' })).rejects.toThrow(/Timeout 700ms exceeded/);
  });
});

test.describe('select with a field', () => {
  test('suggests two taps for the hidden input in a custom dropdown', async ({ page }) => {
    await page.setContent(
      '<label for="codes">Accepted Status Codes</label>' +
        '<div><span>200-299</span><input id="codes" style="display:none"></div>',
    );
    page.setDefaultTimeout(1_000);
    await expect(run(page, { select: { field: 'Accepted Status Codes', option: '300-399' } })).rejects.toThrow(
      /<select>.*tap the dropdown.*tap the option/i,
    );
  });

  test('accepts a native select and a text target that resolves to its label', async ({ page }) => {
    await page.setContent(
      '<label for="sort">Sort by</label><select id="sort"><option>Name</option><option>Price</option></select>',
    );
    await run(page, { select: { field: 'Sort by', option: 'Price' } });
    await expect(page.locator('select')).toHaveValue('Price');
    await run(page, { select: { field: { text: 'Sort by' }, option: 'Name' } });
    await expect(page.locator('select')).toHaveValue('Name');
  });
});

test.describe('more step types', () => {
  test('seeValue, seeTitle and checkbox state', async ({ page }) => {
    await page.setContent(
      '<title>Settings - Demo</title><label>Name <input value="Ada"></label>' +
        '<label><input type="checkbox" checked> Minify</label><label><input type="checkbox"> Pretty print</label>',
    );
    await run(
      page,
      { seeValue: { field: 'Name', value: 'Ada' } },
      { seeTitle: 'Settings' },
      { seeChecked: { label: 'Minify' } },
      { notSeeChecked: { label: 'Pretty print' } },
    );
    await expect(run(page, { seeValue: { field: 'Name', value: 'Bob' } })).rejects.toThrow(/toHaveValue/);
  });

  test('doubleTap double-clicks', async ({ page }) => {
    await page.setContent('<label ondblclick="this.textContent = \'Editing\'">Buy milk</label>');
    await run(page, { doubleTap: 'Buy milk' }, { see: 'Editing' });
  });

  test('if runs its steps only when the target shows', async ({ page }) => {
    await page.setContent(
      '<div id="banner">We use cookies <button onclick="this.parentElement.remove()">Accept</button></div><p>Welcome</p>',
    );
    const dismiss: Step = { if: { visible: 'We use cookies', then: [{ tap: 'Accept' }], timeout: 500 } };
    await run(page, dismiss, { notSee: 'We use cookies' });
    // No banner now: the step is skipped without failing.
    await run(page, dismiss, { see: 'Welcome' });
  });

  test('upload sets files relative to the flow folder', async ({ page }, testInfo) => {
    const dir = testInfo.outputPath('flow');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'logo.svg'), '<svg xmlns="http://www.w3.org/2000/svg"/>');
    await page.setContent(
      '<label>Open SVG <input type="file" onchange="document.getElementById(\'out\').textContent = this.files[0].name"></label><p id="out"></p>',
    );
    await runSteps(page, [{ upload: { field: 'Open SVG', file: 'logo.svg' } }, { see: 'logo.svg' }], { fixed: {}, defaults: {} }, dir);
    await expect(
      runSteps(page, [{ upload: { field: 'Open SVG', file: 'nope.svg' } }], { fixed: {}, defaults: {} }, dir),
    ).rejects.toThrow(/upload: no file/);
  });

  test('download checks the file name', async ({ page }) => {
    await page.setContent('<a download="result.svg" href="data:image/svg+xml,%3Csvg%2F%3E">Download</a>');
    await run(page, { download: { tap: 'Download', name: 'result.svg' } });
    await expect(run(page, { download: { tap: 'Download', name: 'other.svg' } })).rejects.toThrow(/downloaded file name/);
  });

  test('screenshot attaches a picture to the report', async ({ page }, testInfo) => {
    await page.setContent('<h1>Hello</h1>');
    await run(page, { screenshot: 'hello' });
    expect(testInfo.attachments.map((a) => a.name)).toContain('hello');
  });
});

test.describe('values from E2E_ variables stay out of the report', () => {
  const secret = 'pa"ss & word';
  const html = '<label>Password <input type="password"></label><label>Name <input></label>';
  const fill: Step = { fill: { field: 'Password', value: '${SPEC_SECRET}' } };

  test.beforeEach(() => void (process.env[`${ENV_PREFIX}SPEC_SECRET`] = secret));
  test.afterEach(() => void delete process.env[`${ENV_PREFIX}SPEC_SECRET`]);

  const failure = (page: Page, ...steps: Step[]) =>
    run(page, ...steps).then(
      () => { throw new Error('the flow should have failed'); },
      (err: Error) => `${err.message}\n${err.stack}\n${JSON.stringify((err as { matcherResult?: unknown }).matcherResult)}`,
    );

  test('the real value is typed, and stays when the flow passes', async ({ page }) => {
    await page.setContent(html);
    await run(page, fill);
    await expect(page.getByLabel('Password')).toHaveValue(secret);
  });

  test('a blocked fill does not show the value in its error', async ({ page }) => {
    await page.setContent(html.replace('type="password"', 'disabled'));
    page.setDefaultTimeout(500);
    const error = await failure(page, fill);
    expect(error).toContain('***');
    expect(error).not.toContain('word"');
    expect(error).not.toContain(secret);
  });

  test('a later failure clears only the fields that got a secret', async ({ page }) => {
    await page.setContent(html);
    const error = await failure(page, fill, { fill: { field: 'Name', value: 'Ada' } }, { see: 'Not on the page' });
    expect(error).not.toContain(secret);
    await expect(page.getByLabel('Password')).toHaveValue('***');
    await expect(page.getByLabel('Name')).toHaveValue('Ada');
  });

  test('a failed seeValue does not show the value', async ({ page }) => {
    await page.setContent(html);
    const error = await failure(page, { seeValue: { field: 'Name', value: '${SPEC_SECRET}' } });
    expect(error).toContain('***');
    expect(error).not.toContain(secret);
  });
});
